import { useState, useEffect } from "react";
import axios from "axios";
import { Activity, FlaskConical, BookOpen, Share2, TrendingUp, AlertCircle } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const MetricCard = ({ icon: Icon, label, value, color, delay }) => (
  <div className="metric-card animate-fade-in-up" style={{ animationDelay: `${delay}ms` }} data-testid={`metric-${label.toLowerCase().replace(/\s/g, '-')}`}>
    <div className="flex items-center gap-3 mb-3">
      <div style={{ background: `${color}15`, border: `1px solid ${color}30`, borderRadius: 8, padding: 8, display: "flex" }}>
        <Icon size={18} style={{ color }} />
      </div>
      <span className="mono-label">{label}</span>
    </div>
    <div className="metric-value" style={{ color }}>{value}</div>
  </div>
);

const DataSourceRow = ({ source, index }) => (
  <tr className="animate-fade-in-up" style={{ animationDelay: `${index * 60}ms` }}>
    <td>
      <div className="flex items-center gap-2">
        <span className={`status-dot ${source.status === "active" ? "status-active" : "status-planned"}`} />
        <span style={{ fontWeight: 500, color: "#E2E8F0" }}>{source.name}</span>
      </div>
    </td>
    <td><span className={`type-badge ${source.status === "active" ? "type-biomarker" : ""}`} style={source.status !== "active" ? { background: "rgba(71,85,105,0.15)", color: "#64748B", borderColor: "rgba(71,85,105,0.3)" } : {}}>{source.status}</span></td>
    <td style={{ color: "#94A3B8", fontSize: 12 }}>{source.description}</td>
    <td style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: "#64748B" }}>{source.records}</td>
  </tr>
);

export default function Dashboard({ onNavigate }) {
  const [stats, setStats] = useState(null);
  const [dataSources, setDataSources] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [statsRes, sourcesRes] = await Promise.all([
          axios.get(`${API}/dashboard/stats`),
          axios.get(`${API}/data-sources`)
        ]);
        setStats(statsRes.data);
        setDataSources(sourcesRes.data.sources);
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
        <h1 className="heading-lg text-3xl md:text-4xl text-slate-100 mb-2">Biomarker Intelligence</h1>
        <p className="text-sm text-slate-400" style={{ fontFamily: "'Manrope', sans-serif" }}>
          Real-time monitoring across {dataSources.length} data sources // Focus: Oncology, Neuroscience, Rare Disease, Immunology
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        <MetricCard icon={FlaskConical} label="Trials Analyzed" value={stats?.trials_analyzed || 0} color="#3B82F6" delay={0} />
        <MetricCard icon={BookOpen} label="Articles Scanned" value={stats?.articles_scanned || 0} color="#06B6D4" delay={80} />
        <MetricCard icon={Activity} label="Biomarkers Tracked" value={stats?.biomarkers_tracked || 0} color="#10B981" delay={160} />
        <MetricCard icon={Share2} label="Graph Nodes" value={stats?.graph_nodes || 0} color="#8B5CF6" delay={240} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <div className="lg:col-span-2 glass-card p-0 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800/50 flex items-center justify-between">
            <h2 className="heading-md text-lg text-slate-200">Data Sources</h2>
            <span className="mono-label">{dataSources.filter(s => s.status === "active").length} active</span>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Status</th>
                  <th>Description</th>
                  <th>Records</th>
                </tr>
              </thead>
              <tbody>
                {dataSources.map((source, i) => <DataSourceRow key={source.name} source={source} index={i} />)}
              </tbody>
            </table>
          </div>
        </div>

        <div className="glass-card p-0 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800/50 flex items-center justify-between">
            <h2 className="heading-md text-lg text-slate-200">Therapeutic Areas</h2>
            <TrendingUp size={16} className="text-slate-500" />
          </div>
          <div className="p-5 space-y-4">
            {[
              { name: "Oncology", count: stats?.therapeutic_areas?.oncology || 0, color: "#EF4444" },
              { name: "Neuroscience", count: stats?.therapeutic_areas?.neuroscience || 0, color: "#8B5CF6" },
              { name: "Rare Disease", count: stats?.therapeutic_areas?.rare_disease || 0, color: "#F59E0B" },
              { name: "Immunology", count: stats?.therapeutic_areas?.immunology || 0, color: "#06B6D4" },
            ].map((area) => (
              <div key={area.name}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm text-slate-300">{area.name}</span>
                  <span className="mono-label" style={{ color: area.color }}>{area.count}</span>
                </div>
                <div style={{ height: 4, background: "rgba(30,41,59,0.5)", borderRadius: 2 }}>
                  <div style={{ height: 4, background: area.color, borderRadius: 2, width: `${Math.max(area.count * 20, area.count > 0 ? 15 : 0)}%`, transition: "width 0.6s ease" }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {stats?.recent_trials?.length > 0 && (
        <div className="glass-card p-0 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800/50 flex items-center justify-between">
            <h2 className="heading-md text-lg text-slate-200">Recent Trials</h2>
            <button data-testid="view-all-trials-btn" className="text-xs text-blue-400 hover:text-blue-300 transition-colors" onClick={() => onNavigate("trials")}>View All</button>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr><th>NCT ID</th><th>Title</th><th>Phase</th><th>Sponsor</th><th>Type</th></tr>
              </thead>
              <tbody>
                {stats.recent_trials.map((trial, i) => (
                  <tr key={trial.nct_id} className="cursor-pointer" onClick={() => onNavigate("trials")} data-testid={`trial-row-${trial.nct_id}`}>
                    <td><span style={{ fontFamily: "'JetBrains Mono', monospace", color: "#3B82F6", fontSize: 12 }}>{trial.nct_id}</span></td>
                    <td style={{ maxWidth: 400 }}><span className="line-clamp-1">{trial.title}</span></td>
                    <td><span className="type-badge type-trial">{trial.phase}</span></td>
                    <td>{trial.sponsor}</td>
                    <td><span className="type-badge type-disease">{trial.indication_type}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(!stats?.recent_trials || stats.recent_trials.length === 0) && (
        <div className="glass-card p-8 text-center">
          <AlertCircle size={24} className="text-slate-500 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Demo data loaded. Navigate to Clinical Trials to search and analyze trials.</p>
        </div>
      )}
    </div>
  );
}
