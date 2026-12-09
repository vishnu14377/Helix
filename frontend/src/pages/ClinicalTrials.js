import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { Search, ExternalLink, ChevronRight, X, Loader2, FlaskConical, Sparkles, Cpu, Dna, Share2 } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const EXTRACTION_FIELDS = [
  { key: "experimental", label: "Experimental" },
  { key: "comparator", label: "Comparator" },
  { key: "indication", label: "Indication" },
  { key: "stage", label: "Stage" },
  { key: "indication_type", label: "Indication Type" },
  { key: "line_of_therapy", label: "Line of Therapy" },
  { key: "population", label: "Population" },
  { key: "prior_exposure", label: "Prior Exposure" },
  { key: "biomarker", label: "Biomarker" },
  { key: "primary_outcome", label: "Primary Outcome" },
  { key: "secondary_outcome", label: "Secondary Outcome" },
];

const EntityBadge = ({ entity }) => {
  const colors = {
    biomarker: { bg: "#ECFEFF", color: "#0891B2", border: "#A5F3FC" },
    drug: { bg: "#EFF6FF", color: "#1D4ED8", border: "#BFDBFE" },
    disease: { bg: "#FEF2F2", color: "#DC2626", border: "#FECACA" },
    clinical_endpoint: { bg: "#FFF7ED", color: "#D97706", border: "#FDE68A" },
    testing_technology: { bg: "#F5F3FF", color: "#7C3AED", border: "#DDD6FE" },
  };
  const c = colors[entity.type] || { bg: "#F1F5F9", color: "#64748B", border: "#E2E8F0" };
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 9999, fontSize: 11, fontWeight: 600, background: c.bg, color: c.color, border: `1px solid ${c.border}` }}>
      {entity.text}
      <span style={{ fontSize: 9, opacity: 0.7 }} title="Mean last-layer attention received by the term's tokens">{Number(entity.attention_score).toFixed(2)}</span>
    </span>
  );
};

const BERTResultPanel = ({ result }) => {
  if (!result) return null;
  return (
    <div className="px-6 py-4 border-b border-slate-100" data-testid="bert-result-panel">
      <div className="flex items-center gap-2 mb-3">
        <Cpu size={14} className="text-blue-600" />
        <span className="mono-label" style={{ color: "#1D4ED8" }}>BioClinical BERT Analysis</span>
        <span className="transformer-badge transformer-active" style={{ fontSize: 9 }}>{result.model}</span>
      </div>

      {/* Entity Summary */}
      <div className="space-y-3 mb-4">
        {result.entity_summary?.biomarkers?.length > 0 && (
          <div>
            <div className="mono-label mb-1" style={{ color: "#0891B2" }}>Biomarkers Detected</div>
            <div className="flex flex-wrap gap-1.5">
              {result.entity_summary.biomarkers.map((b, i) => (
                <span key={i} style={{ display: "inline-flex", padding: "2px 8px", borderRadius: 9999, fontSize: 11, fontWeight: 600, background: "#ECFEFF", color: "#0891B2", border: "1px solid #A5F3FC" }}>{b}</span>
              ))}
            </div>
          </div>
        )}
        {result.entity_summary?.drugs?.length > 0 && (
          <div>
            <div className="mono-label mb-1" style={{ color: "#1D4ED8" }}>Drugs Identified</div>
            <div className="flex flex-wrap gap-1.5">
              {result.entity_summary.drugs.map((d, i) => (
                <span key={i} style={{ display: "inline-flex", padding: "2px 8px", borderRadius: 9999, fontSize: 11, fontWeight: 600, background: "#EFF6FF", color: "#1D4ED8", border: "1px solid #BFDBFE" }}>{d}</span>
              ))}
            </div>
          </div>
        )}
        {result.entity_summary?.diseases?.length > 0 && (
          <div>
            <div className="mono-label mb-1" style={{ color: "#DC2626" }}>Diseases</div>
            <div className="flex flex-wrap gap-1.5">
              {result.entity_summary.diseases.map((d, i) => (
                <span key={i} style={{ display: "inline-flex", padding: "2px 8px", borderRadius: 9999, fontSize: 11, fontWeight: 600, background: "#FEF2F2", color: "#DC2626", border: "1px solid #FECACA" }}>{d}</span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Biomarker-Drug Relationships */}
      {result.biomarker_drug_relationships?.length > 0 && (
        <div className="mb-4">
          <div className="mono-label mb-2">Biomarker-Drug Relationships</div>
          <div className="space-y-1.5">
            {result.biomarker_drug_relationships.map((pair, i) => (
              <div key={i} className="flex items-center gap-2 text-xs" style={{ background: "#F8FAFC", borderRadius: 6, padding: "6px 10px" }}>
                <span style={{ color: "#0891B2", fontWeight: 600 }}>{pair.biomarker}</span>
                <span style={{ color: "#94A3B8" }}>-</span>
                <span style={{ color: "#1D4ED8", fontWeight: 600 }}>{pair.drug}</span>
                <span className="ml-auto" style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: "#64748B" }}>
                  cosine: {pair.relationship_score}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Line of Therapy */}
      {result.detected_line_of_therapy?.length > 0 && (
        <div className="mb-3">
          <div className="mono-label mb-1">Detected Line of Therapy</div>
          <div className="flex flex-wrap gap-1.5">
            {result.detected_line_of_therapy.map((lot, i) => (
              <span key={i} className="type-badge type-endpoint">{lot}</span>
            ))}
          </div>
        </div>
      )}

      {/* Classification */}
      {result.trial_classification && (
        <div className="flex items-center gap-3 text-xs text-slate-500">
          {result.trial_classification.is_biomarker_driven && (
            <span className="flex items-center gap-1"><Dna size={10} className="text-teal-500" /> Biomarker-driven</span>
          )}
          {result.trial_classification.has_companion_diagnostic && (
            <span className="flex items-center gap-1" title="Heuristic: cosine similarity to a companion-diagnostic prototype phrase above 0.75"><Cpu size={10} className="text-violet-500" /> Possible CDx (heuristic)</span>
          )}
        </div>
      )}
    </div>
  );
};

const TrialDetail = ({ trial, onClose, onAnalyze, analyzing, onBertProcess, bertProcessing, bertResult, onBuildKG, buildingKG, kgResult }) => (
  <div className="fixed inset-0 z-50 flex" data-testid="trial-detail-panel">
    <div className="absolute inset-0 bg-black/20 backdrop-blur-sm" onClick={onClose} />
    <div className="relative ml-auto w-full max-w-2xl bg-white border-l border-slate-200 overflow-hidden flex flex-col animate-fade-in-up shadow-2xl" style={{ animationDuration: "0.25s" }}>
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between flex-shrink-0" style={{ background: "#FAFBFC" }}>
        <div>
          <span className="mono-label text-blue-600">{trial.nct_id}</span>
          <h2 className="heading-md text-lg mt-1 line-clamp-2">{trial.title}</h2>
        </div>
        <button data-testid="close-trial-detail" onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg transition-colors">
          <X size={18} className="text-slate-400" />
        </button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-0">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-3 flex-wrap">
            <span className="type-badge type-trial">{trial.phase || "N/A"}</span>
            <span className="type-badge type-disease">{trial.indication_type || "N/A"}</span>
            <span className={`type-badge ${trial.status === "COMPLETED" ? "type-biomarker" : "type-drug"}`}>{trial.status}</span>
            <span className="text-xs text-slate-500">Sponsor: {trial.sponsor}</span>
            <a href={`https://clinicaltrials.gov/study/${trial.nct_id}`} target="_blank" rel="noopener noreferrer" className="ml-auto text-xs text-blue-600 hover:text-blue-700 flex items-center gap-1 font-medium" data-testid="trial-external-link">
              View on CT.gov <ExternalLink size={12} />
            </a>
          </div>

          <div className="px-6 py-3 border-b border-slate-100">
            <div className="mono-label mb-1">Brief Summary</div>
            <p className="text-sm text-slate-600 leading-relaxed">{trial.brief_summary || "No summary available"}</p>
          </div>

          {/* Processing Buttons */}
          <div className="px-6 py-3 border-b border-slate-100 flex items-center gap-2 flex-wrap">
            <button
              data-testid="process-bert-btn"
              onClick={onBertProcess}
              disabled={bertProcessing}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
              style={{ background: "#EFF6FF", color: "#1D4ED8", border: "1px solid #BFDBFE" }}
            >
              {bertProcessing ? <Loader2 size={12} className="animate-spin" /> : <Cpu size={12} />}
              {bertProcessing ? "Processing..." : "BioClinical BERT"}
            </button>
            <button
              data-testid="analyze-trial-btn"
              onClick={onAnalyze}
              disabled={analyzing}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
              style={{ background: "#F5F3FF", color: "#7C3AED", border: "1px solid #DDD6FE" }}
            >
              {analyzing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
              {analyzing ? "Analyzing..." : "AI Analyze (Claude)"}
            </button>
            <button
              data-testid="build-kg-btn"
              onClick={onBuildKG}
              disabled={buildingKG}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
              style={{ background: "#ECFDF5", color: "#059669", border: "1px solid #A7F3D0" }}
            >
              {buildingKG ? <Loader2 size={12} className="animate-spin" /> : <Share2 size={12} />}
              {buildingKG ? "Building KG..." : "Build Knowledge Graph"}
            </button>
          </div>

          {/* BERT Results */}
          {bertResult && <BERTResultPanel result={bertResult} />}

          {/* KG Build Result */}
          {kgResult && (
            <div className="px-6 py-4 border-b border-slate-100" data-testid="kg-result-panel">
              <div className="flex items-center gap-2 mb-2">
                <Share2 size={14} className="text-emerald-600" />
                <span className="mono-label" style={{ color: "#059669" }}>Knowledge Graph Built</span>
              </div>
              <div className="flex items-center gap-4 text-sm">
                <span className="text-slate-600"><span className="font-semibold text-emerald-700">{kgResult.nodes_created}</span> nodes</span>
                <span className="text-slate-600"><span className="font-semibold text-emerald-700">{kgResult.edges_created}</span> edges</span>
              </div>
              {kgResult.entities?.nodes && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {kgResult.entities.nodes.slice(0, 15).map((n, i) => {
                    const colors = { drug: "#1D4ED8", biomarker: "#0891B2", disease: "#DC2626", endpoint: "#059669", trial: "#7C3AED", mechanism: "#D97706", drug_class: "#6366F1" };
                    return (
                      <span key={i} style={{ display: "inline-flex", padding: "2px 8px", borderRadius: 9999, fontSize: 11, fontWeight: 600, color: colors[n.type] || "#64748B", background: `${colors[n.type] || "#64748B"}10`, border: `1px solid ${colors[n.type] || "#64748B"}30` }}>
                        {n.label}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Extracted Fields */}
          <div className="px-6 py-3 border-b border-slate-100">
            <h3 className="heading-md text-base mb-2">Extracted Biomarker Fields</h3>
            {EXTRACTION_FIELDS.map(({ key, label }) => (
              <div key={key} className="trial-field" data-testid={`field-${key}`}>
                <div className="trial-field-label">{label}</div>
                <div className="trial-field-value">{trial[key] || <span className="text-slate-300 italic">Not extracted</span>}</div>
              </div>
            ))}
          </div>

          {trial.ai_analysis && (
            <div className="px-6 py-4 border-b border-slate-100">
              <div className="mono-label mb-2" style={{ color: "#7C3AED" }}>Claude AI Analysis</div>
              <div className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap" style={{ background: "#F5F3FF", border: "1px solid #EDE9FE", borderRadius: 8, padding: 16 }}>
                {trial.ai_analysis}
              </div>
            </div>
          )}

          {trial.enrollment > 0 && (
            <div className="px-6 py-3 flex items-center gap-6 text-sm">
              <div><span className="mono-label">Enrollment</span><div className="text-slate-700 mt-1 font-medium">{trial.enrollment}</div></div>
              <div><span className="mono-label">Start</span><div className="text-slate-700 mt-1">{trial.start_date || "N/A"}</div></div>
              <div><span className="mono-label">Completion</span><div className="text-slate-700 mt-1">{trial.completion_date || "N/A"}</div></div>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  </div>
);

export default function ClinicalTrials() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedTrial, setSelectedTrial] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [bertProcessing, setBertProcessing] = useState(false);
  const [bertResult, setBertResult] = useState(null);
  const [buildingKG, setBuildingKG] = useState(false);
  const [kgResult, setKgResult] = useState(null);
  const [storedTrials, setStoredTrials] = useState([]);

  useEffect(() => {
    const loadStored = async () => {
      try {
        const res = await axios.get(`${API}/trials/stored/all`);
        setStoredTrials(res.data.trials || []);
      } catch (e) {
        console.error("Stored trials load error:", e);
      }
    };
    loadStored();
  }, []);

  const handleSearch = useCallback(async (e) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      const res = await axios.get(`${API}/trials/search`, { params: { query: query.trim(), page_size: 15 } });
      setResults(res.data.results);
      setTotal(res.data.total);
    } catch (e) {
      console.error("Search error:", e);
    } finally {
      setLoading(false);
    }
  }, [query]);

  const openTrial = async (nctId) => {
    setLoadingDetail(true);
    setBertResult(null);
    setKgResult(null);
    try {
      const res = await axios.get(`${API}/trials/${nctId}`);
      setSelectedTrial(res.data);
    } catch (e) {
      console.error("Trial detail error:", e);
    } finally {
      setLoadingDetail(false);
    }
  };

  const analyzeTrial = async () => {
    if (!selectedTrial) return;
    setAnalyzing(true);
    try {
      const res = await axios.post(`${API}/trials/${selectedTrial.nct_id}/analyze`);
      setSelectedTrial(prev => ({ ...prev, ai_analysis: res.data.analysis }));
    } catch (e) {
      console.error("Analysis error:", e);
    } finally {
      setAnalyzing(false);
    }
  };

  const processBert = async () => {
    if (!selectedTrial) return;
    setBertProcessing(true);
    try {
      const res = await axios.post(`${API}/trials/${selectedTrial.nct_id}/process-bert`);
      setBertResult(res.data);
    } catch (e) {
      console.error("BERT processing error:", e);
    } finally {
      setBertProcessing(false);
    }
  };

  const buildKG = async () => {
    if (!selectedTrial) return;
    setBuildingKG(true);
    try {
      const res = await axios.post(`${API}/trials/${selectedTrial.nct_id}/build-kg`);
      setKgResult(res.data);
    } catch (e) {
      console.error("KG build error:", e);
    } finally {
      setBuildingKG(false);
    }
  };

  return (
    <div className="p-6 md:p-8" data-testid="clinical-trials-page">
      <div className="mb-6">
        <h1 className="heading-lg text-3xl mb-2">Clinical Trials Explorer</h1>
        <p className="text-sm text-slate-500">Search ClinicalTrials.gov via <span className="transformer-badge transformer-active" style={{ fontSize: 10 }}>BioClinical BERT</span> and extract biomarker intelligence</p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-3 mb-6" data-testid="trials-search-form">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            data-testid="trials-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search trials: e.g. PD-L1 bladder cancer, EGFR NSCLC, BRCA breast..."
            className="w-full bg-white border border-slate-200 rounded-lg pl-11 pr-4 py-3 text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 transition-all text-sm shadow-sm"
          />
        </div>
        <button
          data-testid="trials-search-btn"
          type="submit"
          disabled={loading}
          className="px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium transition-all text-sm flex items-center gap-2 disabled:opacity-50 shadow-sm"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
          Search
        </button>
      </form>

      {storedTrials.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <FlaskConical size={16} className="text-blue-600" />
            <span className="heading-md text-base">Analyzed Trials ({storedTrials.length})</span>
          </div>
          <div className="space-y-2">
            {storedTrials.map((trial, i) => (
              <div
                key={trial.nct_id}
                data-testid={`stored-trial-${trial.nct_id}`}
                className="clinical-card p-4 cursor-pointer animate-fade-in-up"
                style={{ animationDelay: `${i * 50}ms` }}
                onClick={() => { openTrial(trial.nct_id); }}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <span className="mono-label text-blue-600 text-xs">{trial.nct_id}</span>
                    <h3 className="text-sm text-slate-700 font-medium mt-1 line-clamp-2">{trial.title}</h3>
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      {trial.phase && <span className="type-badge type-trial">{trial.phase}</span>}
                      <span className={`type-badge ${trial.status === "COMPLETED" ? "type-biomarker" : "type-drug"}`}>{trial.status}</span>
                      <span className="text-xs text-slate-500">{trial.sponsor}</span>
                      {trial.conditions?.slice(0, 2).map(c => (
                        <span key={c} className="type-badge type-disease">{c}</span>
                      ))}
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-slate-400 flex-shrink-0 mt-2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {total > 0 && <p className="text-sm text-slate-500 mb-4">{total.toLocaleString()} results found</p>}

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="loading-shimmer" style={{ height: 80 }} />)}
        </div>
      )}

      {!loading && results.length > 0 && (
        <div className="space-y-3">
          {results.map((trial, i) => (
            <div
              key={trial.nct_id}
              data-testid={`search-result-${trial.nct_id}`}
              className="clinical-card p-4 cursor-pointer animate-fade-in-up"
              style={{ animationDelay: `${i * 50}ms` }}
              onClick={() => openTrial(trial.nct_id)}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <span className="mono-label text-blue-600 text-xs">{trial.nct_id}</span>
                  <h3 className="text-sm text-slate-700 font-medium mt-1 line-clamp-2">{trial.title}</h3>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    {trial.phase && <span className="type-badge type-trial">{trial.phase}</span>}
                    <span className="text-xs text-slate-500">{trial.sponsor}</span>
                    {trial.conditions?.slice(0, 2).map(c => (
                      <span key={c} className="type-badge type-disease">{c}</span>
                    ))}
                  </div>
                </div>
                <ChevronRight size={16} className="text-slate-400 flex-shrink-0 mt-2" />
              </div>
            </div>
          ))}
        </div>
      )}

      {loadingDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/60 backdrop-blur-sm">
          <Loader2 size={32} className="animate-spin text-blue-600" />
        </div>
      )}

      {selectedTrial && (
        <TrialDetail
          trial={selectedTrial}
          onClose={() => { setSelectedTrial(null); setBertResult(null); setKgResult(null); }}
          onAnalyze={analyzeTrial}
          analyzing={analyzing}
          onBertProcess={processBert}
          bertProcessing={bertProcessing}
          bertResult={bertResult}
          onBuildKG={buildKG}
          buildingKG={buildingKG}
          kgResult={kgResult}
        />
      )}
    </div>
  );
}
