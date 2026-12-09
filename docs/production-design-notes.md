> **Status:** design notes for a possible production version. Nothing in this document is implemented unless the root [README](../README.md) says so. It contains no measurements; it lists the gaps between the prototype and a deployable service and the approaches that would close them.

# HELIX production design notes

## Where the prototype stops

| Area | Prototype today | What a deployable version needs |
|---|---|---|
| Access control | No authentication; CORS defaults to `*` | Authentication on every route, per-user rate limits on the LLM-backed endpoints |
| Ingestion | On demand, when a user searches | Scheduled incremental pulls from ClinicalTrials.gov and PubMed, with idempotent upserts keyed by NCT ID and PMID |
| Model inference | In-process, in a worker thread, CPU | A job queue so long inference does not hold an HTTP request open; batching; optional GPU serving |
| Entity tagging | Curated dictionaries, whole-word matching, attention used only for ranking | Synonym normalization (for example `PD-L1` / `PDL1` / `CD274`), ontology linking, and an annotated evaluation set to measure precision and recall |
| Scores | Raw cosine similarities and attention sums, uncalibrated | Calibration against labelled examples before any score is shown as a probability or used as a hard threshold |
| Knowledge graph | Two MongoDB collections, neighborhoods assembled in application code | Provenance on every node and edge (source document, extractor, model version, timestamp); a graph store if multi-hop queries become common |
| LLM output | Parsed as JSON on a best-effort basis | Schema-validated output, retries on invalid JSON, and review before LLM-proposed edges are treated as curated |

## Risk of incorrect output, by component

| Component | Failure mode | Mitigation |
|---|---|---|
| Dictionary tagger | False positives on ambiguous short terms (for example the English word "met" and the gene symbol MET); misses anything not in the dictionaries | Context rules or a fine-tuned NER model for ambiguous symbols; evaluation on annotated abstracts and trial records |
| Zero-shot BERT scoring | Similarity to hand-written prototype phrases does not equal relevance; un-fine-tuned BERT embeddings are highly anisotropic, so cosine values cluster close together | Use the scores for ranking only; fine-tune or calibrate before using thresholds |
| LLM analysis and graph extraction | Can state relationships that the source text does not support | Ground prompts in the retrieved trial or abstract only, require the model to cite the supporting text span, and cross-check proposed edges against entities the dictionary tagger found in the same document |
| Source registries | Records can be incomplete or out of date | Store retrieval timestamps and refresh cached records on a schedule |

## Grounding LLM answers

The chat endpoint currently answers from the model alone. A grounded version would:

1. Embed cached trials and abstracts and store the vectors.
2. Retrieve the top matching documents for each question.
3. Send only those documents to the model and ask for answers with PMID or NCT ID citations.
4. Return the citations in the `sources` field, which the API already exposes but leaves empty.

## Operational concerns

- External API limits: NCBI E-utilities and ClinicalTrials.gov both rate-limit clients; a scheduler should back off and cache aggressively.
- Model downloads: the two BERT checkpoints are fetched from the Hugging Face Hub on first use; a deployment should bake them into the image or a volume.
- Observability: log request IDs for LLM calls, inference latency per model, and JSON parse failures from graph extraction.
