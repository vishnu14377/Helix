import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import ForceGraph2D from "react-force-graph-2d";
import { Loader2, ZoomIn, ZoomOut, Maximize2, Filter, X } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const NODE_COLORS = {
  drug: "#1D4ED8",
  biomarker: "#0891B2",
  disease: "#DC2626",
  trial: "#7C3AED",
  endpoint: "#059669",
  mechanism: "#D97706",
  drug_class: "#6366F1",
  article: "#EC4899",
};

const NODE_SIZES = {
  drug: 8,
  biomarker: 7,
  disease: 9,
  trial: 10,
  endpoint: 6,
  mechanism: 6,
  drug_class: 7,
  article: 8,
};

export default function KnowledgeGraph() {
  const [graphData, setGraphData] = useState({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [trialFilter, setTrialFilter] = useState(null);
  const [availableTrials, setAvailableTrials] = useState([]);
  const containerRef = useRef(null);
  const graphRef = useRef(null);

  const fetchGraph = useCallback(async (filterId = null) => {
    setLoading(true);
    try {
      const params = filterId ? { trial_id: filterId } : {};
      const res = await axios.get(`${API}/knowledge-graph`, { params });
      const nodes = res.data.nodes.map(n => ({
        id: n.id,
        label: n.label,
        type: n.type,
        properties: n.properties,
        color: NODE_COLORS[n.type] || "#94A3B8",
        size: NODE_SIZES[n.type] || 6,
      }));
      const links = res.data.edges.map(e => ({
        source: e.source,
        target: e.target,
        label: e.label,
        type: e.type,
      }));
      setGraphData({ nodes, links });
      // Extract trial nodes for filter
      if (!filterId) {
        const trials = nodes.filter(n => n.type === "trial");
        setAvailableTrials(trials);
      }
    } catch (e) {
      console.error("Knowledge graph fetch error:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGraph();
  }, [fetchGraph]);

  const handleFilterTrial = (trialLabel) => {
    if (trialFilter === trialLabel) {
      setTrialFilter(null);
      fetchGraph(null);
    } else {
      setTrialFilter(trialLabel);
      fetchGraph(trialLabel);
    }
    setSelectedNode(null);
  };

  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.offsetWidth,
          height: containerRef.current.offsetHeight,
        });
      }
    };
    updateDimensions();
    window.addEventListener("resize", updateDimensions);
    return () => window.removeEventListener("resize", updateDimensions);
  }, []);

  const handleNodeClick = useCallback((node) => {
    setSelectedNode(node);
    if (graphRef.current) {
      graphRef.current.centerAt(node.x, node.y, 500);
      graphRef.current.zoom(3, 500);
    }
  }, []);

  const handleZoomIn = () => graphRef.current?.zoom(graphRef.current.zoom() * 1.5, 300);
  const handleZoomOut = () => graphRef.current?.zoom(graphRef.current.zoom() / 1.5, 300);
  const handleFit = () => graphRef.current?.zoomToFit(400, 50);

  const nodeCanvasObject = useCallback((node, ctx, globalScale) => {
    const r = node.size || 6;
    const fontSize = Math.max(10 / globalScale, 3);

    // Outer glow
    ctx.shadowColor = node.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = node.color;
    ctx.fill();
    ctx.shadowBlur = 0;

    // White inner ring
    ctx.beginPath();
    ctx.arc(node.x, node.y, r * 0.6, 0, 2 * Math.PI);
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.fill();

    // Label
    if (globalScale > 0.8) {
      ctx.font = `600 ${fontSize}px 'Manrope', sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#1E293B";
      ctx.fillText(node.label, node.x, node.y + r + 3);
    }
  }, []);

  const linkCanvasObject = useCallback((link, ctx, globalScale) => {
    const start = link.source;
    const end = link.target;
    if (typeof start !== "object" || typeof end !== "object") return;

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = "rgba(148,163,184,0.3)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    if (globalScale > 1.5 && link.label) {
      const midX = (start.x + end.x) / 2;
      const midY = (start.y + end.y) / 2;
      const fontSize = Math.max(8 / globalScale, 2.5);
      ctx.font = `${fontSize}px 'JetBrains Mono', monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(100,116,139,0.6)";
      ctx.fillText(link.label, midX, midY);
    }
  }, []);

  return (
    <div className="h-screen flex flex-col" data-testid="knowledge-graph-page" style={{ height: "calc(100vh)" }}>
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between flex-shrink-0 bg-white">
        <div>
          <h1 className="heading-lg text-2xl">Knowledge Graph</h1>
          <p className="text-xs text-slate-500 mt-1">
            {graphData.nodes.length} nodes / {graphData.links.length} edges // {trialFilter ? `Filtered: ${trialFilter}` : "All Biomarker-Drug-Disease relationships"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button data-testid="graph-zoom-in" onClick={handleZoomIn} className="p-2 hover:bg-slate-100 rounded-lg transition-colors border border-slate-200"><ZoomIn size={16} className="text-slate-500" /></button>
          <button data-testid="graph-zoom-out" onClick={handleZoomOut} className="p-2 hover:bg-slate-100 rounded-lg transition-colors border border-slate-200"><ZoomOut size={16} className="text-slate-500" /></button>
          <button data-testid="graph-fit" onClick={handleFit} className="p-2 hover:bg-slate-100 rounded-lg transition-colors border border-slate-200"><Maximize2 size={16} className="text-slate-500" /></button>
        </div>
      </div>

      {/* Legend + Trial Filters */}
      <div className="px-6 py-2 flex items-center gap-5 border-b border-slate-200 flex-shrink-0 bg-white flex-wrap">
        <div className="flex items-center gap-4 flex-wrap">
          {Object.entries(NODE_COLORS).map(([type, color]) => (
            <div key={type} className="flex items-center gap-1.5">
              <div style={{ width: 10, height: 10, borderRadius: "50%", background: color }} />
              <span className="text-xs text-slate-600 capitalize font-medium">{type.replace("_", " ")}</span>
            </div>
          ))}
        </div>
        {availableTrials.length > 0 && (
          <div className="flex items-center gap-2 ml-auto">
            <Filter size={12} className="text-slate-400" />
            <span className="text-xs text-slate-400 font-medium">Filter:</span>
            {trialFilter && (
              <button
                data-testid="clear-trial-filter"
                onClick={() => handleFilterTrial(trialFilter)}
                className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 hover:bg-slate-200 transition-colors"
              >
                Show All <X size={10} />
              </button>
            )}
            {availableTrials.map(t => (
              <button
                key={t.label}
                data-testid={`filter-trial-${t.label}`}
                onClick={() => handleFilterTrial(t.label)}
                className="px-2.5 py-0.5 rounded-full text-xs font-semibold transition-all"
                style={{
                  background: trialFilter === t.label ? "#7C3AED" : "#F5F3FF",
                  color: trialFilter === t.label ? "#FFF" : "#7C3AED",
                  border: `1px solid ${trialFilter === t.label ? "#7C3AED" : "#DDD6FE"}`,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div ref={containerRef} className="flex-1 relative" style={{ background: "#F8FAFC" }}>
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 size={32} className="animate-spin text-blue-600" />
          </div>
        ) : (
          <ForceGraph2D
            ref={graphRef}
            graphData={graphData}
            width={dimensions.width}
            height={dimensions.height - 110}
            backgroundColor="#F8FAFC"
            nodeCanvasObject={nodeCanvasObject}
            linkCanvasObject={linkCanvasObject}
            onNodeClick={handleNodeClick}
            nodeRelSize={6}
            linkDirectionalArrowLength={3}
            linkDirectionalArrowRelPos={0.7}
            d3AlphaDecay={0.02}
            d3VelocityDecay={0.3}
            cooldownTicks={100}
            warmupTicks={50}
          />
        )}

        {selectedNode && (
          <div className="absolute bottom-6 left-6 clinical-card p-4 max-w-sm animate-fade-in-up shadow-lg" data-testid="node-detail-panel">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div style={{ width: 10, height: 10, borderRadius: "50%", background: selectedNode.color }} />
                <span className="heading-md text-base">{selectedNode.label}</span>
              </div>
              <button onClick={() => setSelectedNode(null)} className="text-slate-400 hover:text-slate-600 text-xs font-medium">Close</button>
            </div>
            <span className={`type-badge type-${selectedNode.type} mb-2`}>{selectedNode.type}</span>
            {selectedNode.properties && Object.entries(selectedNode.properties).length > 0 && (
              <div className="mt-3 space-y-1.5">
                {Object.entries(selectedNode.properties).map(([key, value]) => (
                  <div key={key} className="flex items-center gap-2">
                    <span className="mono-label" style={{ minWidth: 80 }}>{key}</span>
                    <span className="text-xs text-slate-600">{String(value)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
