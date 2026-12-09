from fastapi import FastAPI, APIRouter, HTTPException, Query
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import httpx
import json
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone
import xml.etree.ElementTree as ET
import asyncio
import requests as sync_requests
from anthropic import AsyncAnthropic
from bert_processors import get_pubmed_bert, get_bioclinical_bert

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
mongo_client = AsyncIOMotorClient(mongo_url)
db = mongo_client[os.environ['DB_NAME']]

app = FastAPI()
api_router = APIRouter(prefix="/api")

# The Anthropic SDK reads ANTHROPIC_API_KEY (or an `ant auth login` profile) itself.
# The default model is overridable because model IDs are retired over time.
ANTHROPIC_MODEL = os.environ.get('ANTHROPIC_MODEL', 'claude-sonnet-5-5')
LLM_MAX_TOKENS = 16000

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ─── Models ───────────────────────────────────────────────────────────────────

class ChatMessage(BaseModel):
    message: str
    context: str = ""

class TrialAnalyzeRequest(BaseModel):
    nct_id: str

class GraphNodeCreate(BaseModel):
    label: str
    type: str = "biomarker"
    properties: Dict[str, Any] = {}

class GraphEdgeCreate(BaseModel):
    source: str
    target: str
    label: str = ""
    type: str = "relationship"

# ─── Helper: ClinicalTrials.gov field extraction ─────────────────────────────

def extract_trial_fields(data, nct_id):
    protocol = data.get("protocolSection", {})
    id_mod = protocol.get("identificationModule", {})
    status_mod = protocol.get("statusModule", {})
    cond_mod = protocol.get("conditionsModule", {})
    arms_mod = protocol.get("armsInterventionsModule", {})
    design_mod = protocol.get("designModule", {})
    sponsor_mod = protocol.get("sponsorCollaboratorsModule", {})
    elig_mod = protocol.get("eligibilityModule", {})
    outcomes_mod = protocol.get("outcomesModule", {})
    desc_mod = protocol.get("descriptionModule", {})

    arms = arms_mod.get("armGroups", [])
    interventions = arms_mod.get("interventions", [])
    exp_arms = [a for a in arms if a.get("type") == "EXPERIMENTAL"]
    comp_arms = [a for a in arms if "COMPARATOR" in a.get("type", "")]

    conditions = cond_mod.get("conditions", [])
    phases = design_mod.get("phases", [])
    primary_outcomes = outcomes_mod.get("primaryOutcomes", [])
    secondary_outcomes = outcomes_mod.get("secondaryOutcomes", [])

    enrollment_info = design_mod.get("enrollmentInfo", {})
    enrollment = enrollment_info.get("count", 0) if enrollment_info else 0

    is_oncology = any(
        kw in c.lower() for c in conditions
        for kw in ["cancer", "carcinoma", "tumor", "neoplasm", "lymphoma", "leukemia", "melanoma", "sarcoma"]
    )

    return {
        "nct_id": nct_id,
        "title": id_mod.get("briefTitle", ""),
        "official_title": id_mod.get("officialTitle", ""),
        "status": status_mod.get("overallStatus", ""),
        "conditions": conditions,
        "interventions": [i.get("name", "") for i in interventions],
        "phase": ", ".join(phases),
        "sponsor": sponsor_mod.get("leadSponsor", {}).get("name", ""),
        "experimental": "; ".join([a.get("label", "") for a in exp_arms]),
        "comparator": "; ".join([a.get("label", "") for a in comp_arms]),
        "indication": ", ".join(conditions),
        "stage": ", ".join(phases),
        "indication_type": "Oncology" if is_oncology else "Other",
        "line_of_therapy": "",
        "population": elig_mod.get("eligibilityCriteria", "")[:1000],
        "prior_exposure": "",
        "biomarker": "",
        "primary_outcome": "; ".join([o.get("measure", "") for o in primary_outcomes[:3]]),
        "secondary_outcome": "; ".join([o.get("measure", "") for o in secondary_outcomes[:5]]),
        "start_date": status_mod.get("startDateStruct", {}).get("date", ""),
        "completion_date": status_mod.get("completionDateStruct", {}).get("date", ""),
        "enrollment": enrollment,
        "brief_summary": desc_mod.get("briefSummary", ""),
        "eligibility_criteria": elig_mod.get("eligibilityCriteria", ""),
    }

# ─── Helper: PubMed XML parsing ──────────────────────────────────────────────

def parse_pubmed_xml(xml_text):
    articles = []
    try:
        root = ET.fromstring(xml_text)
        for article_elem in root.findall(".//PubmedArticle"):
            medline = article_elem.find("MedlineCitation")
            if medline is None:
                continue
            pmid_elem = medline.find("PMID")
            pmid = pmid_elem.text if pmid_elem is not None else ""
            article = medline.find("Article")
            if article is None:
                continue

            title_elem = article.find("ArticleTitle")
            title = ""
            if title_elem is not None:
                title = "".join(title_elem.itertext())

            abstract_parts = []
            abstract_section = article.find(".//Abstract")
            if abstract_section is not None:
                for at in abstract_section.findall("AbstractText"):
                    label = at.get("Label", "")
                    text = "".join(at.itertext()) or ""
                    if label:
                        abstract_parts.append(f"{label}: {text}")
                    else:
                        abstract_parts.append(text)
            abstract = " ".join(abstract_parts)

            authors = []
            author_list = article.find("AuthorList")
            if author_list is not None:
                for author in author_list.findall("Author")[:5]:
                    last = author.find("LastName")
                    first = author.find("ForeName")
                    if last is not None:
                        name = last.text
                        if first is not None:
                            name = f"{first.text} {name}"
                        authors.append(name)

            journal_elem = article.find(".//Journal/Title")
            journal = journal_elem.text if journal_elem is not None else ""

            pub_date_elem = article.find(".//PubDate")
            pub_date = ""
            if pub_date_elem is not None:
                year = pub_date_elem.find("Year")
                month = pub_date_elem.find("Month")
                if year is not None:
                    pub_date = year.text
                    if month is not None:
                        pub_date = f"{month.text} {pub_date}"

            doi = ""
            for eid in article_elem.findall(".//ArticleId"):
                if eid.get("IdType") == "doi":
                    doi = eid.text or ""
                    break

            articles.append({
                "pmid": pmid, "title": title, "abstract": abstract,
                "authors": authors, "journal": journal, "pub_date": pub_date, "doi": doi
            })
    except ET.ParseError as e:
        logger.error(f"PubMed XML parse error: {e}")
    return articles

# ─── Helper: LLM (Anthropic Messages API) ───────────────────────────────────

class LLMRefusalError(RuntimeError):
    """Raised when the model declines a request (stop_reason == "refusal")."""


_llm_client = None


def get_llm_client():
    """Create the async Anthropic client on first use so imports need no credentials."""
    global _llm_client
    if _llm_client is None:
        _llm_client = AsyncAnthropic()
    return _llm_client


async def llm_complete(system_prompt: str, user_text: str) -> str:
    """Send one single-turn request and return the concatenated text blocks.

    Server-side refusal fallback is enabled ("default" routing); on a model
    without fallback support the request simply runs on the requested model.
    """
    response = await get_llm_client().beta.messages.create(
        model=ANTHROPIC_MODEL,
        max_tokens=LLM_MAX_TOKENS,
        system=system_prompt,
        messages=[{"role": "user", "content": user_text}],
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
    )
    if response.stop_reason == "refusal":
        raise LLMRefusalError("The model declined this request")
    return "".join(block.text for block in response.content if block.type == "text")


def parse_llm_json(text: str):
    """Parse a JSON reply, tolerating a surrounding Markdown code fence."""
    clean = text.strip()
    if clean.startswith("```"):
        clean = clean.split("\n", 1)[1] if "\n" in clean else clean[3:]
        if clean.endswith("```"):
            clean = clean[:-3]
        clean = clean.strip()
        if clean.startswith("json"):
            clean = clean[4:].strip()
    return json.loads(clean)

# ─── Routes: Dashboard ───────────────────────────────────────────────────────

@api_router.get("/dashboard/stats")
async def get_dashboard_stats():
    trials_count = await db.trials.count_documents({})
    articles_count = await db.articles.count_documents({})
    biomarkers_count = await db.knowledge_graph_nodes.count_documents({"type": "biomarker"})
    graph_nodes = await db.knowledge_graph_nodes.count_documents({})
    graph_edges = await db.knowledge_graph_edges.count_documents({})

    recent_trials = await db.trials.find({}, {"_id": 0, "nct_id": 1, "title": 1, "status": 1, "indication_type": 1, "sponsor": 1, "phase": 1}).sort("created_at", -1).limit(5).to_list(5)

    return {
        "trials_analyzed": trials_count,
        "articles_scanned": articles_count,
        "biomarkers_tracked": biomarkers_count,
        "graph_nodes": graph_nodes,
        "graph_edges": graph_edges,
        "recent_trials": recent_trials,
        "therapeutic_areas": {
            "oncology": await db.trials.count_documents({"indication_type": "Oncology"}),
            "neuroscience": await db.trials.count_documents({"indication_type": "Neuroscience"}),
            "rare_disease": await db.trials.count_documents({"indication_type": "Rare Disease"}),
            "immunology": await db.trials.count_documents({"indication_type": "Immunology"}),
        }
    }

# ─── Routes: Clinical Trials ─────────────────────────────────────────────────

CT_HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; BiomarkerIQ/1.0)", "Accept": "application/json"}

def _search_trials_sync(query, page_size):
    r = sync_requests.get(
        "https://clinicaltrials.gov/api/v2/studies",
        params={"query.term": query, "pageSize": page_size, "format": "json"},
        headers=CT_HEADERS, timeout=30
    )
    r.raise_for_status()
    return r.json()

def _fetch_trial_sync(nct_id):
    r = sync_requests.get(
        f"https://clinicaltrials.gov/api/v2/studies/{nct_id}",
        params={"format": "json"},
        headers=CT_HEADERS, timeout=30
    )
    r.raise_for_status()
    return r.json()

@api_router.get("/trials/stored/all")
async def get_stored_trials():
    """Get all trials stored in the database."""
    trials = await db.trials.find({}, {"_id": 0, "eligibility_criteria": 0, "population": 0}).sort("created_at", -1).to_list(100)
    return {"trials": trials}

@api_router.get("/trials/search")
async def search_trials(query: str = Query("biomarker"), page_size: int = Query(10)):
    try:
        data = await asyncio.to_thread(_search_trials_sync, query, page_size)
        studies = data.get("studies", [])
        results = []
        for study in studies:
            protocol = study.get("protocolSection", {})
            id_mod = protocol.get("identificationModule", {})
            status_mod = protocol.get("statusModule", {})
            cond_mod = protocol.get("conditionsModule", {})
            arms_mod = protocol.get("armsInterventionsModule", {})
            design_mod = protocol.get("designModule", {})
            sponsor_mod = protocol.get("sponsorCollaboratorsModule", {})
            results.append({
                "nct_id": id_mod.get("nctId", ""),
                "title": id_mod.get("briefTitle", ""),
                "status": status_mod.get("overallStatus", ""),
                "conditions": cond_mod.get("conditions", []),
                "interventions": [i.get("name", "") for i in arms_mod.get("interventions", [])],
                "phase": ", ".join(design_mod.get("phases", [])),
                "sponsor": sponsor_mod.get("leadSponsor", {}).get("name", ""),
            })
        return {"results": results, "total": data.get("totalCount", 0)}
    except Exception as e:
        logger.error(f"ClinicalTrials.gov API error: {e}")
        raise HTTPException(status_code=502, detail="Failed to reach ClinicalTrials.gov")

@api_router.get("/trials/{nct_id}")
async def get_trial_detail(nct_id: str):
    cached = await db.trials.find_one({"nct_id": nct_id}, {"_id": 0})
    if cached:
        return cached

    try:
        data = await asyncio.to_thread(_fetch_trial_sync, nct_id)
        trial = extract_trial_fields(data, nct_id)
        trial["created_at"] = datetime.now(timezone.utc).isoformat()
        await db.trials.insert_one({**trial})
        return trial
    except Exception as e:
        logger.error(f"ClinicalTrials.gov fetch error: {e}")
        raise HTTPException(status_code=502, detail="Failed to fetch trial")

@api_router.post("/trials/{nct_id}/analyze")
async def analyze_trial(nct_id: str):
    trial = await db.trials.find_one({"nct_id": nct_id}, {"_id": 0})
    if not trial:
        raise HTTPException(status_code=404, detail="Trial not found. Fetch it first.")

    try:
        safe_trial = {k: v for k, v in trial.items() if k not in ["_id", "eligibility_criteria"]}
        trial_text = json.dumps(safe_trial, indent=2, default=str)
        response = await llm_complete(
            "You are a clinical trial biomarker analyst. Analyze the provided clinical trial and extract structured biomarker intelligence including: biomarkers used/measured, line of therapy, prior exposure requirements, key biomarker-drug relationships, diagnostic feasibility. Be concise and structured.",
            f"Analyze this clinical trial for biomarker intelligence:\n\n{trial_text}",
        )

        # Update trial with AI fields
        update_fields = {"ai_analysis": response, "analyzed_at": datetime.now(timezone.utc).isoformat()}
        await db.trials.update_one({"nct_id": nct_id}, {"$set": update_fields})

        return {"nct_id": nct_id, "analysis": response}
    except Exception as e:
        logger.error(f"Trial analysis error: {e}")
        raise HTTPException(status_code=500, detail=f"AI analysis failed: {str(e)}")

# ─── Routes: PubMed ──────────────────────────────────────────────────────────

@api_router.get("/pubmed/search")
async def search_pubmed(query: str = Query("biomarker"), max_results: int = Query(20)):
    try:
        async with httpx.AsyncClient() as hc:
            search_resp = await hc.get(
                "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi",
                params={"db": "pubmed", "term": query, "retmax": max_results, "retmode": "json", "sort": "date"},
                timeout=30.0
            )
            search_data = search_resp.json()
            pmids = search_data.get("esearchresult", {}).get("idlist", [])
            total = int(search_data.get("esearchresult", {}).get("count", 0))

            if not pmids:
                return {"results": [], "total": 0}

            fetch_resp = await hc.get(
                "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi",
                params={"db": "pubmed", "id": ",".join(pmids), "retmode": "xml", "rettype": "abstract"},
                timeout=30.0
            )
            articles = parse_pubmed_xml(fetch_resp.text)

            # Cache articles
            for article in articles:
                existing = await db.articles.find_one({"pmid": article["pmid"]})
                if not existing:
                    article["created_at"] = datetime.now(timezone.utc).isoformat()
                    await db.articles.insert_one({**article})

            return {"results": articles, "total": total}
    except Exception as e:
        logger.error(f"PubMed search error: {e}")
        raise HTTPException(status_code=502, detail="Failed to search PubMed")

# ─── Routes: BERT Processing ─────────────────────────────────────────────────

@api_router.post("/pubmed/{pmid}/process")
async def process_article_with_bert(pmid: str):
    """Process a PubMed article through PubMed BERT transformer."""
    # Check cache
    cached = await db.bert_results.find_one({"pmid": pmid, "model": "PubMed BERT"}, {"_id": 0})
    if cached:
        return cached

    # Get article from DB or fetch
    article = await db.articles.find_one({"pmid": pmid}, {"_id": 0})
    if not article:
        raise HTTPException(status_code=404, detail="Article not found. Search PubMed first.")

    try:
        processor = get_pubmed_bert()
        result = await asyncio.to_thread(
            processor.process_article,
            article.get("title", ""),
            article.get("abstract", "")
        )
        result["pmid"] = pmid
        result["processed_at"] = datetime.now(timezone.utc).isoformat()

        # Cache result
        await db.bert_results.insert_one({**result})
        return result
    except Exception as e:
        logger.error(f"PubMed BERT processing error: {e}")
        raise HTTPException(status_code=500, detail=f"PubMed BERT processing failed: {str(e)}")

@api_router.post("/trials/{nct_id}/process-bert")
async def process_trial_with_bert(nct_id: str):
    """Process a clinical trial through BioClinical BERT transformer."""
    # Check cache
    cached = await db.bert_results.find_one({"nct_id": nct_id, "model": "BioClinical BERT"}, {"_id": 0})
    if cached:
        return cached

    trial = await db.trials.find_one({"nct_id": nct_id}, {"_id": 0})
    if not trial:
        raise HTTPException(status_code=404, detail="Trial not found. Fetch it first.")

    try:
        processor = get_bioclinical_bert()
        result = await asyncio.to_thread(processor.process_trial, trial)
        result["nct_id"] = nct_id
        result["processed_at"] = datetime.now(timezone.utc).isoformat()

        # Update trial with BERT-extracted fields
        update = {}
        if result.get("entity_summary", {}).get("biomarkers"):
            biomarker_str = ", ".join(result["entity_summary"]["biomarkers"])
            if not trial.get("biomarker") or trial["biomarker"] == "":
                update["biomarker"] = biomarker_str
            update["bert_biomarkers"] = result["entity_summary"]["biomarkers"]
        if result.get("detected_line_of_therapy"):
            lot = "; ".join(result["detected_line_of_therapy"])
            if not trial.get("line_of_therapy") or trial["line_of_therapy"] == "":
                update["line_of_therapy"] = lot
            update["bert_line_of_therapy"] = result["detected_line_of_therapy"]
        if update:
            await db.trials.update_one({"nct_id": nct_id}, {"$set": update})

        # Cache result
        await db.bert_results.insert_one({**result})
        return result
    except Exception as e:
        logger.error(f"BioClinical BERT processing error: {e}")
        raise HTTPException(status_code=500, detail=f"BioClinical BERT processing failed: {str(e)}")

@api_router.get("/transformers/status")
async def get_transformers_status():
    """Get the loading status of transformer models."""
    pubmed_bert = get_pubmed_bert()
    bioclinical_bert = get_bioclinical_bert()
    return {
        "pubmed_bert": {
            "model_id": pubmed_bert.MODEL_NAME,
            "loaded": pubmed_bert._loaded,
            "status": "ready" if pubmed_bert._loaded else "idle",
        },
        "bioclinical_bert": {
            "model_id": bioclinical_bert.MODEL_NAME,
            "loaded": bioclinical_bert._loaded,
            "status": "ready" if bioclinical_bert._loaded else "idle",
        },
    }

# ─── Routes: Knowledge Graph ─────────────────────────────────────────────────

@api_router.get("/knowledge-graph")
async def get_knowledge_graph(trial_id: str = Query(None), pmid: str = Query(None)):
    """Get knowledge graph. Optionally filter by a specific trial or article."""
    if trial_id or pmid:
        # Get all edges where the trial/article node is involved
        # First find the node id for this trial/article
        filter_q = {"label": trial_id, "type": "trial"} if trial_id else {"label": pmid, "type": "article"}
        anchor = await db.knowledge_graph_nodes.find_one(filter_q, {"_id": 0})
        if not anchor:
            # Try matching by label containing the id
            if trial_id:
                anchor = await db.knowledge_graph_nodes.find_one(
                    {"label": {"$regex": trial_id, "$options": "i"}, "type": "trial"}, {"_id": 0}
                )
            if not anchor:
                return {"nodes": [], "edges": []}

        anchor_id = anchor["id"]

        # Find all edges connected to this anchor
        connected_edges = await db.knowledge_graph_edges.find(
            {"$or": [{"source": anchor_id}, {"target": anchor_id}]}, {"_id": 0}
        ).to_list(5000)

        # Collect all connected node ids
        connected_ids = {anchor_id}
        for e in connected_edges:
            connected_ids.add(e["source"])
            connected_ids.add(e["target"])

        # Also find edges between connected nodes (2nd degree)
        all_edges = await db.knowledge_graph_edges.find(
            {"source": {"$in": list(connected_ids)}, "target": {"$in": list(connected_ids)}},
            {"_id": 0}
        ).to_list(5000)

        nodes = await db.knowledge_graph_nodes.find(
            {"id": {"$in": list(connected_ids)}}, {"_id": 0}
        ).to_list(1000)

        return {"nodes": nodes, "edges": all_edges}

    nodes = await db.knowledge_graph_nodes.find({}, {"_id": 0}).to_list(1000)
    edges = await db.knowledge_graph_edges.find({}, {"_id": 0}).to_list(5000)
    return {"nodes": nodes, "edges": edges}

@api_router.post("/knowledge-graph/node")
async def add_graph_node(node: GraphNodeCreate):
    doc = {
        "id": str(uuid.uuid4()),
        "label": node.label,
        "type": node.type,
        "properties": node.properties,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.knowledge_graph_nodes.insert_one({**doc})
    return doc

@api_router.post("/knowledge-graph/edge")
async def add_graph_edge(edge: GraphEdgeCreate):
    doc = {
        "id": str(uuid.uuid4()),
        "source": edge.source,
        "target": edge.target,
        "label": edge.label,
        "type": edge.type,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.knowledge_graph_edges.insert_one({**doc})
    return doc

# ─── Helper: KG node upsert (find or create by label+type) ──────────────────

async def _find_or_create_node(label: str, node_type: str, properties: dict = None):
    existing = await db.knowledge_graph_nodes.find_one(
        {"label": label, "type": node_type}, {"_id": 0}
    )
    if existing:
        return existing["id"]
    node_id = str(uuid.uuid4())[:8]
    doc = {
        "id": node_id,
        "label": label,
        "type": node_type,
        "properties": properties or {},
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.knowledge_graph_nodes.insert_one({**doc})
    return node_id

async def _create_edge_if_missing(source: str, target: str, label: str, edge_type: str):
    existing = await db.knowledge_graph_edges.find_one(
        {"source": source, "target": target, "label": label}, {"_id": 0}
    )
    if existing:
        return
    doc = {
        "id": str(uuid.uuid4())[:8],
        "source": source,
        "target": target,
        "label": label,
        "type": edge_type,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.knowledge_graph_edges.insert_one({**doc})

# ─── Routes: Auto-Build KG from Trial ────────────────────────────────────────

@api_router.post("/trials/{nct_id}/build-kg")
async def build_trial_kg(nct_id: str):
    """Extract entities from a trial and build knowledge graph nodes/edges."""
    trial = await db.trials.find_one({"nct_id": nct_id}, {"_id": 0})
    if not trial:
        raise HTTPException(status_code=404, detail="Trial not found. Fetch it first.")

    try:
        system_prompt = (
            """You are a biomedical knowledge graph entity extractor. Given a clinical trial, extract ALL entities and relationships.
Return ONLY valid JSON with this exact structure (no markdown, no explanation):
{
  "nodes": [
    {"label": "...", "type": "drug|biomarker|disease|endpoint|mechanism|drug_class|trial", "properties": {"key": "value"}}
  ],
  "edges": [
    {"source_label": "...", "target_label": "...", "label": "targets|treats|biomarker_for|measures|tested_in|subtype_of|predicts_response|mechanism_of|prior_therapy|comparator_in", "type": "mechanism|therapeutic|biomarker|trial|classification|predictive"}
  ]
}
Extract: all drugs (experimental+comparator), biomarkers (PD-L1, BCMA, CD38, MRD etc.), diseases, endpoints (ORR, PFS, OS etc.), drug classes (PI, IMiD etc.), mechanisms of action. Include the trial itself as a node. Be thorough - extract every relevant biomedical entity mentioned."""
        )
        safe_trial = {k: v for k, v in trial.items() if k not in ["_id", "eligibility_criteria", "population"]}
        trial_text = json.dumps(safe_trial, indent=2, default=str)
        response = await llm_complete(
            system_prompt,
            f"Extract knowledge graph entities from this clinical trial:\n\n{trial_text}",
        )

        # Parse LLM response - handle markdown code blocks
        kg_data = parse_llm_json(response)

        nodes_created = 0
        edges_created = 0
        node_id_map = {}

        # Create nodes
        for node in kg_data.get("nodes", []):
            label = node.get("label", "").strip()
            ntype = node.get("type", "biomarker").strip()
            props = node.get("properties", {})
            if not label:
                continue
            node_id = await _find_or_create_node(label, ntype, props)
            node_id_map[label] = node_id
            nodes_created += 1

        # Create edges
        for edge in kg_data.get("edges", []):
            src_label = edge.get("source_label", "").strip()
            tgt_label = edge.get("target_label", "").strip()
            elabel = edge.get("label", "related_to")
            etype = edge.get("type", "relationship")
            src_id = node_id_map.get(src_label)
            tgt_id = node_id_map.get(tgt_label)
            if src_id and tgt_id:
                await _create_edge_if_missing(src_id, tgt_id, elabel, etype)
                edges_created += 1

        return {
            "nct_id": nct_id,
            "nodes_created": nodes_created,
            "edges_created": edges_created,
            "entities": kg_data
        }
    except json.JSONDecodeError as e:
        logger.error(f"KG build JSON parse error: {e}, raw response: {response[:500]}")
        raise HTTPException(status_code=500, detail=f"Failed to parse LLM response as JSON: {str(e)}")
    except Exception as e:
        logger.error(f"KG build error: {e}")
        raise HTTPException(status_code=500, detail=f"KG build failed: {str(e)}")

# ─── Routes: Auto-Build KG from PubMed Article ──────────────────────────────

@api_router.post("/pubmed/{pmid}/build-kg")
async def build_pubmed_kg(pmid: str):
    """Extract entities from a PubMed article and build knowledge graph nodes/edges."""
    article = await db.articles.find_one({"pmid": pmid}, {"_id": 0})
    if not article:
        raise HTTPException(status_code=404, detail="Article not found. Search PubMed first.")

    try:
        system_prompt = (
            """You are a biomedical knowledge graph entity extractor. Given a PubMed article title and abstract, extract ALL biomedical entities and relationships.
Return ONLY valid JSON with this exact structure (no markdown, no explanation):
{
  "nodes": [
    {"label": "...", "type": "drug|biomarker|disease|endpoint|mechanism|drug_class|article", "properties": {"key": "value"}}
  ],
  "edges": [
    {"source_label": "...", "target_label": "...", "label": "targets|treats|biomarker_for|measures|tested_in|subtype_of|predicts_response|mechanism_of|reported_in|studied_in", "type": "mechanism|therapeutic|biomarker|literature|classification|predictive"}
  ]
}
Extract: drugs, biomarkers, diseases, endpoints, mechanisms. Include the article itself as an "article" node. Be thorough."""
        )
        text = f"Title: {article.get('title', '')}\n\nAbstract: {article.get('abstract', '')}\n\nJournal: {article.get('journal', '')}"
        response = await llm_complete(
            system_prompt,
            f"Extract knowledge graph entities from this article:\n\n{text}",
        )

        kg_data = parse_llm_json(response)

        nodes_created = 0
        edges_created = 0
        node_id_map = {}

        for node in kg_data.get("nodes", []):
            label = node.get("label", "").strip()
            ntype = node.get("type", "biomarker").strip()
            props = node.get("properties", {})
            if not label:
                continue
            node_id = await _find_or_create_node(label, ntype, props)
            node_id_map[label] = node_id
            nodes_created += 1

        for edge in kg_data.get("edges", []):
            src_label = edge.get("source_label", "").strip()
            tgt_label = edge.get("target_label", "").strip()
            elabel = edge.get("label", "related_to")
            etype = edge.get("type", "relationship")
            src_id = node_id_map.get(src_label)
            tgt_id = node_id_map.get(tgt_label)
            if src_id and tgt_id:
                await _create_edge_if_missing(src_id, tgt_id, elabel, etype)
                edges_created += 1

        return {
            "pmid": pmid,
            "nodes_created": nodes_created,
            "edges_created": edges_created,
            "entities": kg_data
        }
    except json.JSONDecodeError as e:
        logger.error(f"KG build JSON parse error for article: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to parse LLM response: {str(e)}")
    except Exception as e:
        logger.error(f"KG build error for article: {e}")
        raise HTTPException(status_code=500, detail=f"KG build failed: {str(e)}")

# ─── Routes: AI Agent Chat ───────────────────────────────────────────────────

@api_router.post("/agent/chat")
async def agent_chat(msg: ChatMessage):
    try:
        system_prompt = (
            """You are a Biomarker Intelligence Agent for precision medicine strategy. You specialize in:
- Oncology, Neuroscience, Rare Disease, and Immunology biomarkers
- Drug-biomarker relationships and companion diagnostics
- Clinical trial biomarker endpoints and patient selection markers
- Diagnostic technologies and testing platforms
- Competitive intelligence in precision medicine

Provide evidence-based, concise analysis. Reference specific biomarkers, drugs, and trials when relevant. Format responses with clear sections and bullet points."""
        )
        context_prefix = f"Context: {msg.context}\n\n" if msg.context else ""
        response = await llm_complete(system_prompt, f"{context_prefix}{msg.message}")
        return {"response": response, "sources": []}
    except Exception as e:
        logger.error(f"AI chat error: {e}")
        raise HTTPException(status_code=500, detail=f"AI agent error: {str(e)}")

# ─── Routes: Data Sources ────────────────────────────────────────────────────

@api_router.get("/data-sources")
async def get_data_sources():
    now = datetime.now(timezone.utc).isoformat()
    return {
        "sources": [
            {"name": "PubMed", "type": "literature", "status": "active", "transformer": "PubMed BERT", "description": "Biomedical literature - new biomarker discoveries, validation studies, translational research", "last_scan": now, "records": await db.articles.count_documents({})},
            {"name": "ClinicalTrials.gov", "type": "clinical_trials", "status": "active", "transformer": "BioClinical BERT", "description": "Clinical trials - biomarkers used in trials, line of therapy, patient selection markers", "last_scan": now, "records": await db.trials.count_documents({})},
            {"name": "Internal data APIs", "type": "internal", "status": "planned", "transformer": "BioClinical BERT", "description": "Trial data, translational research datasets, internal biomarker programs", "last_scan": None, "records": 0},
            {"name": "Diagnostic DB", "type": "diagnostics", "status": "planned", "transformer": "SAP BERT", "description": "Biomarker testing technologies, diagnostic companies, CDx partnerships", "last_scan": None, "records": 0},
            {"name": "Conferences", "type": "conferences", "status": "planned", "transformer": "SEI BERT/BIO GPT", "description": "ASCO, AACR conference abstracts, publications, press releases", "last_scan": None, "records": 0},
            {"name": "News/Press Releases", "type": "news", "status": "planned", "transformer": "DeBERTa-V3/LongFormer", "description": "CDx partnerships, biomarker announcements, regulatory approvals", "last_scan": None, "records": 0},
        ]
    }

# ─── Seed Demo Data ──────────────────────────────────────────────────────────

async def seed_demo_data():
    existing = await db.trials.find_one({"nct_id": "NCT04165317"})
    if existing:
        logger.info("Demo data already exists")
        return

    logger.info("Seeding demo data...")

    demo_trial = {
        "nct_id": "NCT04165317",
        "title": "A Study of Sasanlimab in People With Non-muscle Invasive Bladder Cancer",
        "official_title": "CREST: A Phase 3, Randomized, Open Label Study to Evaluate the Efficacy and Safety of PF-06801591 (Sasanlimab) in Combination With Bacillus Calmette-Guerin (BCG) in Participants With High-Risk Non-Muscle Invasive Bladder Cancer",
        "status": "COMPLETED",
        "conditions": ["Non-muscle Invasive Bladder Cancer", "Bladder Neoplasm", "Urothelial Carcinoma"],
        "interventions": ["Sasanlimab (PF-06801591)", "Bacillus Calmette-Guerin (BCG)"],
        "phase": "PHASE3",
        "sponsor": "Pfizer",
        "experimental": "Sasanlimab (PF-06801591) + BCG induction and maintenance; Sasanlimab + BCG induction only; Sasanlimab monotherapy (BCG Unresponsive CIS); Sasanlimab monotherapy (BCG Unresponsive NMIBC)",
        "comparator": "BCG induction and maintenance (standard of care)",
        "indication": "Non-Muscle Invasive Bladder Cancer (NMIBC) - High Risk",
        "stage": "Phase 3",
        "indication_type": "Oncology",
        "line_of_therapy": "First-line (BCG-naive, Cohort A); BCG-unresponsive setting (Cohorts B1/B2)",
        "population": "Adults 18+ with histologically confirmed high-risk non-muscle invasive transitional cell carcinoma (TCC) of the urothelium. Complete resection of all Ta/T1 papillary disease required. Refused or ineligible for radical cystectomy (Cohorts B1/B2).",
        "prior_exposure": "Cohort A: BCG-naive (no intravesical BCG within 2 years). Cohorts B1/B2: BCG-unresponsive, completed adequate BCG therapy. No prior anti-PD-1/PD-L1/CTLA-4 therapy allowed.",
        "biomarker": "PD-L1 expression (IHC): High >=25% tumor cells or immune cells; Low <25%. PD-1 pathway as drug target.",
        "primary_outcome": "Event Free Survival (EFS) - Arm A vs Arm C: time from randomization to recurrence of high-grade disease, progression, persistence of CIS, or death",
        "secondary_outcome": "EFS Arm B vs C; Overall Survival (OS) Arms A/B vs C; Complete Response rate (CIS participants); Duration of CR; Time to Recurrence of Low-Grade Disease; Time to Cystectomy; Disease Specific Survival; Safety (TEAEs); QoL (EORTC QLQ-C30, NMIBC24)",
        "start_date": "2020-02",
        "completion_date": "2025-07",
        "enrollment": 1000,
        "brief_summary": "This is a Phase 3, randomized, open-label study evaluating the efficacy and safety of sasanlimab (PF-06801591), an anti-PD-1 monoclonal antibody, in combination with BCG for patients with high-risk non-muscle invasive bladder cancer.",
        "eligibility_criteria": "Inclusion: Histological confirmed high-risk NMIBC (TCC), complete resection of Ta/T1, second TURBT if indicated. Exclusion: Muscle-invasive disease, prior anti-PD-1/PD-L1 therapy, prior radiation to bladder.",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.trials.insert_one({**demo_trial})

    nodes = [
        {"id": "n1", "label": "Sasanlimab", "type": "drug", "properties": {"mechanism": "Anti-PD-1 mAb", "sponsor": "Pfizer", "other_name": "PF-06801591"}},
        {"id": "n2", "label": "PD-L1", "type": "biomarker", "properties": {"category": "Immune Checkpoint", "testing": "IHC", "full_name": "Programmed Death-Ligand 1"}},
        {"id": "n3", "label": "PD-1", "type": "biomarker", "properties": {"category": "Immune Checkpoint", "full_name": "Programmed Cell Death Protein 1"}},
        {"id": "n4", "label": "NMIBC", "type": "disease", "properties": {"area": "Oncology", "full_name": "Non-Muscle Invasive Bladder Cancer"}},
        {"id": "n5", "label": "BCG", "type": "drug", "properties": {"mechanism": "Immunostimulant", "type": "Bacillus Calmette-Guerin"}},
        {"id": "n6", "label": "Bladder Cancer", "type": "disease", "properties": {"area": "Oncology", "icd": "C67"}},
        {"id": "n7", "label": "EFS", "type": "endpoint", "properties": {"type": "Primary", "full_name": "Event Free Survival"}},
        {"id": "n8", "label": "OS", "type": "endpoint", "properties": {"type": "Secondary", "full_name": "Overall Survival"}},
        {"id": "n9", "label": "NCT04165317", "type": "trial", "properties": {"phase": "Phase 3", "sponsor": "Pfizer", "status": "Completed", "name": "CREST"}},
        {"id": "n10", "label": "EGFR", "type": "biomarker", "properties": {"category": "Growth Factor Receptor", "testing": "IHC/FISH"}},
        {"id": "n11", "label": "NSCLC", "type": "disease", "properties": {"area": "Oncology", "full_name": "Non-Small Cell Lung Cancer"}},
        {"id": "n12", "label": "Pembrolizumab", "type": "drug", "properties": {"mechanism": "Anti-PD-1 mAb", "sponsor": "Merck"}},
        {"id": "n13", "label": "TMB", "type": "biomarker", "properties": {"category": "Genomic", "full_name": "Tumor Mutational Burden", "testing": "NGS"}},
        {"id": "n14", "label": "HER2", "type": "biomarker", "properties": {"category": "Growth Factor Receptor", "testing": "IHC/FISH"}},
        {"id": "n15", "label": "Breast Cancer", "type": "disease", "properties": {"area": "Oncology"}},
        {"id": "n16", "label": "Trastuzumab", "type": "drug", "properties": {"mechanism": "Anti-HER2 mAb", "sponsor": "Roche"}},
        {"id": "n17", "label": "BRCA1/2", "type": "biomarker", "properties": {"category": "Genomic", "testing": "NGS"}},
        {"id": "n18", "label": "MSI-H", "type": "biomarker", "properties": {"category": "Genomic", "full_name": "Microsatellite Instability-High", "testing": "IHC/PCR"}},
        {"id": "n19", "label": "CRC", "type": "disease", "properties": {"area": "Oncology", "full_name": "Colorectal Cancer"}},
        {"id": "n20", "label": "Nivolumab", "type": "drug", "properties": {"mechanism": "Anti-PD-1 mAb", "sponsor": "BMS"}},
        {"id": "n21", "label": "ALK", "type": "biomarker", "properties": {"category": "Kinase Fusion", "testing": "FISH/IHC/NGS"}},
        {"id": "n22", "label": "Crizotinib", "type": "drug", "properties": {"mechanism": "ALK/ROS1 inhibitor", "sponsor": "Pfizer"}},
        {"id": "n23", "label": "KRAS G12C", "type": "biomarker", "properties": {"category": "Genomic Mutation", "testing": "NGS/PCR"}},
        {"id": "n24", "label": "Sotorasib", "type": "drug", "properties": {"mechanism": "KRAS G12C inhibitor", "sponsor": "Amgen"}},
    ]

    edges = [
        {"id": "e1", "source": "n1", "target": "n3", "label": "targets", "type": "mechanism"},
        {"id": "e2", "source": "n3", "target": "n2", "label": "interacts with", "type": "biological"},
        {"id": "e3", "source": "n1", "target": "n4", "label": "treats", "type": "therapeutic"},
        {"id": "e4", "source": "n5", "target": "n4", "label": "treats", "type": "therapeutic"},
        {"id": "e5", "source": "n4", "target": "n6", "label": "subtype of", "type": "classification"},
        {"id": "e6", "source": "n9", "target": "n1", "label": "tests", "type": "trial"},
        {"id": "e7", "source": "n9", "target": "n5", "label": "tests", "type": "trial"},
        {"id": "e8", "source": "n9", "target": "n7", "label": "measures", "type": "trial"},
        {"id": "e9", "source": "n9", "target": "n8", "label": "measures", "type": "trial"},
        {"id": "e10", "source": "n2", "target": "n9", "label": "biomarker in", "type": "biomarker"},
        {"id": "e11", "source": "n12", "target": "n3", "label": "targets", "type": "mechanism"},
        {"id": "e12", "source": "n12", "target": "n11", "label": "treats", "type": "therapeutic"},
        {"id": "e13", "source": "n10", "target": "n11", "label": "biomarker for", "type": "biomarker"},
        {"id": "e14", "source": "n2", "target": "n11", "label": "biomarker for", "type": "biomarker"},
        {"id": "e15", "source": "n13", "target": "n12", "label": "predicts response", "type": "predictive"},
        {"id": "e16", "source": "n16", "target": "n14", "label": "targets", "type": "mechanism"},
        {"id": "e17", "source": "n16", "target": "n15", "label": "treats", "type": "therapeutic"},
        {"id": "e18", "source": "n14", "target": "n15", "label": "biomarker for", "type": "biomarker"},
        {"id": "e19", "source": "n17", "target": "n15", "label": "biomarker for", "type": "biomarker"},
        {"id": "e20", "source": "n18", "target": "n19", "label": "biomarker for", "type": "biomarker"},
        {"id": "e21", "source": "n20", "target": "n3", "label": "targets", "type": "mechanism"},
        {"id": "e22", "source": "n20", "target": "n19", "label": "treats", "type": "therapeutic"},
        {"id": "e23", "source": "n18", "target": "n20", "label": "predicts response", "type": "predictive"},
        {"id": "e24", "source": "n21", "target": "n11", "label": "biomarker for", "type": "biomarker"},
        {"id": "e25", "source": "n22", "target": "n21", "label": "targets", "type": "mechanism"},
        {"id": "e26", "source": "n23", "target": "n11", "label": "biomarker for", "type": "biomarker"},
        {"id": "e27", "source": "n24", "target": "n23", "label": "targets", "type": "mechanism"},
        {"id": "e28", "source": "n13", "target": "n20", "label": "predicts response", "type": "predictive"},
    ]

    for node in nodes:
        node["created_at"] = datetime.now(timezone.utc).isoformat()
        await db.knowledge_graph_nodes.insert_one({**node})
    for edge in edges:
        edge["created_at"] = datetime.now(timezone.utc).isoformat()
        await db.knowledge_graph_edges.insert_one({**edge})

    logger.info("Demo data seeded successfully")

# ─── App Config ───────────────────────────────────────────────────────────────

app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup_event():
    await seed_demo_data()

@app.on_event("shutdown")
async def shutdown_db_client():
    mongo_client.close()
