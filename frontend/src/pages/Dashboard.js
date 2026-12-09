import { useState, useEffect } from "react";
import axios from "axios";
import { Activity, FlaskConical, BookOpen, Share2, TrendingUp, AlertCircle, Cpu } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const MetricCard = ({ icon: Icon, label, value, color, bgColor, delay }) => (
  <div className="metric-card animate-fade-in-up" style={{ animationDelay: `${delay}ms` }} data-testid={`metric-${label.toLowerCase().replace(/\s/g, '-')}`}>
    <div className="flex items-center gap-3 mb-3">
      <div style={{ background: bgColor, borderRadius: 8, padding: 8, display: "flex" }}>
        <Icon size={18} style={{ color }} />
      </div>
      <span className="mono-label">{label}</span>
    </div>
    <div className="metric-value" style={{ color }}>{value}</div>
  </div>
);

const TRANSFORMERS = [
  { source: "PubMed", transformer: "PubMed BERT", status: "active", description: "Biomedical literature - new biomarker discoveries, validation studies", outputs: "New biomarker discoveries, validation studies, translational research" },
  { source: "ClinicalTrials.gov", transformer: "BioClinical BERT", status: "active", description: "Clinical trials registry - biomarkers used in trials, patient selection", outputs: "Biomarkers used in trials, line of therapy, testing technologies" },
  { source: "Internal data APIs", transformer: "BioClinical BERT", status: "planned", description: "Internal trial data, translational research datasets", outputs: "Trial data, translational research datasets, internal biomarker programs" },
  { source: "Diagnostic DB", transformer: "SAP BERT", status: "planned", description: "Biomarker testing technologies & CDx partnerships", outputs: "Biomarker testing technologies, diagnostic companies, CDx partnerships" },
  { source: "Conferences", transformer: "SEI BERT/BIO GPT", status: "planned", description: "ASCO, AACR conference abstracts", outputs: "Publications, press releases, conference abstracts" },
  { source: "News/Press Releases", transformer: "DeBERTa-V3/LongFormer", status: "planned", description: "CDx partnerships, regulatory approvals", outputs: "CDx partnerships, biomarker announcements, regulatory approvals" },
];

export default function Dashboard({ onNavigate }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const statsRes = await axios.get(`${API}/dashboard/stats`);
        setStats(statsRes.data);
      } catch (e) {
        console.error("Dashboard fetch error:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="p-8">
        <div className="loading-shimmer" style={{ height: 40, width: 300, marginBottom: 32 }} />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map(i => <div key={i} className="loading-shimmer" style={{ height: 120 }} />)}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8" data-testid="dashboard-page">
      <div className="mb-8">
        <h1 className="heading-lg text-3xl md:text-4xl mb-2">HELIX Intelligence</h1>
        <p className="text-sm text-slate-500" style={{ fontFamily: "'Manrope', sans-serif" }}>
          HELIX transformer pipelines // On-demand search and extraction: {TRANSFORMERS.filter(t => t.status === "active").length} of {TRANSFORMERS.length} data sources connected, the rest planned
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        <MetricCard icon={FlaskConical} label="Trials Analyzed" value={stats?.trials_analyzed || 0} color="#1D4ED8" bgColor="#EFF6FF" delay={0} />
        <MetricCard icon={BookOpen} label="Articles Scanned" value={stats?.articles_scanned || 0} color="#0891B2" bgColor="#ECFEFF" delay={80} />
        <MetricCard icon={Activity} label="Biomarkers Tracked" value={stats?.biomarkers_tracked || 0} color="#059669" bgColor="#ECFDF5" delay={160} />
        <MetricCard icon={Share2} label="Graph Nodes" value={stats?.graph_nodes || 0} color="#7C3AED" bgColor="#F5F3FF" delay={240} />
      </div>

      {/* Transformer Architecture */}
      <div className="clinical-card p-0 overflow-hidden mb-8">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between" style={{ background: "#FAFBFC" }}>
          <div className="flex items-center gap-3">
            <Cpu size={18} className="text-blue-600" />
            <h2 className="heading-md text-lg">HELIX Transformer Architecture</h2>
          </div>
          <span className="mono-label">{TRANSFORMERS.filter(t => t.status === "active").length} active transformers</span>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Data Source</th>
                <th>Transformer Model</th>
                <th>Status</th>
                <th>Outputs</th>
              </tr>
            </thead>
            <tbody>
              {TRANSFORMERS.map((t, i) => (
                <tr key={t.source} className="animate-fade-in-up" style={{ animationDelay: `${i * 60}ms` }}>
                  <td>
                    <div className="flex items-center gap-2">
                      <span className={`status-dot ${t.status === "active" ? "status-active" : "status-planned"}`} />
                      <span style={{ fontWeight: 600, color: "#1E293B" }}>{t.source}</span>
                    </div>
                  </td>
                  <td>
                    <span className={`transformer-badge ${t.status === "active" ? "transformer-active" : "transformer-mock"}`} style={{ fontSize: 11, padding: "2px 8px" }}>
                      <Cpu style={{ width: 10, height: 10 }} />
                      {t.transformer}
                    </span>
                  </td>
                  <td>
                    <span className={`type-badge ${t.status === "active" ? "type-biomarker" : ""}`} style={t.status !== "active" ? { background: "#F1F5F9", color: "#94A3B8", borderColor: "#E2E8F0" } : {}}>
                      {t.status}
                    </span>
                  </td>
                  <td style={{ color: "#64748B", fontSize: 12, maxWidth: 300 }}>{t.outputs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Therapeutic Areas */}
        <div className="clinical-card p-0 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between" style={{ background: "#FAFBFC" }}>
            <h2 className="heading-md text-base">Therapeutic Areas</h2>
            <TrendingUp size={16} className="text-slate-400" />
          </div>
          <div className="p-5 space-y-4">
            {[
              { name: "Oncology", count: stats?.therapeutic_areas?.oncology || 0, color: "#DC2626", bg: "#FEF2F2" },
              { name: "Neuroscience", count: stats?.therapeutic_areas?.neuroscience || 0, color: "#7C3AED", bg: "#F5F3FF" },
              { name: "Rare Disease", count: stats?.therapeutic_areas?.rare_disease || 0, color: "#D97706", bg: "#FFFBEB" },
              { name: "Immunology", count: stats?.therapeutic_areas?.immunology || 0, color: "#0891B2", bg: "#ECFEFF" },
            ].map((area) => (
              <div key={area.name}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm text-slate-600 font-medium">{area.name}</span>
                  <span className="mono-label" style={{ color: area.color }}>{area.count}</span>
                </div>
                <div style={{ height: 6, background: "#F1F5F9", borderRadius: 3 }}>
                  <div style={{ height: 6, background: area.color, borderRadius: 3, width: `${Math.max(area.count * 20, area.count > 0 ? 15 : 0)}%`, transition: "width 0.6s ease" }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Trials */}
        <div className="lg:col-span-2 clinical-card p-0 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between" style={{ background: "#FAFBFC" }}>
            <h2 className="heading-md text-base">Recent Trials</h2>
            <button data-testid="view-all-trials-btn" className="text-xs text-blue-600 hover:text-blue-700 font-medium transition-colors" onClick={() => onNavigate("trials")}>View All</button>
          </div>
          {stats?.recent_trials?.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr><th>NCT ID</th><th>Title</th><th>Phase</th><th>Sponsor</th><th>Area</th></tr>
                </thead>
                <tbody>
                  {stats.recent_trials.map((trial) => (
                    <tr key={trial.nct_id} className="cursor-pointer" onClick={() => onNavigate("trials")} data-testid={`trial-row-${trial.nct_id}`}>
                      <td><span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#1D4ED8", fontSize: 12 }}>{trial.nct_id}</span></td>
                      <td style={{ maxWidth: 350 }}><span className="line-clamp-1 text-slate-700">{trial.title}</span></td>
                      <td><span className="type-badge type-trial">{trial.phase}</span></td>
                      <td className="text-slate-500">{trial.sponsor}</td>
                      <td><span className="type-badge type-disease">{trial.indication_type}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center">
              <AlertCircle size={24} className="text-slate-300 mx-auto mb-3" />
              <p className="text-slate-400 text-sm">Navigate to Clinical Trials to search and analyze trials.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
