import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { Search, ExternalLink, ChevronRight, X, Loader2, FlaskConical, Sparkles } from "lucide-react";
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

const TrialDetail = ({ trial, onClose, onAnalyze, analyzing }) => (
  <div className="fixed inset-0 z-50 flex" data-testid="trial-detail-panel">
    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
    <div className="relative ml-auto w-full max-w-2xl bg-slate-950 border-l border-slate-800 overflow-hidden flex flex-col animate-fade-in-up" style={{ animationDuration: "0.25s" }}>
      <div className="px-6 py-4 border-b border-slate-800/50 flex items-center justify-between flex-shrink-0">
        <div>
          <span className="mono-label text-blue-400">{trial.nct_id}</span>
          <h2 className="heading-md text-lg text-slate-200 mt-1 line-clamp-2">{trial.title}</h2>
        </div>
        <button data-testid="close-trial-detail" onClick={onClose} className="p-2 hover:bg-slate-800 rounded-lg transition-colors">
          <X size={18} className="text-slate-400" />
        </button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-0">
          <div className="px-6 py-4 border-b border-slate-800/30 flex items-center gap-3 flex-wrap">
            <span className="type-badge type-trial">{trial.phase || "N/A"}</span>
            <span className="type-badge type-disease">{trial.indication_type || "N/A"}</span>
            <span className={`type-badge ${trial.status === "COMPLETED" ? "type-biomarker" : "type-drug"}`}>{trial.status}</span>
            <span className="text-xs text-slate-500">Sponsor: {trial.sponsor}</span>
            <a href={`https://clinicaltrials.gov/study/${trial.nct_id}`} target="_blank" rel="noopener noreferrer" className="ml-auto text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1" data-testid="trial-external-link">
              View on CT.gov <ExternalLink size={12} />
            </a>
          </div>

          <div className="px-6 py-3 border-b border-slate-800/30">
            <div className="mono-label mb-1">Brief Summary</div>
            <p className="text-sm text-slate-300 leading-relaxed">{trial.brief_summary || "No summary available"}</p>
          </div>

          <div className="px-6 py-3 border-b border-slate-800/30">
            <div className="flex items-center justify-between mb-3">
              <h3 className="heading-md text-base text-slate-200">Extracted Biomarker Fields</h3>
              <button
                data-testid="analyze-trial-btn"
                onClick={onAnalyze}
                disabled={analyzing}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
                style={{ background: analyzing ? "rgba(139,92,246,0.1)" : "rgba(139,92,246,0.15)", color: "#A78BFA", border: "1px solid rgba(139,92,246,0.25)" }}
              >
                {analyzing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                {analyzing ? "Analyzing..." : "AI Analyze"}
              </button>
            </div>
            {EXTRACTION_FIELDS.map(({ key, label }) => (
              <div key={key} className="trial-field" data-testid={`field-${key}`}>
                <div className="trial-field-label">{label}</div>
                <div className="trial-field-value">{trial[key] || <span className="text-slate-600 italic">Not extracted</span>}</div>
              </div>
            ))}
          </div>

          {trial.ai_analysis && (
            <div className="px-6 py-4 border-b border-slate-800/30">
              <div className="mono-label mb-2" style={{ color: "#A78BFA" }}>AI Analysis</div>
              <div className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap" style={{ background: "rgba(139,92,246,0.05)", border: "1px solid rgba(139,92,246,0.15)", borderRadius: 8, padding: 16 }}>
                {trial.ai_analysis}
              </div>
            </div>
          )}

          {trial.enrollment > 0 && (
            <div className="px-6 py-3 flex items-center gap-6 text-sm">
              <div><span className="mono-label">Enrollment</span><div className="text-slate-300 mt-1">{trial.enrollment}</div></div>
              <div><span className="mono-label">Start</span><div className="text-slate-300 mt-1">{trial.start_date || "N/A"}</div></div>
              <div><span className="mono-label">Completion</span><div className="text-slate-300 mt-1">{trial.completion_date || "N/A"}</div></div>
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
  const [demoTrial, setDemoTrial] = useState(null);

  useEffect(() => {
    const loadDemo = async () => {
      try {
        const res = await axios.get(`${API}/trials/NCT04165317`);
        setDemoTrial(res.data);
      } catch (e) {
        console.error("Demo trial load error:", e);
      }
    };
    loadDemo();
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

  return (
    <div className="p-6 md:p-8" data-testid="clinical-trials-page">
      <div className="mb-6">
        <h1 className="heading-lg text-3xl text-slate-100 mb-2">Clinical Trials Explorer</h1>
        <p className="text-sm text-slate-400">Search ClinicalTrials.gov and extract biomarker intelligence from trial data</p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-3 mb-6" data-testid="trials-search-form">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            data-testid="trials-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search trials: e.g. PD-L1 bladder cancer, EGFR NSCLC, BRCA breast..."
            className="w-full bg-slate-900/50 border border-slate-800 rounded-lg pl-11 pr-4 py-3 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all text-sm"
          />
        </div>
        <button
          data-testid="trials-search-btn"
          type="submit"
          disabled={loading}
          className="px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium transition-all text-sm flex items-center gap-2 disabled:opacity-50"
          style={{ boxShadow: "0 0 20px rgba(59,130,246,0.3)" }}
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
          Search
        </button>
      </form>

      {demoTrial && (
        <div className="glass-card glass-card-hover p-4 mb-6 cursor-pointer" onClick={() => setSelectedTrial(demoTrial)} data-testid="demo-trial-card">
          <div className="flex items-center gap-3 mb-2">
            <FlaskConical size={16} className="text-blue-400" />
            <span className="mono-label text-blue-400">Featured Demo Trial</span>
          </div>
          <h3 className="heading-md text-base text-slate-200 mb-1">{demoTrial.title}</h3>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="type-badge type-trial">{demoTrial.phase}</span>
            <span className="type-badge type-disease">{demoTrial.indication_type}</span>
            <span className="text-xs text-slate-500">{demoTrial.sponsor}</span>
            <span className="text-xs text-slate-500 ml-auto">{demoTrial.nct_id}</span>
            <ChevronRight size={14} className="text-slate-600" />
          </div>
        </div>
      )}

      {total > 0 && <p className="text-sm text-slate-400 mb-4">{total.toLocaleString()} results found</p>}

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
              className="glass-card glass-card-hover p-4 cursor-pointer animate-fade-in-up"
              style={{ animationDelay: `${i * 50}ms` }}
              onClick={() => openTrial(trial.nct_id)}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <span className="mono-label text-blue-400 text-xs">{trial.nct_id}</span>
                  <h3 className="text-sm text-slate-200 font-medium mt-1 line-clamp-2">{trial.title}</h3>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    {trial.phase && <span className="type-badge type-trial">{trial.phase}</span>}
                    <span className="text-xs text-slate-500">{trial.sponsor}</span>
                    {trial.conditions?.slice(0, 2).map(c => (
                      <span key={c} className="type-badge type-disease">{c}</span>
                    ))}
                  </div>
                </div>
                <ChevronRight size={16} className="text-slate-600 flex-shrink-0 mt-2" />
              </div>
            </div>
          ))}
        </div>
      )}

      {loadingDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <Loader2 size={32} className="animate-spin text-blue-400" />
        </div>
      )}

      {selectedTrial && (
        <TrialDetail trial={selectedTrial} onClose={() => setSelectedTrial(null)} onAnalyze={analyzeTrial} analyzing={analyzing} />
      )}
    </div>
  );
}
