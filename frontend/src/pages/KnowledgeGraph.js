import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import ForceGraph2D from "react-force-graph-2d";
import { Loader2, ZoomIn, ZoomOut, Maximize2, Info } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const NODE_COLORS = {
  drug: "#3B82F6",
  biomarker: "#06B6D4",
  disease: "#EF4444",
  trial: "#8B5CF6",
  endpoint: "#10B981",
};

const NODE_SIZES = {
  drug: 8,
  biomarker: 7,
  disease: 9,
  trial: 10,
  endpoint: 6,
};

export default function KnowledgeGraph() {
  const [graphData, setGraphData] = useState({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const containerRef = useRef(null);
  const graphRef = useRef(null);

  useEffect(() => {
    const fetchGraph = async () => {
      try {
        const res = await axios.get(`${API}/knowledge-graph`);
        const nodes = res.data.nodes.map(n => ({
          id: n.id,
          label: n.label,
          type: n.type,
          properties: n.properties,
          color: NODE_COLORS[n.type] || "#64748B",
          size: NODE_SIZES[n.type] || 6,
        }));
        const links = res.data.edges.map(e => ({
          source: e.source,
          target: e.target,
          label: e.label,
          type: e.type,
        }));
        setGraphData({ nodes, links });
      } catch (e) {
        console.error("Knowledge graph fetch error:", e);
      } finally {
        setLoading(false);
      }
    };
    fetchGraph();
  }, []);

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

    // Glow
    ctx.shadowColor = node.color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = node.color;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Border
    ctx.strokeStyle = "rgba(255,255,255,0.15)";
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Label
    if (globalScale > 0.8) {
      ctx.font = `${fontSize}px 'Manrope', sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(248,250,252,0.85)";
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
    ctx.strokeStyle = "rgba(100,116,139,0.25)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Link label
    if (globalScale > 1.5 && link.label) {
      const midX = (start.x + end.x) / 2;
      const midY = (start.y + end.y) / 2;
      const fontSize = Math.max(8 / globalScale, 2.5);
      ctx.font = `${fontSize}px 'JetBrains Mono', monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(148,163,184,0.5)";
      ctx.fillText(link.label, midX, midY);
    }
  }, []);

  return (
    <div className="h-screen flex flex-col" data-testid="knowledge-graph-page" style={{ height: "calc(100vh)" }}>
      <div className="px-6 py-4 border-b border-slate-800/50 flex items-center justify-between flex-shrink-0" style={{ background: "rgba(5,5,5,0.8)", backdropFilter: "blur(8px)" }}>
        <div>
          <h1 className="heading-lg text-2xl text-slate-100">Knowledge Graph</h1>
          <p className="text-xs text-slate-500 mt-1">
            {graphData.nodes.length} nodes / {graphData.links.length} edges // Biomarker-Drug-Disease relationships
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button data-testid="graph-zoom-in" onClick={handleZoomIn} className="p-2 hover:bg-slate-800 rounded-lg transition-colors"><ZoomIn size={16} className="text-slate-400" /></button>
          <button data-testid="graph-zoom-out" onClick={handleZoomOut} className="p-2 hover:bg-slate-800 rounded-lg transition-colors"><ZoomOut size={16} className="text-slate-400" /></button>
          <button data-testid="graph-fit" onClick={handleFit} className="p-2 hover:bg-slate-800 rounded-lg transition-colors"><Maximize2 size={16} className="text-slate-400" /></button>
        </div>
      </div>

      {/* Legend */}
      <div className="px-6 py-2 flex items-center gap-4 border-b border-slate-800/30 flex-shrink-0" style={{ background: "rgba(5,5,5,0.6)" }}>
        {Object.entries(NODE_COLORS).map(([type, color]) => (
          <div key={type} className="flex items-center gap-1.5">
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: color, boxShadow: `0 0 6px ${color}50` }} />
            <span className="text-xs text-slate-500 capitalize">{type}</span>
          </div>
        ))}
      </div>

      <div ref={containerRef} className="flex-1 relative" style={{ background: "#050505" }}>
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 size={32} className="animate-spin text-blue-400" />
          </div>
        ) : (
          <ForceGraph2D
            ref={graphRef}
            graphData={graphData}
            width={dimensions.width}
            height={dimensions.height - 110}
            backgroundColor="#050505"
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
          <div className="absolute bottom-6 left-6 glass-card p-4 max-w-sm animate-fade-in-up" data-testid="node-detail-panel">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div style={{ width: 10, height: 10, borderRadius: "50%", background: selectedNode.color }} />
                <span className="heading-md text-base text-slate-200">{selectedNode.label}</span>
              </div>
              <button onClick={() => setSelectedNode(null)} className="text-slate-500 hover:text-slate-300 text-xs">Close</button>
            </div>
            <span className={`type-badge type-${selectedNode.type} mb-2`}>{selectedNode.type}</span>
            {selectedNode.properties && Object.entries(selectedNode.properties).length > 0 && (
              <div className="mt-3 space-y-1.5">
                {Object.entries(selectedNode.properties).map(([key, value]) => (
                  <div key={key} className="flex items-center gap-2">
                    <span className="mono-label" style={{ minWidth: 80 }}>{key}</span>
                    <span className="text-xs text-slate-300">{String(value)}</span>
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
