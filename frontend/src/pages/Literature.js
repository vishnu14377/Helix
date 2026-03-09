import { useState } from "react";
import axios from "axios";
import { Search, BookOpen, ExternalLink, Loader2, Users, Calendar } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const ArticleCard = ({ article, index }) => (
  <div className="glass-card glass-card-hover p-5 animate-fade-in-up" style={{ animationDelay: `${index * 40}ms` }} data-testid={`article-${article.pmid}`}>
    <div className="flex items-start justify-between gap-3">
      <div className="flex-1">
        <div className="flex items-center gap-2 mb-2">
          <span className="mono-label text-cyan-400">PMID {article.pmid}</span>
          {article.pub_date && (
            <span className="flex items-center gap-1 text-xs text-slate-500">
              <Calendar size={10} /> {article.pub_date}
            </span>
          )}
        </div>
        <h3 className="text-sm text-slate-200 font-medium leading-snug mb-2">{article.title}</h3>
        {article.journal && <p className="text-xs text-slate-500 italic mb-2">{article.journal}</p>}
        {article.authors?.length > 0 && (
          <div className="flex items-center gap-1 mb-3">
            <Users size={12} className="text-slate-600" />
            <span className="text-xs text-slate-500">{article.authors.join(", ")}</span>
          </div>
        )}
        {article.abstract && (
          <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">{article.abstract}</p>
        )}
      </div>
      <div className="flex flex-col gap-2 flex-shrink-0">
        <a
          href={`https://pubmed.ncbi.nlm.nih.gov/${article.pmid}`}
          target="_blank"
          rel="noopener noreferrer"
          className="p-2 hover:bg-slate-800 rounded-lg transition-colors"
          data-testid={`article-link-${article.pmid}`}
        >
          <ExternalLink size={14} className="text-slate-400" />
        </a>
        {article.doi && (
          <a
            href={`https://doi.org/${article.doi}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-blue-400 hover:text-blue-300"
          >
            DOI
          </a>
        )}
      </div>
    </div>
  </div>
);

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
        <h1 className="heading-lg text-3xl text-slate-100 mb-2">Literature Scanner</h1>
        <p className="text-sm text-slate-400">Search PubMed for biomarker discoveries, validation studies, and translational research</p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-3 mb-4" data-testid="pubmed-search-form">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            data-testid="pubmed-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search PubMed: e.g. PD-L1 biomarker immunotherapy, EGFR mutation NSCLC..."
            className="w-full bg-slate-900/50 border border-slate-800 rounded-lg pl-11 pr-4 py-3 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 transition-all text-sm"
          />
        </div>
        <button
          data-testid="pubmed-search-btn"
          type="submit"
          disabled={loading}
          className="px-6 py-3 rounded-lg text-white font-medium transition-all text-sm flex items-center gap-2 disabled:opacity-50"
          style={{ background: "#0891B2", boxShadow: "0 0 20px rgba(6,182,212,0.3)" }}
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <BookOpen size={16} />}
          Search
        </button>
      </form>

      <div className="flex items-center gap-2 mb-6 flex-wrap">
        <span className="text-xs text-slate-600">Quick:</span>
        {quickSearches.map((qs) => (
          <button
            key={qs}
            data-testid={`quick-search-${qs.split(" ")[0]}`}
            onClick={() => { setQuery(qs); }}
            className="text-xs px-3 py-1 rounded-full border border-slate-800 text-slate-400 hover:text-cyan-400 hover:border-cyan-500/30 transition-colors"
          >
            {qs}
          </button>
        ))}
      </div>

      {total > 0 && <p className="text-sm text-slate-400 mb-4">{total.toLocaleString()} results found</p>}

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
        <div className="glass-card p-12 text-center">
          <BookOpen size={32} className="text-slate-600 mx-auto mb-4" />
          <h3 className="heading-md text-lg text-slate-400 mb-2">Search Biomedical Literature</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Search PubMed for the latest biomarker research. Use the quick search buttons above or enter your own query.
          </p>
        </div>
      )}
    </div>
  );
}
