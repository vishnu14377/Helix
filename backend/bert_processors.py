"""
BERT Transformer Processing Pipelines for HELIX
- PubMed BERT: Article processing, biomarker entity extraction, relevance scoring
- BioClinical BERT: Trial processing, clinical entity extraction, relationship scoring
"""

import torch
import numpy as np
import re
import logging
from transformers import AutoTokenizer, AutoModel

logger = logging.getLogger(__name__)

# Biomedical concept dictionaries for entity recognition
BIOMARKER_TERMS = {
    "pd-l1", "pd-1", "egfr", "her2", "her-2", "brca", "brca1", "brca2", "tmb",
    "msi", "msi-h", "msi-high", "alk", "kras", "braf", "ntrk", "ros1", "ret",
    "met", "fgfr", "pik3ca", "tp53", "cdkn2a", "erbb2", "vegf", "vegfr",
    "ctla-4", "ctla4", "lag-3", "lag3", "tim-3", "tigit", "cd8", "cd4",
    "cd19", "cd20", "cd38", "bcr-abl", "jak2", "idh1", "idh2", "flt3",
    "npm1", "psa", "cea", "ca-125", "ca125", "afp", "beta-hcg", "ldh",
    "crp", "il-6", "il6", "tnf", "interferon", "ki-67", "ki67", "p53",
    "microsatellite", "tumor mutational burden", "programmed death",
    "ctdna", "cfdna", "circulating tumor", "liquid biopsy",
}

DRUG_TERMS = {
    "pembrolizumab", "nivolumab", "atezolizumab", "durvalumab", "avelumab",
    "ipilimumab", "trastuzumab", "bevacizumab", "cetuximab", "rituximab",
    "sasanlimab", "bcg", "cisplatin", "carboplatin", "docetaxel", "paclitaxel",
    "gemcitabine", "pemetrexed", "erlotinib", "gefitinib", "osimertinib",
    "crizotinib", "alectinib", "lorlatinib", "sotorasib", "adagrasib",
    "olaparib", "rucaparib", "niraparib", "talazoparib", "vemurafenib",
    "dabrafenib", "trametinib", "encorafenib", "binimetinib",
    "lenvatinib", "sorafenib", "regorafenib", "cabozantinib", "axitinib",
    "sunitinib", "pazopanib", "imatinib", "dasatinib", "nilotinib",
    "ibrutinib", "acalabrutinib", "venetoclax", "idelalisib",
}

DISEASE_TERMS = {
    "cancer", "carcinoma", "adenocarcinoma", "melanoma", "lymphoma", "leukemia",
    "sarcoma", "glioblastoma", "glioma", "mesothelioma", "myeloma",
    "nsclc", "sclc", "nmibc", "mibc", "crc", "hcc", "rcc", "tnbc",
    "bladder", "breast", "lung", "colon", "colorectal", "pancreatic",
    "ovarian", "prostate", "gastric", "esophageal", "hepatocellular",
    "renal", "endometrial", "cervical", "thyroid", "head and neck",
    "non-small cell", "small cell", "non-muscle invasive", "muscle invasive",
    "metastatic", "locally advanced", "recurrent", "refractory", "relapsed",
}

CLINICAL_TERMS = {
    "overall survival", "progression-free survival", "event-free survival",
    "disease-free survival", "objective response", "complete response",
    "partial response", "stable disease", "progressive disease",
    "duration of response", "time to progression", "hazard ratio",
    "confidence interval", "median survival", "overall response rate",
    "pathological complete response", "minimal residual disease",
    "adverse event", "dose-limiting toxicity", "maximum tolerated dose",
    "first-line", "second-line", "third-line", "neoadjuvant", "adjuvant",
    "maintenance", "salvage", "induction", "consolidation",
    "phase 1", "phase 2", "phase 3", "phase i", "phase ii", "phase iii",
    "randomized", "open-label", "double-blind", "placebo-controlled",
    "companion diagnostic", "cdx", "fda approved", "ema approved",
}

TESTING_TECH_TERMS = {
    "ihc", "immunohistochemistry", "fish", "fluorescence in situ",
    "ngs", "next-generation sequencing", "pcr", "polymerase chain reaction",
    "rt-pcr", "qpcr", "elisa", "western blot", "flow cytometry",
    "mass spectrometry", "whole exome sequencing", "whole genome sequencing",
    "rna-seq", "single-cell", "spatial transcriptomics", "multiplex",
    "foundationone", "guardant", "tempus", "caris", "myriad",
}


def _mean_pool(hidden_states, attention_mask):
    """Mean pooling of token embeddings weighted by attention mask."""
    mask_expanded = attention_mask.unsqueeze(-1).expand(hidden_states.size()).float()
    sum_embeddings = torch.sum(hidden_states * mask_expanded, dim=1)
    sum_mask = torch.clamp(mask_expanded.sum(dim=1), min=1e-9)
    return sum_embeddings / sum_mask


def _cosine_similarity(a, b):
    """Compute cosine similarity between two vectors."""
    a_norm = a / (np.linalg.norm(a) + 1e-9)
    b_norm = b / (np.linalg.norm(b) + 1e-9)
    return float(np.dot(a_norm, b_norm))


def _extract_entities_from_text(text, attention_weights, tokens, tokenizer):
    """Extract named entities using attention weights + dictionary matching."""
    text_lower = text.lower()
    entities = []
    seen = set()

    # Dictionary-based extraction with attention scoring
    for term_set, entity_type in [
        (BIOMARKER_TERMS, "biomarker"),
        (DRUG_TERMS, "drug"),
        (DISEASE_TERMS, "disease"),
        (CLINICAL_TERMS, "clinical_endpoint"),
        (TESTING_TECH_TERMS, "testing_technology"),
    ]:
        for term in term_set:
            if term in text_lower and term not in seen:
                # Find position in text
                start_idx = text_lower.find(term)
                # Get attention score for this region
                char_to_token = []
                current_char = 0
                for t_idx, token in enumerate(tokens):
                    clean_token = token.replace("##", "").replace("[CLS]", "").replace("[SEP]", "").replace("[PAD]", "")
                    for _ in clean_token:
                        char_to_token.append(t_idx)
                        current_char += 1

                # Compute attention score for matched region
                attn_score = 0.5  # default
                if attention_weights is not None and len(char_to_token) > 0:
                    token_indices = set()
                    for ci in range(max(0, start_idx), min(start_idx + len(term), len(char_to_token))):
                        token_indices.add(char_to_token[ci])
                    if token_indices:
                        scores = [float(attention_weights[ti]) for ti in token_indices if ti < len(attention_weights)]
                        if scores:
                            attn_score = np.mean(scores)

                # Find the original case version
                original_term = text[start_idx:start_idx + len(term)] if start_idx >= 0 else term

                entities.append({
                    "text": original_term,
                    "type": entity_type,
                    "attention_score": round(attn_score, 4),
                    "position": start_idx,
                })
                seen.add(term)

    # Sort by attention score
    entities.sort(key=lambda x: x["attention_score"], reverse=True)
    return entities


class PubMedBERTProcessor:
    """Process PubMed articles using PubMedBERT for entity extraction and relevance scoring."""

    MODEL_NAME = "microsoft/BiomedNLP-PubMedBERT-base-uncased-abstract-fulltext"

    def __init__(self):
        self.tokenizer = None
        self.model = None
        self._loaded = False
        self._concept_embeddings = {}

    def _load(self):
        if self._loaded:
            return
        logger.info("Loading PubMedBERT model...")
        self.tokenizer = AutoTokenizer.from_pretrained(self.MODEL_NAME)
        self.model = AutoModel.from_pretrained(self.MODEL_NAME, attn_implementation="eager")
        self.model.eval()
        self._loaded = True
        # Pre-compute concept embeddings for classification
        concepts = {
            "biomarker_discovery": "novel biomarker identification discovery new diagnostic marker",
            "validation_study": "biomarker validation clinical study prospective cohort confirmation",
            "translational_research": "translational research bench to bedside drug development target",
            "companion_diagnostic": "companion diagnostic CDx FDA approved assay test kit",
            "therapeutic_response": "treatment response prediction therapy outcome biomarker",
        }
        for key, text in concepts.items():
            self._concept_embeddings[key] = self._get_embedding(text)
        logger.info("PubMedBERT model loaded and concept embeddings computed.")

    def _get_embedding(self, text):
        inputs = self.tokenizer(text, return_tensors="pt", truncation=True, max_length=512, padding=True)
        with torch.no_grad():
            outputs = self.model(**inputs)
        return _mean_pool(outputs.last_hidden_state, inputs["attention_mask"]).squeeze().numpy()

    def _get_attention_weights(self, text):
        inputs = self.tokenizer(text, return_tensors="pt", truncation=True, max_length=512, padding=True)
        with torch.no_grad():
            outputs = self.model(**inputs, output_attentions=True)
        # Average attention across all heads in last layer, then sum across positions
        last_layer_attention = outputs.attentions[-1].mean(dim=1).squeeze()
        token_importance = last_layer_attention.sum(dim=0)
        tokens = self.tokenizer.convert_ids_to_tokens(inputs["input_ids"][0])
        return token_importance, tokens

    def process_article(self, title, abstract):
        """Process a PubMed article through PubMedBERT."""
        self._load()
        full_text = f"{title}. {abstract}" if abstract else title

        # Get embedding for the article
        article_embedding = self._get_embedding(full_text)

        # Biomarker relevance score
        biomarker_query = "biomarker diagnostic predictive prognostic companion diagnostic precision medicine"
        biomarker_embedding = self._get_embedding(biomarker_query)
        relevance_score = _cosine_similarity(article_embedding, biomarker_embedding)

        # Article classification via similarity to concept embeddings
        classification = {}
        for concept_name, concept_emb in self._concept_embeddings.items():
            sim = _cosine_similarity(article_embedding, concept_emb)
            classification[concept_name] = round(sim, 4)

        # Primary category
        primary_category = max(classification, key=classification.get)

        # Entity extraction with attention
        attention_weights, tokens = self._get_attention_weights(full_text[:1000])
        entities = _extract_entities_from_text(full_text, attention_weights, tokens, self.tokenizer)

        # Top attention tokens (non-entity important terms)
        top_tokens = []
        if attention_weights is not None:
            mean_attn = float(attention_weights.mean())
            std_attn = float(attention_weights.std())
            threshold = mean_attn + std_attn
            for idx, (token, score) in enumerate(zip(tokens, attention_weights)):
                clean = token.replace("##", "")
                if float(score) > threshold and clean not in ["[CLS]", "[SEP]", "[PAD]", ".", ",", ";", ":"]:
                    top_tokens.append({"token": clean, "score": round(float(score), 4)})
            top_tokens.sort(key=lambda x: x["score"], reverse=True)
            top_tokens = top_tokens[:15]

        return {
            "model": "PubMed BERT",
            "model_id": self.MODEL_NAME,
            "relevance_score": round(relevance_score, 4),
            "primary_category": primary_category.replace("_", " ").title(),
            "classification_scores": classification,
            "entities": entities[:25],
            "entity_summary": {
                "biomarkers": [e["text"] for e in entities if e["type"] == "biomarker"],
                "drugs": [e["text"] for e in entities if e["type"] == "drug"],
                "diseases": [e["text"] for e in entities if e["type"] == "disease"],
                "endpoints": [e["text"] for e in entities if e["type"] == "clinical_endpoint"],
                "technologies": [e["text"] for e in entities if e["type"] == "testing_technology"],
            },
            "attention_highlights": top_tokens,
        }


class BioClinicalBERTProcessor:
    """Process clinical trial data using BioClinicalBERT for entity extraction and relationship scoring."""

    MODEL_NAME = "emilyalsentzer/Bio_ClinicalBERT"

    def __init__(self):
        self.tokenizer = None
        self.model = None
        self._loaded = False
        self._relationship_embeddings = {}

    def _load(self):
        if self._loaded:
            return
        logger.info("Loading BioClinicalBERT model...")
        self.tokenizer = AutoTokenizer.from_pretrained(self.MODEL_NAME)
        self.model = AutoModel.from_pretrained(self.MODEL_NAME, attn_implementation="eager")
        self.model.eval()
        self._loaded = True
        # Pre-compute relationship type embeddings
        relationships = {
            "targets": "drug targets protein receptor inhibits blocks binding",
            "treats": "drug treats disease indication therapy treatment approved",
            "biomarker_for": "biomarker diagnostic marker indicator predictor disease",
            "predicts_response": "biomarker predicts response treatment outcome efficacy",
            "companion_diagnostic": "companion diagnostic CDx assay test required approved",
            "resistance_marker": "resistance biomarker treatment failure acquired mutation",
        }
        for key, text in relationships.items():
            self._relationship_embeddings[key] = self._get_embedding(text)
        logger.info("BioClinicalBERT model loaded and relationship embeddings computed.")

    def _get_embedding(self, text):
        inputs = self.tokenizer(text, return_tensors="pt", truncation=True, max_length=512, padding=True)
        with torch.no_grad():
            outputs = self.model(**inputs)
        return _mean_pool(outputs.last_hidden_state, inputs["attention_mask"]).squeeze().numpy()

    def _get_attention_weights(self, text):
        inputs = self.tokenizer(text, return_tensors="pt", truncation=True, max_length=512, padding=True)
        with torch.no_grad():
            outputs = self.model(**inputs, output_attentions=True)
        last_layer_attention = outputs.attentions[-1].mean(dim=1).squeeze()
        token_importance = last_layer_attention.sum(dim=0)
        tokens = self.tokenizer.convert_ids_to_tokens(inputs["input_ids"][0])
        return token_importance, tokens

    def process_trial(self, trial_data):
        """Process a clinical trial through BioClinicalBERT."""
        self._load()

        # Compose trial text from available fields
        text_parts = [
            trial_data.get("title", ""),
            trial_data.get("official_title", ""),
            trial_data.get("brief_summary", ""),
            f"Conditions: {', '.join(trial_data.get('conditions', []))}",
            f"Interventions: {', '.join(trial_data.get('interventions', []))}",
            f"Phase: {trial_data.get('phase', '')}",
            f"Experimental: {trial_data.get('experimental', '')}",
            f"Comparator: {trial_data.get('comparator', '')}",
        ]
        full_text = " ".join([p for p in text_parts if p and not p.endswith(": ")])

        # Get trial embedding
        trial_embedding = self._get_embedding(full_text[:1500])

        # Relationship type scoring
        relationship_scores = {}
        for rel_name, rel_emb in self._relationship_embeddings.items():
            relationship_scores[rel_name] = round(_cosine_similarity(trial_embedding, rel_emb), 4)

        # Entity extraction
        attention_weights, tokens = self._get_attention_weights(full_text[:1000])
        entities = _extract_entities_from_text(full_text, attention_weights, tokens, self.tokenizer)

        # Also process eligibility criteria for additional entities
        eligibility = trial_data.get("eligibility_criteria", "") or trial_data.get("population", "")
        if eligibility:
            elig_attn, elig_tokens = self._get_attention_weights(eligibility[:500])
            elig_entities = _extract_entities_from_text(eligibility, elig_attn, elig_tokens, self.tokenizer)
            seen_texts = {e["text"].lower() for e in entities}
            for ee in elig_entities:
                if ee["text"].lower() not in seen_texts:
                    entities.append(ee)
                    seen_texts.add(ee["text"].lower())

        # Identify biomarker-drug pairs
        biomarkers = [e for e in entities if e["type"] == "biomarker"]
        drugs = [e for e in entities if e["type"] == "drug"]
        biomarker_drug_pairs = []
        for bm in biomarkers:
            for drug in drugs:
                pair_text = f"{bm['text']} {drug['text']} treatment response biomarker drug"
                pair_embedding = self._get_embedding(pair_text)
                pair_score = _cosine_similarity(pair_embedding, self._relationship_embeddings.get("predicts_response", pair_embedding))
                biomarker_drug_pairs.append({
                    "biomarker": bm["text"],
                    "drug": drug["text"],
                    "relationship_score": round(pair_score, 4),
                })
        biomarker_drug_pairs.sort(key=lambda x: x["relationship_score"], reverse=True)

        # Line of therapy detection
        lot_text = full_text.lower()
        line_of_therapy = []
        if any(t in lot_text for t in ["first-line", "first line", "1l ", "frontline", "front-line"]):
            line_of_therapy.append("First-line")
        if any(t in lot_text for t in ["second-line", "second line", "2l "]):
            line_of_therapy.append("Second-line")
        if any(t in lot_text for t in ["third-line", "third line", "3l "]):
            line_of_therapy.append("Third-line")
        if any(t in lot_text for t in ["neoadjuvant"]):
            line_of_therapy.append("Neoadjuvant")
        if any(t in lot_text for t in ["adjuvant"]) and "neoadjuvant" not in lot_text:
            line_of_therapy.append("Adjuvant")
        if any(t in lot_text for t in ["maintenance"]):
            line_of_therapy.append("Maintenance")
        if any(t in lot_text for t in ["salvage", "refractory", "relapsed"]):
            line_of_therapy.append("Salvage/Refractory")

        # Phase classification
        phase_embedding = self._get_embedding(f"Phase {trial_data.get('phase', 'unknown')} clinical trial")

        return {
            "model": "BioClinical BERT",
            "model_id": self.MODEL_NAME,
            "entities": entities[:30],
            "entity_summary": {
                "biomarkers": list(set(e["text"] for e in entities if e["type"] == "biomarker")),
                "drugs": list(set(e["text"] for e in entities if e["type"] == "drug")),
                "diseases": list(set(e["text"] for e in entities if e["type"] == "disease")),
                "endpoints": list(set(e["text"] for e in entities if e["type"] == "clinical_endpoint")),
                "technologies": list(set(e["text"] for e in entities if e["type"] == "testing_technology")),
            },
            "biomarker_drug_relationships": biomarker_drug_pairs[:10],
            "relationship_type_scores": relationship_scores,
            "detected_line_of_therapy": line_of_therapy or ["Not determined"],
            "trial_classification": {
                "is_biomarker_driven": any(e["type"] == "biomarker" for e in entities),
                "has_companion_diagnostic": relationship_scores.get("companion_diagnostic", 0) > 0.75,
                "therapeutic_area": trial_data.get("indication_type", "Unknown"),
            },
        }


# Singleton instances (lazy loaded)
_pubmed_bert = None
_bioclinical_bert = None


def get_pubmed_bert():
    global _pubmed_bert
    if _pubmed_bert is None:
        _pubmed_bert = PubMedBERTProcessor()
    return _pubmed_bert


def get_bioclinical_bert():
    global _bioclinical_bert
    if _bioclinical_bert is None:
        _bioclinical_bert = BioClinicalBERTProcessor()
    return _bioclinical_bert
