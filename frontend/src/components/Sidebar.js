import { LayoutDashboard, FlaskConical, BookOpen, Share2, Bot, Database } from "lucide-react";

const navItems = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "trials", label: "Clinical Trials", icon: FlaskConical },
  { id: "literature", label: "Literature", icon: BookOpen },
  { id: "knowledge-graph", label: "Knowledge Graph", icon: Share2 },
  { id: "ai-agent", label: "AI Agent", icon: Bot },
];

const dataSourceItems = [
  { label: "ClinicalTrials.gov", status: "active" },
  { label: "PubMed", status: "active" },
  { label: "Diagnostics DB", status: "planned" },
  { label: "Competitive Intel", status: "planned" },
  { label: "News & Conf.", status: "planned" },
];

export const Sidebar = ({ activePage, onNavigate }) => {
  return (
    <aside className="app-sidebar" data-testid="sidebar">
      <div className="sidebar-logo">
        <h1>BiomarkerIQ</h1>
        <p>Intelligence Agent</p>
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
        <div className="sidebar-section-label">Data Sources</div>
        {dataSourceItems.map((item) => (
          <div key={item.label} className="sidebar-link" style={{ cursor: "default", fontSize: 13 }}>
            <Database style={{ width: 14, height: 14 }} />
            <span>{item.label}</span>
            <span className={`status-dot ${item.status === "active" ? "status-active" : "status-planned"}`} />
          </div>
        ))}
      </nav>
      <div style={{ padding: "16px 20px", borderTop: "1px solid rgba(51,65,85,0.3)" }}>
        <p style={{ fontSize: 10, color: "#475569", fontFamily: "'JetBrains Mono', monospace", margin: 0 }}>
          v1.0 // Precision Medicine
        </p>
      </div>
    </aside>
  );
};

export default Sidebar;
