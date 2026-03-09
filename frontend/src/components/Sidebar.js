import { LayoutDashboard, FlaskConical, BookOpen, Share2, Bot, Database, Cpu } from "lucide-react";

const navItems = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "trials", label: "Clinical Trials", icon: FlaskConical },
  { id: "literature", label: "Literature", icon: BookOpen },
  { id: "knowledge-graph", label: "Knowledge Graph", icon: Share2 },
  { id: "ai-agent", label: "AI Agent", icon: Bot },
];

const dataSourceItems = [
  { label: "PubMed", transformer: "PubMed BERT", status: "active" },
  { label: "ClinicalTrials.gov", transformer: "BioClinical BERT", status: "active" },
  { label: "Internal data APIs", transformer: "BioClinical BERT", status: "planned" },
  { label: "Diagnostic DB", transformer: "SAP BERT", status: "planned" },
  { label: "Conferences", transformer: "SEI BERT/BIO GPT", status: "planned" },
  { label: "News/Press", transformer: "DeBERTa-V3", status: "planned" },
];

export const Sidebar = ({ activePage, onNavigate }) => {
  return (
    <aside className="app-sidebar" data-testid="sidebar">
      <div className="sidebar-logo">
        <h1>HELIX</h1>
        <p>Biomarker Intelligence</p>
      </div>
      <nav className="sidebar-nav">
        <div className="sidebar-section-label">Navigation</div>
        {navItems.map((item) => (
          <button
            key={item.id}
            data-testid={`nav-${item.id}`}
            className={`sidebar-link ${activePage === item.id ? "active" : ""}`}
            onClick={() => onNavigate(item.id)}
          >
            <item.icon />
            <span>{item.label}</span>
          </button>
        ))}
        <div className="sidebar-section-label">Data Transformers</div>
        {dataSourceItems.map((item) => (
          <div key={item.label} className="sidebar-link" style={{ cursor: "default", fontSize: 12, padding: "8px 12px", flexWrap: "wrap", gap: 6 }}>
            <Database style={{ width: 14, height: 14, flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0 }}>{item.label}</span>
            <span className={`status-dot ${item.status === "active" ? "status-active" : "status-planned"}`} />
            <div style={{ width: "100%", paddingLeft: 26 }}>
              <span className={`transformer-badge ${item.status === "active" ? "transformer-active" : "transformer-mock"}`}>
                <Cpu style={{ width: 8, height: 8 }} />
                {item.transformer}
              </span>
            </div>
          </div>
        ))}
      </nav>
      <div style={{ padding: "16px 20px", borderTop: "1px solid #E2E8F0" }}>
        <p style={{ fontSize: 10, color: "#94A3B8", fontFamily: "'JetBrains Mono', monospace", margin: 0 }}>
          HELIX v1.0
        </p>
      </div>
    </aside>
  );
};

export default Sidebar;
