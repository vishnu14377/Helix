"""API tests with MongoDB, the LLM and external HTTP services replaced by fakes."""
import asyncio
import json

import httpx

import server

DEMO_NCT = "NCT04165317"

STUDY_PAYLOAD = {
    "protocolSection": {
        "identificationModule": {"nctId": "NCT00000001", "briefTitle": "Example HER2 study"},
        "statusModule": {"overallStatus": "RECRUITING", "startDateStruct": {"date": "2024-01"}},
        "conditionsModule": {"conditions": ["HER2-positive Breast Cancer"]},
        "armsInterventionsModule": {
            "armGroups": [
                {"label": "Drug A", "type": "EXPERIMENTAL"},
                {"label": "Standard of care", "type": "ACTIVE_COMPARATOR"},
            ],
            "interventions": [{"name": "Trastuzumab"}],
        },
        "designModule": {"phases": ["PHASE2"], "enrollmentInfo": {"count": 120}},
        "sponsorCollaboratorsModule": {"leadSponsor": {"name": "Example Sponsor"}},
        "eligibilityModule": {"eligibilityCriteria": "HER2 positive by IHC"},
        "outcomesModule": {"primaryOutcomes": [{"measure": "Objective response rate"}]},
    }
}

PUBMED_XML = """<?xml version="1.0"?>
<PubmedArticleSet>
  <PubmedArticle>
    <MedlineCitation>
      <PMID>12345</PMID>
      <Article>
        <Journal><Title>Example Journal</Title><JournalIssue><PubDate><Year>2025</Year><Month>Jan</Month></PubDate></JournalIssue></Journal>
        <ArticleTitle>PD-L1 expression in bladder cancer</ArticleTitle>
        <Abstract>
          <AbstractText Label="BACKGROUND">PD-L1 is a biomarker.</AbstractText>
          <AbstractText Label="RESULTS">Response was higher.</AbstractText>
        </Abstract>
        <AuthorList><Author><LastName>User</LastName><ForeName>Example</ForeName></Author></AuthorList>
      </Article>
    </MedlineCitation>
    <PubmedData><ArticleIdList><ArticleId IdType="doi">10.0000/example</ArticleId></ArticleIdList></PubmedData>
  </PubmedArticle>
</PubmedArticleSet>"""


def run(coro):
    return asyncio.run(coro)


def test_startup_seeds_demo_trial_and_graph(client):
    stats = client.get("/api/dashboard/stats").json()
    assert stats["trials_analyzed"] == 1
    assert stats["graph_nodes"] == 24
    assert stats["graph_edges"] == 28
    assert stats["therapeutic_areas"]["oncology"] == 1
    assert stats["recent_trials"][0]["nct_id"] == DEMO_NCT


def test_data_sources_use_neutral_labels(client):
    sources = client.get("/api/data-sources").json()["sources"]
    assert [s["name"] for s in sources] == [
        "PubMed", "ClinicalTrials.gov", "Internal data APIs", "Diagnostic DB", "Conferences", "News/Press Releases",
    ]
    assert [s["status"] for s in sources].count("active") == 2


def test_trial_search_summarizes_studies(client, monkeypatch):
    monkeypatch.setattr(server, "_search_trials_sync", lambda q, n: {"studies": [STUDY_PAYLOAD], "totalCount": 1})
    body = client.get("/api/trials/search", params={"query": "HER2"}).json()
    assert body["total"] == 1
    assert body["results"][0] == {
        "nct_id": "NCT00000001",
        "title": "Example HER2 study",
        "status": "RECRUITING",
        "conditions": ["HER2-positive Breast Cancer"],
        "interventions": ["Trastuzumab"],
        "phase": "PHASE2",
        "sponsor": "Example Sponsor",
    }


def test_trial_search_returns_502_when_registry_fails(client, monkeypatch):
    def boom(q, n):
        raise RuntimeError("network down")

    monkeypatch.setattr(server, "_search_trials_sync", boom)
    assert client.get("/api/trials/search").status_code == 502


def test_trial_detail_fetches_normalizes_and_caches(client, fake_db, monkeypatch):
    calls = []

    def fake_fetch(nct_id):
        calls.append(nct_id)
        return STUDY_PAYLOAD

    monkeypatch.setattr(server, "_fetch_trial_sync", fake_fetch)
    first = client.get("/api/trials/NCT00000001").json()
    second = client.get("/api/trials/NCT00000001").json()

    assert calls == ["NCT00000001"]  # second request served from the cache
    assert first["experimental"] == "Drug A"
    assert first["comparator"] == "Standard of care"
    assert first["indication_type"] == "Oncology"
    assert first["enrollment"] == 120
    assert second["title"] == "Example HER2 study"
    assert run(fake_db.trials.count_documents({})) == 2


def test_analyze_trial_stores_llm_analysis(client, fake_db, llm_calls):
    llm_calls.reply = "PD-L1 is the selection biomarker."
    body = client.post(f"/api/trials/{DEMO_NCT}/analyze").json()

    assert body == {"nct_id": DEMO_NCT, "analysis": "PD-L1 is the selection biomarker."}
    assert DEMO_NCT in llm_calls[0]["user"]
    stored = run(fake_db.trials.find_one({"nct_id": DEMO_NCT}))
    assert stored["ai_analysis"] == "PD-L1 is the selection biomarker."


def test_analyze_unknown_trial_is_404(client, llm_calls):
    assert client.post("/api/trials/NCT99999999/analyze").status_code == 404
    assert llm_calls == []


def test_build_trial_kg_parses_fenced_json_and_reuses_nodes(client, fake_db, llm_calls):
    graph = {
        "nodes": [
            {"label": "Sasanlimab", "type": "drug"},  # already seeded
            {"label": "BCG-unresponsive CIS", "type": "disease"},
        ],
        "edges": [
            {"source_label": "Sasanlimab", "target_label": "BCG-unresponsive CIS", "label": "treats", "type": "therapeutic"},
            {"source_label": "Sasanlimab", "target_label": "Unknown node", "label": "treats", "type": "therapeutic"},
        ],
    }
    llm_calls.reply = "```json\n" + json.dumps(graph) + "\n```"

    body = client.post(f"/api/trials/{DEMO_NCT}/build-kg").json()

    assert body["nodes_created"] == 2  # counts processed nodes, including reused ones
    assert body["edges_created"] == 1  # edge to an unknown label is skipped
    assert run(fake_db.knowledge_graph_nodes.count_documents({"label": "Sasanlimab"})) == 1
    assert run(fake_db.knowledge_graph_nodes.count_documents({})) == 25

    # Running it again must not duplicate nodes or edges.
    client.post(f"/api/trials/{DEMO_NCT}/build-kg")
    assert run(fake_db.knowledge_graph_nodes.count_documents({})) == 25
    assert run(fake_db.knowledge_graph_edges.count_documents({})) == 29


def test_build_trial_kg_with_malformed_json_is_500(client, llm_calls):
    llm_calls.reply = "not json"
    response = client.post(f"/api/trials/{DEMO_NCT}/build-kg")
    assert response.status_code == 500
    assert "Failed to parse LLM response" in response.json()["detail"]


def test_pubmed_search_parses_and_caches_articles(client, fake_db, monkeypatch):
    def handler(request):
        if "esearch" in request.url.path:
            return httpx.Response(200, json={"esearchresult": {"idlist": ["12345"], "count": "1"}})
        return httpx.Response(200, text=PUBMED_XML)

    real_async_client = httpx.AsyncClient
    monkeypatch.setattr(server.httpx, "AsyncClient", lambda: real_async_client(transport=httpx.MockTransport(handler)))

    body = client.get("/api/pubmed/search", params={"query": "PD-L1"}).json()

    article = body["results"][0]
    assert body["total"] == 1
    assert article["pmid"] == "12345"
    assert article["abstract"] == "BACKGROUND: PD-L1 is a biomarker. RESULTS: Response was higher."
    assert article["authors"] == ["Example User"]
    assert article["pub_date"] == "Jan 2025"
    assert article["doi"] == "10.0000/example"
    assert run(fake_db.articles.count_documents({"pmid": "12345"})) == 1


def test_process_trial_bert_backfills_fields_and_caches(client, fake_db, monkeypatch):
    class FakeProcessor:
        calls = 0

        def process_trial(self, trial):
            FakeProcessor.calls += 1
            return {
                "model": "BioClinical BERT",
                "entity_summary": {"biomarkers": ["PD-L1"]},
                "detected_line_of_therapy": ["Maintenance"],
            }

    monkeypatch.setattr(server, "get_bioclinical_bert", lambda: FakeProcessor())
    run(fake_db.trials.insert_one({"nct_id": "NCT00000002", "title": "t", "biomarker": "", "line_of_therapy": ""}))

    first = client.post("/api/trials/NCT00000002/process-bert").json()
    second = client.post("/api/trials/NCT00000002/process-bert").json()

    assert FakeProcessor.calls == 1
    assert first["nct_id"] == second["nct_id"] == "NCT00000002"
    stored = run(fake_db.trials.find_one({"nct_id": "NCT00000002"}))
    assert stored["biomarker"] == "PD-L1"
    assert stored["line_of_therapy"] == "Maintenance"
    assert stored["bert_biomarkers"] == ["PD-L1"]


def test_process_article_requires_cached_article(client):
    assert client.post("/api/pubmed/00000/process").status_code == 404


def test_knowledge_graph_trial_neighbourhood(client):
    body = client.get("/api/knowledge-graph", params={"trial_id": DEMO_NCT}).json()
    labels = {n["label"] for n in body["nodes"]}
    assert {DEMO_NCT, "Sasanlimab", "BCG", "EFS", "OS", "PD-L1"} <= labels
    assert "Crizotinib" not in labels
    node_ids = {n["id"] for n in body["nodes"]}
    assert all(e["source"] in node_ids and e["target"] in node_ids for e in body["edges"])


def test_agent_chat_passes_context(client, llm_calls):
    llm_calls.reply = "TMB is a pan-tumour biomarker."
    body = client.post("/api/agent/chat", json={"message": "What is TMB?", "context": "oncology"}).json()
    assert body == {"response": "TMB is a pan-tumour biomarker.", "sources": []}
    assert llm_calls[0]["user"] == "Context: oncology\n\nWhat is TMB?"


def test_transformers_status_does_not_load_models(client):
    body = client.get("/api/transformers/status").json()
    assert body["pubmed_bert"]["status"] in {"idle", "ready"}
    assert body["bioclinical_bert"]["model_id"] == "emilyalsentzer/Bio_ClinicalBERT"
