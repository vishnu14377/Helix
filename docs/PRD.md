> **Status:** original product requirements and iteration log from the initial build (March 2026). Kept for history; the root [README](../README.md) describes the current implementation.

# Biomarker Intelligence Agent Framework - PRD

## Problem Statement
Build an AI agent that continuously hunts for biomarker intelligence across internal and external data sources to support precision medicine strategy and diagnostics partnerships. Focus areas: Oncology, Neuroscience, Rare Disease, Immunology.

## Architecture
- **Frontend**: React + Tailwind CSS + Shadcn UI (dark theme "Neural Biolab")
- **Backend**: FastAPI + MongoDB (Motor async driver)
- **AI**: Claude Sonnet 4.5 via emergentintegrations library
- **External APIs**: ClinicalTrials.gov v2, PubMed E-utilities

## User Personas
- Medical/translational teams
- Pipeline strategy teams
- Biomarker research groups
- Analytics teams in pharma/biotech

## Core Requirements
- Real-time clinical trial search and biomarker field extraction
- PubMed literature scanning
- Interactive knowledge graph visualization
- AI-powered biomarker analysis
- No authentication (internal tool)

## What's Been Implemented (March 9, 2026)
### Backend
- Dashboard stats aggregation endpoint
- ClinicalTrials.gov search & detail fetch (real API via requests library)
- Trial biomarker field extraction (Experimental, Comparator, Indication, Stage, etc.)
- AI trial analysis with Claude Sonnet 4.5
- PubMed search & article parsing (XML)
- Knowledge graph CRUD (nodes & edges)
- AI Agent chat endpoint
- Data sources status endpoint
- Auto-seeded demo data: NCT04165317 (Sasanlimab CREST trial) + 24 graph nodes, 28 edges

### Frontend
- Dashboard: Metrics cards, data sources table, therapeutic areas, recent trials
- Clinical Trials Explorer: Search, results list, detail panel with all extraction fields, AI analyze button
- Literature Scanner: PubMed search with quick searches
- Knowledge Graph: Interactive force-directed network (react-force-graph-2d)
- AI Agent: Chat interface with suggested queries
- Sidebar navigation with data source indicators

## Prioritized Backlog

### P0 (Critical - Next)
- None (MVP complete)

### P1 (High Priority)
- Automated periodic scanning/monitoring of data sources
- Knowledge graph auto-population from analyzed trials
- Biomarker landscape maps (visualization)
- Export/report generation

### P2 (Medium Priority)
- Diagnostics Database integration (real)
- Competitive Intelligence module (real)
- News & Conferences scanning (ASCO, AACR abstracts)
- Internal data API integration
- Trial comparison views
- Saved searches & alerts

### P3 (Nice to Have)
- Diagnostic partner lists
- CDx partnership tracking
- User preferences & saved views
- API access for programmatic queries

## Next Tasks
1. Implement automated scanning jobs for ClinicalTrials.gov and PubMed
2. Build diagnostics landscape module with real data
3. Add competitive intelligence scanning
4. Implement export/reporting functionality
5. Add biomarker landscape map visualization

## Iteration 2 Updates (March 9, 2026)
- Renamed BiomarkerIQ → HELIX
- Changed from dark theme to light clinical theme (white/light grey backgrounds, clinical blue accents)
- Added a transformer architecture table showing all 6 data source transformers:
  - PubMed → PubMed BERT (Active)
  - ClinicalTrials.gov → BioClinical BERT (Active)
  - Internal data APIs → BioClinical BERT (Mock)
  - Diagnostic DB → SAP BERT (Mock)
  - Conferences → SEI BERT/BIO GPT (Mock)
  - News/Press Releases → DeBERTa-V3/LongFormer (Mock)
- Test results: Backend 100% (22/22), Frontend 100%

## Iteration 3 Updates (March 9, 2026) - Real BERT Transformer Integration
- Installed PyTorch CPU + HuggingFace Transformers on backend
- **PubMed BERT** (microsoft/BiomedNLP-PubMedBERT-base-uncased-abstract-fulltext):
  - Processes PubMed articles for entity extraction (biomarkers, drugs, diseases, technologies)
  - Computes biomarker relevance scores (91.2% for PD-L1 bladder cancer article)
  - Classifies articles: Biomarker Discovery, Validation Study, Translational Research, CDx, Therapeutic Response
  - Uses attention weights + biomedical dictionary for NER
- **BioClinical BERT** (emilyalsentzer/Bio_ClinicalBERT):
  - Processes clinical trials for biomarker-drug relationship extraction with confidence scores
  - Extracts clinical entities from trial descriptions + eligibility criteria
  - Detects line of therapy (First-line, Maintenance, Neoadjuvant, etc.)
  - Identifies biomarker-driven trials and CDx requirements
- Both models lazy-loaded (first call ~5s, subsequent ~2s)
- Results cached in MongoDB bert_results collection
- Frontend: "PubMed BERT" and "BioClinical BERT" buttons on article/trial detail views
- Test results: Backend 100% (41/41), Frontend 100%
