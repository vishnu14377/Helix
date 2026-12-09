# HELIX: Biomarker Intelligence Workbench

A full-stack prototype for precision-medicine research. It pulls clinical trials from ClinicalTrials.gov and abstracts from PubMed, runs them through domain BERT encoders (PubMedBERT, Bio_ClinicalBERT) and an LLM to pull out biomarker, drug, disease and endpoint entities, and merges the results into an interactive knowledge graph.

[![CI](https://github.com/vishnu14377/Helix/actions/workflows/ci.yml/badge.svg)](https://github.com/vishnu14377/Helix/actions/workflows/ci.yml)
![Backend: FastAPI](https://img.shields.io/badge/backend-FastAPI-009688?logo=fastapi&logoColor=white)
![Frontend: React 19](https://img.shields.io/badge/frontend-React%2019-61DAFB?logo=react&logoColor=black)
![NLP: Hugging Face Transformers](https://img.shields.io/badge/NLP-Hugging%20Face%20Transformers-FFD21E?logo=huggingface&logoColor=black)
![Database: MongoDB](https://img.shields.io/badge/database-MongoDB-47A248?logo=mongodb&logoColor=white)

## Overview

Tracking which biomarkers show up in which trials and papers usually means reading registry records and abstracts by hand. HELIX automates the first pass. A user searches ClinicalTrials.gov or PubMed from the UI, and the backend caches the fetched records in MongoDB. Each record can then go through two extraction paths:

1. **Local transformer pipeline.** PubMedBERT (for articles) or Bio_ClinicalBERT (for trials) scores the text zero-shot against prototype phrases and tags entities from curated biomedical dictionaries, ranked by model attention.
2. **LLM pipeline.** Claude Sonnet 4.5 writes a narrative biomarker analysis and returns entities and typed relationships as JSON. The backend merges that JSON into a knowledge graph.

The frontend draws the graph as a force-directed network that you can filter. It also has a chat agent for free-form biomarker questions.

## Key features

- **Clinical trial search and normalization.** Searches the ClinicalTrials.gov v2 API, then pulls each trial's full record into one flat document: arms, comparator, phases, primary and secondary outcomes, eligibility, enrollment and sponsor. If any condition matches an oncology keyword, the trial is flagged as Oncology.
- **PubMed literature search.** Uses NCBI E-utilities (`esearch` + `efetch`) and parses the XML into title, structured abstract sections, up to five authors, journal, publication date and DOI. New articles are cached by PMID.
- **PubMedBERT article processing.**
  - Mean-pooled embeddings give a biomarker relevance score.
  - A zero-shot classifier sorts articles into five categories (biomarker discovery, validation study, translational research, companion diagnostic, therapeutic response) by cosine similarity to prototype-phrase embeddings.
  - Dictionary-based entity tagging covers biomarkers, drugs, diseases, clinical endpoints and testing technologies. Tags are ranked by last-layer attention, and the response also lists the top attention tokens.
- **Bio_ClinicalBERT trial processing.**
  - Tags entities in the trial text and the eligibility criteria.
  - Scores biomarker-drug pairs against a "predicts response" prototype, scores relationship types, and detects line of therapy with rules (first-line, maintenance, neoadjuvant, and so on).
  - Copies the detected biomarkers and line of therapy back to the trial record when those fields are empty. If no line-of-therapy rule matches, the value written is `Not determined`. The raw detections are also stored on the trial as `bert_line_of_therapy` and, when at least one biomarker is found, `bert_biomarkers`.
- **Model serving.** Each model loads once, on first use. Inference runs in a worker thread so it does not block the async API, and results are cached per PMID or NCT ID in `bert_results`.
- **LLM trial analysis.** Produces a narrative biomarker analysis of a trial (biomarkers, line of therapy, prior exposure, diagnostic feasibility) and stores it on the trial document.
- **LLM knowledge-graph construction.** Works from a trial or an article:
  - The prompt asks for a fixed JSON schema of node types (drug, biomarker, disease, endpoint, mechanism, drug class, trial or article) and relation labels.
  - The backend strips any code fences from the reply before parsing it.
  - Nodes are reused when label and type match (otherwise created). Edges are skipped when the same source, target and label already exist.
- **Knowledge graph explorer.**
  - The graph is drawn on a canvas with `react-force-graph-2d`.
  - You can filter by node type and relationship label, focus on one type at a time, and narrow the graph to one trial's neighborhood (computed by the backend).
  - Clicking a node opens a detail panel with its properties and grouped relationships. The panel has a "Copy to protocol" button that copies a text summary to the clipboard.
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
        llm["LLM client<br/>emergentintegrations LlmChat"]
    end

    subgraph external["External services"]
        ctgov["ClinicalTrials.gov API v2"]
        pubmed["NCBI E-utilities (PubMed)"]
        hf["Hugging Face Hub<br/>model weights on first load"]
        claude["Claude Sonnet 4.5"]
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
| LLM | Trial analysis, JSON entity and relation extraction, chat | `get_llm_chat()` in `backend/server.py` |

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
    attn["Last-layer attention on the first 1000 characters<br/>mean over heads, summed per token"]
    dict["Curated term dictionaries matched on the full text<br/>biomarker, drug, disease, endpoint, assay"]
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
    participant LLM as Claude Sonnet 4.5

    U->>FE: Search trials (e.g. PD-L1 bladder)
    FE->>API: GET /api/trials/search?query=...
    API->>CT: GET /api/v2/studies (query.term)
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
    API->>BERT: Embeddings, attention, entity tagging (worker thread)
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
| ML / NLP | PyTorch (CPU build), Hugging Face Transformers, NumPy; `microsoft/BiomedNLP-PubMedBERT-base-uncased-abstract-fulltext`, `emilyalsentzer/Bio_ClinicalBERT` |
| LLM | Claude Sonnet 4.5 (`claude-sonnet-4-5-20250929`) through the `emergentintegrations` `LlmChat` client |
| External data | ClinicalTrials.gov API v2, NCBI E-utilities |
| CI | GitHub Actions |

## Project structure

```text
Helix/
├── backend/
│   ├── server.py              FastAPI app: routes, MongoDB access, external API clients, LLM prompts, demo seed
│   ├── bert_processors.py     PubMedBERT and Bio_ClinicalBERT pipelines
│   ├── requirements.txt       Pinned Python environment (uses the CPU build of PyTorch)
│   └── .env.example           Backend configuration template
├── frontend/
│   ├── src/
│   │   ├── App.js             App shell with state-based page switching
│   │   ├── components/        Sidebar plus shadcn/ui primitives in components/ui/
│   │   ├── pages/             Dashboard, ClinicalTrials, Literature, KnowledgeGraph, AIAgent
│   │   ├── hooks/, lib/       Toast hook and class-name utility
│   │   └── App.css, index.css Design tokens and component styles
│   ├── plugins/health-check/  Optional dev-server health endpoints (ENABLE_HEALTH_CHECK=true)
│   ├── craco.config.js        CRA overrides: "@" import alias, React hooks lint rules, optional plugins
│   ├── package.json
│   └── .env.example           Frontend configuration template
├── backend_test.py            HTTP smoke-test script that runs against a live server
├── tests/                     Python test package (no tests yet)
├── docs/
│   ├── PRD.md                 Original requirements and iteration log
│   └── strategic-blueprint.md Proposed production architecture and roadmap (not implemented)
└── .github/workflows/ci.yml   Static backend checks and frontend production build
```

## Getting started

### Prerequisites

- Python 3.11 or newer. Several pinned packages, such as pandas 3.0, require it. CI uses 3.12.
- Node.js and Yarn 1.x. `package.json` declares `yarn@1.22.22`. The frontend build was verified with Node.js 24, the same version CI uses.
- A reachable MongoDB instance (local or hosted).
- An API key for the `emergentintegrations` LLM client.
- Network access to ClinicalTrials.gov, NCBI E-utilities and the Hugging Face Hub. The two BERT-base checkpoints download the first time each model is used.

### Backend

> Not verified end to end in this environment. Running it needs MongoDB, an LLM key and the `emergentintegrations` package.

```bash
cd backend
python -m venv .venv && source .venv/bin/activate

# The CPU-only PyTorch build (torch==2.10.0+cpu) is published on the PyTorch wheel index
pip install -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu

cp .env.example .env   # then fill in MONGO_URL, DB_NAME, EMERGENT_LLM_KEY

# Run from backend/: server.py imports bert_processors as a top-level module and loads backend/.env
uvicorn server:app --reload --port 8001
```

The `+cpu` PyTorch wheels are published for Linux and Windows. On macOS you may need to change the pin to `torch==2.10.0`.

`emergentintegrations==0.1.0` is not on the public PyPI index. It comes from the Emergent platform's package index, and `pip install -r requirements.txt` fails without access to it. To use another LLM provider, replace `get_llm_chat()` in `backend/server.py`.

### Frontend

```bash
cd frontend
cp .env.example .env   # the template sets REACT_APP_BACKEND_URL=http://localhost:8001; it must be set

# Optional: drop the dev-server-only visual-edits plugin, which is fetched from a
# non-registry URL. craco falls back with a warning. CI does the same.
# This edits frontend/package.json locally; do not commit it
# (restore with: git checkout frontend/package.json).
npm pkg delete "devDependencies.@emergentbase/visual-edits"

yarn install
yarn start             # development server (CRA default port 3000)
yarn build             # production build into frontend/build
```

`yarn install` and `CI=true yarn build` were verified locally (with the plugin removed). `yarn start` was not run here.

## Configuration

Backend variables are read from `backend/.env`. Frontend variables are read from `frontend/.env`; CRA builds `REACT_APP_*` values into the bundle.

| Name | Where | Required | Purpose |
|---|---|---|---|
| `MONGO_URL` | backend | Yes | MongoDB connection string. Startup fails if it is missing. |
| `DB_NAME` | backend | Yes | MongoDB database name |
| `EMERGENT_LLM_KEY` | backend | Yes, for LLM features | Key passed to `LlmChat` for trial analysis, knowledge-graph extraction and chat |
| `CORS_ORIGINS` | backend | No | Comma-separated allowed origins (defaults to `*`) |
| `LLM_API_KEY` | backend | No | Read at startup but not used by any code path |
| `REACT_APP_BACKEND_URL` | frontend | Yes | Backend base URL. The app appends `/api`. |
| `ENABLE_HEALTH_CHECK` | frontend | No | `true` adds `/health*` endpoints to the dev server |

## API reference

All routes are served under `/api`. FastAPI's interactive docs are at `/docs` on a running server.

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

- **CI** (`.github/workflows/ci.yml`) runs on pushes to `main` and on pull requests:
  - Backend static checks: `python -m compileall` on all Python sources, plus `flake8 --select=E9,F63,F7,F82` (syntax errors and undefined names). The full backend dependency set (PyTorch, Transformers, and a package that is not on public PyPI) is not installed in CI.
  - Frontend production build: `yarn install` followed by `yarn build` with `CI=true`, so lint warnings fail the build.
- **`backend_test.py`** is a standalone HTTP smoke test, not a pytest suite. It runs against a live server and exercises the dashboard, data sources, trial search and seeded trial, PubMed search, knowledge graph, chat, model status, and both BERT endpoints. It calls live external APIs and the LLM, so it needs a fully configured backend. Its default `base_url` points at the original hosted preview environment. To test a local server, run:

  ```bash
  python -c "import backend_test as t; raise SystemExit(t.BiomarkerAPITester(base_url='http://localhost:8001').run_all_tests())"
  ```

- There are no offline unit tests yet. `tests/` is an empty package.

## Design decisions

- **Pretrained domain encoders, used zero-shot.** Neither BERT model is fine-tuned. Categories and relationship types come from cosine similarity to embeddings of hand-written prototype phrases. Entity types come from curated dictionaries, with attention used only to rank matches. This keeps the pipeline deterministic, CPU-only and free of labelled data. The cost is that recall is limited to the dictionaries and the scores are not calibrated.
- **Two complementary extraction paths.** The local BERT path is cheap, repeatable and keeps text on the machine once the weights are downloaded. The LLM path handles open-vocabulary entities and typed relations. Of the two extraction paths, only the LLM path writes to the knowledge graph; the demo seed and the manual node and edge endpoints also write to it. BERT results are stored separately and only fill in empty trial fields.
- **MongoDB as both cache and graph store.** Registry and literature payloads are heterogeneous, so they are stored as schemaless documents and read from cache before calling external APIs. The graph lives in two collections (nodes and edges) and is deduplicated by label and type. Neighborhood queries are assembled in application code rather than in a graph database.
- **Keeping the event loop free.** Model inference and the synchronous `requests` calls to ClinicalTrials.gov run through `asyncio.to_thread`. PubMed calls use async `httpx`. Models are lazy singletons, so the API starts without loading weights.
- **Simple client navigation.** Pages switch through React state instead of a router, and graph filtering runs client-side on data already fetched.

## Known limitations

- **No authentication.** CORS defaults to `*`, and anyone who can reach the API can call the LLM-backed endpoints.
- **On-demand ingestion only.** Records are fetched only when a user searches. There is no scheduler or background scanning, despite the "real-time monitoring" wording in parts of the UI copy. Four of the six data sources on the dashboard and sidebar are static placeholders.
- **Approximate entity tagging.**
  - Matching is case-insensitive substring search without word boundaries, so short terms such as `RET` or `MET` can match inside longer words.
  - Only the first occurrence of each term is recorded.
  - The character-to-token alignment used for attention scores ignores whitespace, so attention values for terms later in the text are approximate.
  - Attention is computed only on the first 1000 characters of the text (the first 500 for trial eligibility criteria), while dictionary matching runs on the full text. Terms found beyond the aligned region get a fixed default score of 0.5.
- **Uncalibrated scores.** Relevance and classification scores are raw cosine similarities between mean-pooled embeddings, shown in the UI as percentages. Embeddings from un-fine-tuned BERT tend to have uniformly high cosine similarity, so the scores are best read as relative rankings.
- **Fragile LLM graph extraction.** JSON parsing is best effort, and malformed output returns HTTP 500. Nodes are matched by exact label, so synonyms (for example `PD-L1` and `PDL1`) become separate nodes.
- **Coarse therapeutic areas.** Fetched trials are classified only as Oncology or Other, so the Neuroscience, Rare Disease and Immunology counts stay at zero.
- **Stateless chat.** Each request starts a new LLM session. The UI does not send `context`, and `sources` is always empty.
- **Provider and dependency lock-in.**
  - LLM access depends on the `emergentintegrations` package.
  - `requirements.txt` is a full environment freeze that includes packages the code does not import.
  - `frontend/package.json` lists unused dependencies (for example `react-router-dom` and `recharts`), and no lockfile is committed.
- **Third-party analytics.** `frontend/public/index.html` loads a PostHog analytics snippet carried over from the project scaffold. Review or remove it before any deployment.

### Roadmap

None of the following is implemented. The backlog in [docs/PRD.md](docs/PRD.md) lists automated periodic scanning, export and reporting, and diagnostics and competitive-intelligence sources. [docs/strategic-blueprint.md](docs/strategic-blueprint.md) proposes a production architecture (authentication, scheduled pipelines, retrieval-augmented generation, a dedicated graph database). Near-term engineering gaps visible in the code:

- Offline unit tests for `parse_pubmed_xml`, `extract_trial_fields` and the entity tagger.
- Word-boundary entity matching and synonym normalization.
- Authentication.
- A committed frontend lockfile.
