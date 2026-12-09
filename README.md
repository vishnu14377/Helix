# HELIX: Biomarker Intelligence Workbench

A full-stack prototype for precision-medicine research. It pulls clinical trials from ClinicalTrials.gov and abstracts from PubMed, runs them through domain BERT encoders (PubMedBERT, Bio_ClinicalBERT) and an LLM to pull out biomarker, drug, disease and endpoint entities, and merges the results into an interactive knowledge graph.

[![CI](https://github.com/vishnu14377/Helix/actions/workflows/ci.yml/badge.svg)](https://github.com/vishnu14377/Helix/actions/workflows/ci.yml)
![Backend: FastAPI](https://img.shields.io/badge/backend-FastAPI-009688?logo=fastapi&logoColor=white)
![Frontend: React 19](https://img.shields.io/badge/frontend-React%2019-61DAFB?logo=react&logoColor=black)
![NLP: Hugging Face Transformers](https://img.shields.io/badge/NLP-Hugging%20Face%20Transformers-FFD21E?logo=huggingface&logoColor=black)
![Database: MongoDB](https://img.shields.io/badge/database-MongoDB-47A248?logo=mongodb&logoColor=white)

## Overview

Tracking which biomarkers show up in which trials and papers usually means reading registry records and abstracts by hand. HELIX automates the first pass. A user searches ClinicalTrials.gov or PubMed from the UI, and the backend caches the fetched records in MongoDB. Each record can then go through two extraction paths:

1. **Local transformer pipeline.** PubMedBERT (for articles) or Bio_ClinicalBERT (for trials) scores the text zero-shot against prototype phrases by cosine similarity and tags entities from curated biomedical dictionaries, ranked by model attention.
2. **LLM pipeline.** Claude, called through the official Anthropic Python SDK, writes a narrative biomarker analysis and returns entities and typed relationships as JSON. The backend merges that JSON into a knowledge graph.

The frontend draws the graph as a force-directed network that you can filter. It also has a chat agent for free-form biomarker questions.

## Key features

- **Clinical trial search and normalization.** Searches the ClinicalTrials.gov v2 API, then pulls each trial's full record into one flat document: arms, comparator, phases, primary and secondary outcomes, eligibility, enrollment and sponsor. If any condition matches an oncology keyword, the trial is flagged as Oncology.
- **PubMed literature search.** Uses NCBI E-utilities (`esearch` + `efetch`) and parses the XML into title, structured abstract sections, up to five authors, journal, publication date and DOI. New articles are cached by PMID.
- **PubMedBERT article processing.**
  - A biomarker relevance score: the cosine similarity (between -1 and 1, uncalibrated) of the mean-pooled article embedding and a fixed biomarker query phrase. The UI shows it as a similarity score in one neutral colour, not as a percentage or a good/bad band.
  - A zero-shot classifier sorts articles into five categories (biomarker discovery, validation study, translational research, companion diagnostic, therapeutic response) by cosine similarity to prototype-phrase embeddings.
  - Dictionary-based entity tagging covers biomarkers, drugs, diseases, clinical endpoints and testing technologies. Matching is case-insensitive (ASCII case folding, so look-alike letters such as `ſ` do not count as `s`) and whole-word (so `RET` does not match inside `interpret`), the longest term wins where terms overlap (`MSI-H` over `MSI`), and every occurrence is returned with character offsets.
  - Tags are ranked by last-layer attention. Character spans are mapped to tokens with the fast tokenizer's `offset_mapping`. The response also lists the top attention tokens.
- **Bio_ClinicalBERT trial processing.**
  - Tags entities in the trial text and the eligibility criteria. Each entity records which text it came from (`source`), since its occurrence offsets refer to that text.
  - Scores biomarker-drug pairs against a "predicts response" prototype, scores relationship types, and detects line of therapy with rules (first-line, maintenance, neoadjuvant, and so on).
  - Sets `has_companion_diagnostic` when the trial's cosine similarity to a companion-diagnostic prototype phrase exceeds 0.75. That threshold is a hand-picked heuristic (`COMPANION_DIAGNOSTIC_SIMILARITY_THRESHOLD` in `bert_processors.py`), not a calibrated cut-off; the UI labels it "Possible CDx (heuristic)".
  - Copies the detected biomarkers and line of therapy back to the trial record when those fields are empty. If no line-of-therapy rule matches, the value written is `Not determined`. The raw detections are also stored on the trial as `bert_line_of_therapy` and, when at least one biomarker is found, `bert_biomarkers`.
- **Model serving.** Each model loads once, on first use. Inference runs in a worker thread so it does not block the async API, and results are cached per PMID or NCT ID in `bert_results`.
- **LLM access.** `llm_complete()` in `server.py` sends one single-turn request through `AsyncAnthropic` (`messages.create` on the beta endpoint, with server-side refusal fallback set to `default`) and returns the text blocks. The model defaults to `claude-sonnet-5-5` and can be changed with `ANTHROPIC_MODEL`. A refused request surfaces as an HTTP 500 with an explanatory message.
- **LLM trial analysis.** Produces a narrative biomarker analysis of a trial (biomarkers, line of therapy, prior exposure, diagnostic feasibility) and stores it on the trial document.
- **LLM knowledge-graph construction.** Works from a trial or an article:
  - The prompt asks for a fixed JSON schema of node types (drug, biomarker, disease, endpoint, mechanism, drug class, trial or article) and relation labels.
  - The backend strips any code fences from the reply before parsing it.
  - Nodes are reused when label and type match (otherwise created). Edges are skipped when the same source, target and label already exist.
- **Knowledge graph explorer.**
  - The graph is drawn on a canvas with `react-force-graph-2d`.
  - You can filter by node type and relationship label, focus on one type at a time, and narrow the graph to one trial's neighborhood (computed by the backend).
  - Clicking a node opens a detail panel with its relationship count in the loaded graph, its properties and grouped relationships. The panel has a "Copy to protocol" button that copies a text summary to the clipboard.
  - The current view can be exported as a PNG.
- **Biomarker chat agent.** A chat page with a domain system prompt and suggested starter questions.
- **Dashboard.** Shows record counts per collection, recent trials, counts by therapeutic area, and a table of data sources and their models. Two sources are live; four are marked as planned placeholders.
- **Demo seed data.** At startup, if the demo trial is not already stored, the backend inserts one Phase 3 trial (NCT04165317) and a 24-node, 28-edge graph covering bladder, lung, breast and colorectal cancer biomarkers.

## Architecture

```mermaid
flowchart LR
    user["Researcher (browser)"]

    subgraph frontend["Frontend: React 19 SPA"]
        pages["Pages<br/>Dashboard, Clinical Trials, Literature,<br/>Knowledge Graph, AI Agent"]
    end

    subgraph backend["Backend: FastAPI (backend/server.py)"]
        routes["REST routes under /api"]
        bert["Transformer pipelines<br/>backend/bert_processors.py"]
        llm["LLM client<br/>anthropic AsyncAnthropic"]
    end

    subgraph external["External services"]
        ctgov["ClinicalTrials.gov API v2"]
        pubmed["NCBI E-utilities (PubMed)"]
        hf["Hugging Face Hub<br/>model weights on first load"]
        claude["Anthropic Messages API<br/>Claude model"]
    end

    mongo[("MongoDB<br/>trials, articles, bert_results,<br/>knowledge_graph_nodes, knowledge_graph_edges")]

    user --> pages
    pages -->|"axios via REACT_APP_BACKEND_URL"| routes
    routes --> ctgov
    routes --> pubmed
    routes --> bert
    bert --> hf
    routes --> llm
    llm --> claude
    routes -->|"read / write"| mongo
```

| Component | Responsibility | Key files |
|---|---|---|
| React SPA | Page shell with state-based navigation; trial and literature search; graph rendering, filtering and export; chat UI | `frontend/src/App.js`, `frontend/src/pages/*.js`, `frontend/src/components/Sidebar.js` |
| FastAPI service | REST API, external API clients, PubMed XML parsing, trial field extraction, LLM prompts, knowledge-graph upserts, demo seed | `backend/server.py` |
| Transformer pipelines | Lazy-loaded PubMedBERT and Bio_ClinicalBERT; embeddings, attention-ranked entity tagging, zero-shot scoring, line-of-therapy rules | `backend/bert_processors.py` |
| MongoDB | Cache for trials and articles, BERT results, knowledge-graph nodes and edges | collections listed in the diagram |
| LLM | Trial analysis, JSON entity and relation extraction, chat | `llm_complete()` and `parse_llm_json()` in `backend/server.py` |

### Transformer pipeline

Both processors share the same structure. The trial processor adds biomarker-drug pair scoring and rule-based line-of-therapy detection on top.

```mermaid
flowchart TD
    input["Article title + abstract<br/>or trial fields + eligibility text"]
    tok["AutoTokenizer<br/>truncated to 512 tokens"]
    model["BERT encoder (eval mode, CPU)"]
    pool["Mean-pooled last hidden state"]
    proto["Reference phrase embeddings<br/>category and relationship prototypes cached at load,<br/>relevance query and biomarker-drug pair texts embedded per call"]
    sim["Cosine similarity"]
    attn["Last-layer attention on the first 1000 characters<br/>mean over heads, summed per token,<br/>mapped to characters via tokenizer offsets"]
    dict["Curated term dictionaries matched on the full text<br/>whole-word, case-insensitive, every occurrence"]
    ents["Typed entities ranked by attention"]
    out["Result JSON cached in bert_results"]

    input --> tok --> model
    model --> pool --> sim
    proto --> sim
    sim -->|"relevance, category or relationship-type scores"| out
    model --> attn --> ents
    dict --> ents
    ents --> out
```

## Request flow

Main workflow: find a trial, enrich it, and add it to the knowledge graph.

```mermaid
sequenceDiagram
    actor U as User
    participant FE as React UI
    participant API as FastAPI
    participant CT as ClinicalTrials.gov
    participant DB as MongoDB
    participant BERT as Bio_ClinicalBERT
    participant LLM as Claude API

    U->>FE: Search trials, for example PD-L1 bladder
    FE->>API: GET /api/trials/search?query=...
    API->>CT: GET /api/v2/studies with query.term
    CT-->>API: Studies JSON
    API-->>FE: Summarized results
    U->>FE: Open a trial
    FE->>API: GET /api/trials/{nct_id}
    API->>DB: Look up cached trial
    alt Not cached
        API->>CT: GET /api/v2/studies/{nct_id}
        API->>DB: Insert normalized trial
    end
    API-->>FE: Trial detail
    U->>FE: Run BioClinical BERT
    FE->>API: POST /api/trials/{nct_id}/process-bert
    API->>BERT: Embeddings, attention, entity tagging in a worker thread
    API->>DB: Cache result, backfill biomarker and line of therapy
    API-->>FE: Entities and biomarker-drug scores
    U->>FE: Build knowledge graph
    FE->>API: POST /api/trials/{nct_id}/build-kg
    API->>LLM: Trial JSON + extraction prompt
    LLM-->>API: Nodes and edges as JSON
    API->>DB: Find-or-create nodes, insert missing edges
    API-->>FE: Node and edge counts
    U->>FE: Open Knowledge Graph, filter by trial
    FE->>API: GET /api/knowledge-graph?trial_id=...
    API->>DB: Anchor node, neighbors, edges among them
    API-->>FE: Subgraph
```

The literature flow works the same way: `GET /api/pubmed/search`, then `POST /api/pubmed/{pmid}/process` (PubMedBERT) and `POST /api/pubmed/{pmid}/build-kg` (LLM).

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Create React App 5 with CRACO 7, Tailwind CSS 3, shadcn/ui (Radix UI primitives), lucide-react, axios |
| Graph visualization | react-force-graph-2d (canvas) |
| Backend | FastAPI, Uvicorn, Pydantic 2, httpx, requests |
| Database | MongoDB via Motor (async driver) |
| ML / NLP | PyTorch (CPU wheels), Hugging Face Transformers, NumPy; `microsoft/BiomedNLP-PubMedBERT-base-uncased-abstract-fulltext`, `emilyalsentzer/Bio_ClinicalBERT` |
| LLM | Claude through the official `anthropic` Python SDK; model set by `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`) |
| External data | ClinicalTrials.gov API v2, NCBI E-utilities |
| Testing | pytest with FastAPI `TestClient`, mongomock-motor; Anthropic client and external HTTP calls are stubbed |
| CI | GitHub Actions |

## Project structure

```text
Helix/
├── backend/
│   ├── server.py              FastAPI app: routes, MongoDB access, external API clients, LLM calls, demo seed
│   ├── bert_processors.py     PubMedBERT and Bio_ClinicalBERT pipelines, entity tagger, token alignment
│   ├── requirements.txt       Pinned runtime dependencies (packages the code imports, plus uvicorn)
│   ├── requirements-dev.txt   Test and lint tooling (pytest, mongomock-motor, flake8)
│   └── .env.example           Backend configuration template
├── frontend/
│   ├── src/
│   │   ├── App.js             App shell with state-based page switching
│   │   ├── components/        Sidebar plus shadcn/ui primitives in components/ui/
│   │   ├── pages/             Dashboard, ClinicalTrials, Literature, KnowledgeGraph, AIAgent
│   │   ├── hooks/, lib/       Toast hook and class-name utility
│   │   └── App.css, index.css Design tokens and component styles
│   ├── craco.config.js        CRA overrides: "@" import alias, React hooks lint rules
│   ├── package.json
│   ├── yarn.lock
│   └── .env.example           Frontend configuration template
├── tests/                     pytest suite: API routes, LLM helper, entity tagging and token alignment
├── pytest.ini                 Test paths; puts backend/ on the import path
├── docs/
│   ├── PRD.md                 Original requirements and iteration log
│   └── production-design-notes.md  Gaps between the prototype and a deployable service (not implemented)
└── .github/workflows/ci.yml   Backend lint and tests, frontend production build
```

## Getting started

### Prerequisites

- Python 3.12 (the version CI and the local test run used).
- Node.js and Yarn 1.x. `package.json` declares `yarn@1.22.22`. The frontend build was verified with Node.js 24, the same version CI uses.
- A reachable MongoDB instance (local or hosted).
- For the LLM features: an Anthropic API key in `ANTHROPIC_API_KEY`, or a profile created with `ant auth login`, which the SDK picks up when no key is set.
- Network access to ClinicalTrials.gov, NCBI E-utilities and the Hugging Face Hub. The two BERT-base checkpoints download the first time each model is used.

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate

# Install the CPU-only PyTorch wheel first. On Linux this keeps pip from pulling
# the CUDA build; the same command also works on macOS.
pip install torch==2.10.0 --index-url https://download.pytorch.org/whl/cpu

pip install -r requirements.txt   # add -r requirements-dev.txt to run the tests

cp .env.example .env   # then fill in MONGO_URL, DB_NAME and ANTHROPIC_API_KEY

# Run from backend/: server.py imports bert_processors as a top-level module and loads backend/.env
uvicorn server:app --reload --port 8001
```

These commands, followed by `flake8` and `pytest`, were run in a fresh virtual environment on macOS (arm64); CI runs them on Linux. Starting the server against a real MongoDB instance and the Anthropic API was not part of that check.

### Frontend

```bash
cd frontend
cp .env.example .env   # the template sets REACT_APP_BACKEND_URL=http://localhost:8001; it must be set

yarn install --frozen-lockfile
yarn start             # development server (CRA default port 3000)
yarn build             # production build into frontend/build
```

`yarn install --frozen-lockfile` and `CI=true yarn build` were run from a clean checkout. `yarn start` was not.

## Configuration

Backend variables are read from `backend/.env`. Frontend variables are read from `frontend/.env`; CRA builds `REACT_APP_*` values into the bundle.

| Name | Where | Required | Purpose |
|---|---|---|---|
| `MONGO_URL` | backend | Yes | MongoDB connection string. Startup fails if it is missing. |
| `DB_NAME` | backend | Yes | MongoDB database name |
| `ANTHROPIC_API_KEY` | backend | Yes, for LLM features (unless an `ant auth login` profile is present) | Read by the `anthropic` SDK for trial analysis, knowledge-graph extraction and chat |
| `ANTHROPIC_MODEL` | backend | No | Claude model ID (defaults to `claude-sonnet-5-5`) |
| `CORS_ORIGINS` | backend | No | Comma-separated allowed origins (defaults to `*`) |
| `REACT_APP_BACKEND_URL` | frontend | Yes | Backend base URL. The app appends `/api`. |

## API reference

All routes are served under `/api`. FastAPI's interactive docs are at `/docs` on a running server. There is no authentication: every route, including the LLM-backed ones, is open to anyone who can reach the server.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/dashboard/stats` | Collection counts, recent trials, therapeutic-area counts |
| GET | `/api/data-sources` | Data sources with status (`active` or `planned`) and assigned model |
| GET | `/api/trials/search?query=&page_size=` | Search ClinicalTrials.gov and return summary rows |
| GET | `/api/trials/stored/all` | Up to 100 cached trials, newest first |
| GET | `/api/trials/{nct_id}` | Trial detail: served from cache, or fetched, normalized and cached |
| POST | `/api/trials/{nct_id}/analyze` | LLM biomarker analysis, stored on the trial |
| POST | `/api/trials/{nct_id}/process-bert` | Bio_ClinicalBERT entities, pair scores, line of therapy (cached) |
| POST | `/api/trials/{nct_id}/build-kg` | LLM entity and relation extraction merged into the graph |
| GET | `/api/pubmed/search?query=&max_results=` | Search PubMed, parse and cache the articles |
| POST | `/api/pubmed/{pmid}/process` | PubMedBERT relevance, category scores and entities (cached) |
| POST | `/api/pubmed/{pmid}/build-kg` | LLM entity and relation extraction from an abstract, merged into the graph |
| GET | `/api/transformers/status` | Model IDs and whether each model is loaded |
| GET | `/api/knowledge-graph?trial_id=&pmid=` | Full graph, or the neighborhood of one trial or article node |
| POST | `/api/knowledge-graph/node` | Create a node manually |
| POST | `/api/knowledge-graph/edge` | Create an edge manually |
| POST | `/api/agent/chat` | Single-turn chat with the biomarker agent (`message`, optional `context`) |

## Testing

```bash
pip install -r backend/requirements-dev.txt   # after the PyTorch step above
python -m pytest                              # from the repository root
```

The suite runs offline. MongoDB is replaced by mongomock-motor, the Anthropic client and `llm_complete()` by stubs, and ClinicalTrials.gov and NCBI calls by fakes or `httpx.MockTransport`. The transformer tests build a tiny randomly initialised BERT and an in-memory WordPiece vocabulary, so no weights are downloaded.

- `tests/test_api.py`: routes through FastAPI's `TestClient`, covering the demo seed, data sources, trial search and detail caching, PubMed parsing and caching, LLM analysis, knowledge-graph merging and deduplication, BERT result backfill and caching, graph neighborhoods and chat.
- `tests/test_llm.py`: the request `llm_complete()` sends, text-block joining, refusal handling and fenced-JSON parsing.
- `tests/test_entity_extraction.py`: whole-word and case-insensitive matching (including non-ASCII look-alike letters), every-occurrence offsets, longest-match handling, offset-based token alignment, attention scoring, and both processors end to end on the tiny model.

CI (`.github/workflows/ci.yml`) runs on pushes to `main` and on pull requests:

- **Backend:** installs the CPU PyTorch wheel and `requirements-dev.txt` on Python 3.12, runs `flake8 --select=E9,F63,F7,F82` (syntax errors and undefined names) and `pytest`.
- **Frontend:** `yarn install --frozen-lockfile`, then `yarn build` with `CI=true`, so lint warnings fail the build.

## Design decisions

- **Pretrained domain encoders, used zero-shot.** Neither BERT model is fine-tuned. Categories and relationship types come from cosine similarity to embeddings of hand-written prototype phrases. Entity types come from curated dictionaries, with attention used only to rank matches. This keeps the pipeline deterministic, CPU-only and free of labelled data. The cost is that recall is limited to the dictionaries and the scores are not calibrated.
- **Two complementary extraction paths.** The local BERT path is cheap, repeatable and keeps text on the machine once the weights are downloaded. The LLM path handles open-vocabulary entities and typed relations. Of the two extraction paths, only the LLM path writes to the knowledge graph; the demo seed and the manual node and edge endpoints also write to it. BERT results are stored separately and only fill in empty trial fields.
- **MongoDB as both cache and graph store.** Registry and literature payloads are heterogeneous, so they are stored as schemaless documents and read from cache before calling external APIs. The graph lives in two collections (nodes and edges) and is deduplicated by label and type. Neighborhood queries are assembled in application code rather than in a graph database.
- **Keeping the event loop free.** Model inference and the synchronous `requests` calls to ClinicalTrials.gov run through `asyncio.to_thread`. PubMed calls use async `httpx`. Models are lazy singletons, so the API starts without loading weights.
- **Simple client navigation.** Pages switch through React state instead of a router, and graph filtering runs client-side on data already fetched.

## Known limitations

- **No authentication.** CORS defaults to `*`, and anyone who can reach the API can call the LLM-backed endpoints.
- **On-demand ingestion only.** Records are fetched only when a user searches. There is no scheduler or background scanning. Four of the six data sources on the dashboard and sidebar are static placeholders.
- **Dictionary-bound entity tagging.**
  - Recall is limited to the curated term lists, and there is no synonym normalization.
  - Whole-word matching removes substring hits, but short gene symbols that are also English words still match the word (for example "met" in "patients met the criteria").
  - Attention is computed only on the first 1000 characters of the text (the first 500 for trial eligibility criteria), while dictionary matching runs on the full text. Entities with no occurrence inside that window get a fixed default score of 0.5.
- **Uncalibrated scores.** Relevance, classification and relationship scores are raw cosine similarities between mean-pooled embeddings. Embeddings from un-fine-tuned BERT tend to have uniformly high cosine similarity, so the scores are best read as relative rankings. The 0.75 companion-diagnostic threshold is a heuristic.
- **Fragile LLM graph extraction.** JSON parsing is best effort, and malformed output returns HTTP 500. Nodes are matched by exact label, so synonyms (for example `PD-L1` and `PDL1`) become separate nodes.
- **Coarse therapeutic areas.** Fetched trials are classified only as Oncology or Other, so the Neuroscience, Rare Disease and Immunology counts stay at zero.
- **Stateless chat.** Each request is a single-turn LLM call with no conversation history. The UI does not send `context`, and `sources` is always empty.
- **Single LLM provider.** LLM features call the Anthropic API only; there is no provider abstraction or offline fallback.

### Roadmap

None of the following is implemented. The backlog in [docs/PRD.md](docs/PRD.md) lists automated periodic scanning, export and reporting, and diagnostics and competitive-intelligence sources. [docs/production-design-notes.md](docs/production-design-notes.md) lists the gaps between this prototype and a deployable service (authentication, scheduled ingestion, grounded LLM answers, provenance, calibration). Near-term engineering gaps visible in the code:

- Synonym normalization for entities and graph nodes.
- An annotated evaluation set to measure tagging precision and recall.
- Authentication.
