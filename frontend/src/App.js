import { useState } from "react";
import "@/App.css";
import Sidebar from "@/components/Sidebar";
import Dashboard from "@/pages/Dashboard";
import ClinicalTrials from "@/pages/ClinicalTrials";
import Literature from "@/pages/Literature";
import KnowledgeGraph from "@/pages/KnowledgeGraph";
import AIAgent from "@/pages/AIAgent";

function App() {
  const [activePage, setActivePage] = useState("dashboard");

  const renderPage = () => {
    switch (activePage) {
      case "dashboard": return <Dashboard onNavigate={setActivePage} />;
      case "trials": return <ClinicalTrials />;
      case "literature": return <Literature />;
      case "knowledge-graph": return <KnowledgeGraph />;
      case "ai-agent": return <AIAgent />;
      default: return <Dashboard onNavigate={setActivePage} />;
    }
  };

  return (
    <div className="app-layout" data-testid="app-layout">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />
      <main className="app-main grid-bg">
        {renderPage()}
      </main>
    </div>
  );
}

export default App;
