import { useState } from "react";
import axios from "axios";
import { Search, BookOpen, ExternalLink, Loader2, Users, Calendar, Cpu, ChevronDown, ChevronUp, Share2 } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const BERTArticleResult = ({ result }) => {
  if (!result) return null;
  return (
    <div className="mt-3 pt-3 border-t border-slate-100 animate-fade-in-up" data-testid="bert-article-result">
      <div className="flex items-center gap-2 mb-2">
        <Cpu size={12} className="text-blue-600" />
        <span className="mono-label" style={{ color: "#1D4ED8" }}>PubMed BERT Analysis</span>
        <span className="transformer-badge transformer-active" style={{ fontSize: 9 }}>{result.model}</span>
      </div>

      {/* Relevance & Classification */}
      <div className="flex items-center gap-3 mb-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <span className="mono-label" title="Cosine similarity between the article embedding and a biomarker query phrase (-1 to 1, uncalibrated; compare articles with each other, not against a fixed cut-off)">Relevance (cosine)</span>
          {/* One neutral colour: the score is uncalibrated, so no good/bad bands. */}
          <span style={{
            display: "inline-flex", padding: "1px 6px", borderRadius: 4, fontSize: 11,
            fontFamily: "'JetBrains Mono', monospace", fontWeight: 700,
            background: "#F1F5F9", color: "#334155",
          }}>
            {result.relevance_score.toFixed(3)}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="mono-label">Category</span>
          <span className="type-badge type-trial" style={{ fontSize: 10 }}>{result.primary_category}</span>
        </div>
      </div>

      {/* Entities */}
      {result.entity_summary && (
        <div className="space-y-2">
          {result.entity_summary.biomarkers?.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="mono-label" style={{ fontSize: 9, minWidth: 60 }}>Biomarkers</span>
              {result.entity_summary.biomarkers.map((b, i) => (
                <span key={i} style={{ display: "inline-flex", padding: "1px 6px", borderRadius: 9999, fontSize: 10, fontWeight: 600, background: "#ECFEFF", color: "#0891B2", border: "1px solid #A5F3FC" }}>{b}</span>
              ))}
            </div>
          )}
          {result.entity_summary.drugs?.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="mono-label" style={{ fontSize: 9, minWidth: 60 }}>Drugs</span>
              {result.entity_summary.drugs.map((d, i) => (
                <span key={i} style={{ display: "inline-flex", padding: "1px 6px", borderRadius: 9999, fontSize: 10, fontWeight: 600, background: "#EFF6FF", color: "#1D4ED8", border: "1px solid #BFDBFE" }}>{d}</span>
              ))}
            </div>
          )}
          {result.entity_summary.diseases?.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="mono-label" style={{ fontSize: 9, minWidth: 60 }}>Diseases</span>
              {result.entity_summary.diseases.map((d, i) => (
                <span key={i} style={{ display: "inline-flex", padding: "1px 6px", borderRadius: 9999, fontSize: 10, fontWeight: 600, background: "#FEF2F2", color: "#DC2626", border: "1px solid #FECACA" }}>{d}</span>
              ))}
            </div>
          )}
          {result.entity_summary.technologies?.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="mono-label" style={{ fontSize: 9, minWidth: 60 }}>Tech</span>
              {result.entity_summary.technologies.map((t, i) => (
                <span key={i} style={{ display: "inline-flex", padding: "1px 6px", borderRadius: 9999, fontSize: 10, fontWeight: 600, background: "#F5F3FF", color: "#7C3AED", border: "1px solid #DDD6FE" }}>{t}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Classification Scores */}
      {result.classification_scores && (
        <div className="mt-2 grid grid-cols-2 gap-1">
          {Object.entries(result.classification_scores).sort((a, b) => b[1] - a[1]).map(([key, score]) => (
            <div key={key} className="flex items-center gap-2">
              <span className="text-xs text-slate-400" style={{ fontSize: 9, minWidth: 100 }}>{key.replace(/_/g, " ")}</span>
              <div style={{ flex: 1, height: 3, background: "#F1F5F9", borderRadius: 2 }}>
                <div style={{ height: 3, background: "#1D4ED8", borderRadius: 2, width: `${Math.min(Math.max(score, 0), 1) * 100}%`, opacity: 0.6 }} />
              </div>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9, color: "#94A3B8" }} title="Cosine similarity to the category prototype phrase">{score.toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const ArticleCard = ({ article, index }) => {
  const [bertResult, setBertResult] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [buildingKG, setBuildingKG] = useState(false);
  const [kgDone, setKgDone] = useState(false);

  const processWithBert = async (e) => {
    e.stopPropagation();
    setProcessing(true);
    try {
      const res = await axios.post(`${API}/pubmed/${article.pmid}/process`);
      setBertResult(res.data);
      setExpanded(true);
    } catch (e) {
      console.error("BERT processing error:", e);
    } finally {
      setProcessing(false);
    }
  };

  const buildKG = async (e) => {
    e.stopPropagation();
    setBuildingKG(true);
    try {
      await axios.post(`${API}/pubmed/${article.pmid}/build-kg`);
      setKgDone(true);
    } catch (e) {
      console.error("KG build error:", e);
    } finally {
      setBuildingKG(false);
    }
  };

  return (
    <div className="clinical-card p-5 animate-fade-in-up" style={{ animationDelay: `${index * 40}ms` }} data-testid={`article-${article.pmid}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <span className="mono-label text-teal-600">PMID {article.pmid}</span>
            {article.pub_date && (
              <span className="flex items-center gap-1 text-xs text-slate-400">
                <Calendar size={10} /> {article.pub_date}
              </span>
            )}
          </div>
          <h3 className="text-sm text-slate-800 font-medium leading-snug mb-2">{article.title}</h3>
          {article.journal && <p className="text-xs text-slate-400 italic mb-2">{article.journal}</p>}
          {article.authors?.length > 0 && (
            <div className="flex items-center gap-1 mb-2">
              <Users size={12} className="text-slate-400" />
              <span className="text-xs text-slate-500">{article.authors.join(", ")}</span>
            </div>
          )}
          {article.abstract && (
            <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">{article.abstract}</p>
          )}

          {/* Action buttons */}
          <div className="flex items-center gap-2 mt-3">
            <button
              data-testid={`process-article-${article.pmid}`}
              onClick={processWithBert}
              disabled={processing}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all"
              style={{ background: "#EFF6FF", color: "#1D4ED8", border: "1px solid #BFDBFE" }}
            >
              {processing ? <Loader2 size={10} className="animate-spin" /> : <Cpu size={10} />}
              {processing ? "Processing..." : "PubMed BERT"}
            </button>
            <button
              data-testid={`build-kg-article-${article.pmid}`}
              onClick={buildKG}
              disabled={buildingKG || kgDone}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all"
              style={{ background: kgDone ? "#ECFDF5" : "#F0FDF4", color: "#059669", border: `1px solid ${kgDone ? "#6EE7B7" : "#A7F3D0"}` }}
            >
              {buildingKG ? <Loader2 size={10} className="animate-spin" /> : <Share2 size={10} />}
              {buildingKG ? "Building..." : kgDone ? "KG Built" : "Build KG"}
            </button>
            {bertResult && (
              <button
                onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
                className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600"
              >
                {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                {expanded ? "Hide" : "Show"} results
              </button>
            )}
          </div>

          {/* BERT Results */}
          {expanded && bertResult && <BERTArticleResult result={bertResult} />}
        </div>
        <div className="flex flex-col gap-2 flex-shrink-0">
          <a
            href={`https://pubmed.ncbi.nlm.nih.gov/${article.pmid}`}
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 hover:bg-slate-50 rounded-lg transition-colors"
            data-testid={`article-link-${article.pmid}`}
          >
            <ExternalLink size={14} className="text-slate-400" />
          </a>
          {article.doi && (
            <a href={`https://doi.org/${article.doi}`} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:text-blue-700 font-medium">DOI</a>
          )}
        </div>
      </div>
    </div>
  );
};

export default function Literature() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const handleSearch = async (e) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      const res = await axios.get(`${API}/pubmed/search`, { params: { query: query.trim(), max_results: 20 } });
      setResults(res.data.results);
      setTotal(res.data.total);
    } catch (e) {
      console.error("PubMed search error:", e);
    } finally {
      setLoading(false);
    }
  };

  const quickSearches = [
    "PD-L1 biomarker bladder cancer",
    "EGFR NSCLC companion diagnostic",
    "TMB immunotherapy response",
    "BRCA ovarian cancer biomarker",
    "MSI-H colorectal cancer",
    "HER2 breast cancer trastuzumab",
  ];

  return (
    <div className="p-6 md:p-8" data-testid="literature-page">
      <div className="mb-6">
        <h1 className="heading-lg text-3xl mb-2">Literature Scanner</h1>
        <p className="text-sm text-slate-500">Search PubMed via <span className="transformer-badge transformer-active" style={{ fontSize: 10 }}>PubMed BERT</span> for biomarker discoveries and translational research</p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-3 mb-4" data-testid="pubmed-search-form">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            data-testid="pubmed-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search PubMed: e.g. PD-L1 biomarker immunotherapy, EGFR mutation NSCLC..."
            className="w-full bg-white border border-slate-200 rounded-lg pl-11 pr-4 py-3 text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-400 transition-all text-sm shadow-sm"
          />
        </div>
        <button
          data-testid="pubmed-search-btn"
          type="submit"
          disabled={loading}
          className="px-6 py-3 rounded-lg text-white font-medium transition-all text-sm flex items-center gap-2 disabled:opacity-50 shadow-sm"
          style={{ background: "#0891B2" }}
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <BookOpen size={16} />}
          Search
        </button>
      </form>

      <div className="flex items-center gap-2 mb-6 flex-wrap">
        <span className="text-xs text-slate-400">Quick:</span>
        {quickSearches.map((qs) => (
          <button
            key={qs}
            data-testid={`quick-search-${qs.split(" ")[0]}`}
            onClick={() => { setQuery(qs); }}
            className="text-xs px-3 py-1 rounded-full border border-slate-200 text-slate-500 hover:text-teal-600 hover:border-teal-300 transition-colors bg-white"
          >
            {qs}
          </button>
        ))}
      </div>

      {total > 0 && <p className="text-sm text-slate-500 mb-4">{total.toLocaleString()} results found</p>}

      {loading && (
        <div className="space-y-3">
          {[1, 2, 3, 4].map(i => <div key={i} className="loading-shimmer" style={{ height: 120 }} />)}
        </div>
      )}

      {!loading && results.length > 0 && (
        <div className="space-y-3">
          {results.map((article, i) => <ArticleCard key={article.pmid} article={article} index={i} />)}
        </div>
      )}

      {!loading && results.length === 0 && !total && (
        <div className="clinical-card p-12 text-center">
          <BookOpen size={32} className="text-slate-300 mx-auto mb-4" />
          <h3 className="heading-md text-lg text-slate-500 mb-2">Search Biomedical Literature</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Search PubMed for the latest biomarker research. Click "PubMed BERT" on any article to extract entities and score relevance.
          </p>
        </div>
      )}
    </div>
  );
}
