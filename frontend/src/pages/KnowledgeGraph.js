import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import axios from "axios";
import ForceGraph2D from "react-force-graph-2d";
import { Loader2, ZoomIn, ZoomOut, Maximize2, Download, RotateCcw, Plus, Copy, GitBranch, X } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const NODE_COLORS = {
  biomarker: "#0891B2",
  drug: "#1D4ED8",
  trial: "#D97706",
  disease: "#7C3AED",
  endpoint: "#059669",
  drug_class: "#6366F1",
  mechanism: "#EA580C",
  article: "#94A3B8",
};

const NODE_LABELS = {
  biomarker: "Biomarkers",
  drug: "Drugs",
  trial: "Trials",
  disease: "Diseases",
  endpoint: "Endpoints",
  drug_class: "Drug Classes",
  mechanism: "Mechanisms",
  article: "Articles",
};

const NODE_SIZES = { trial: 10, disease: 9, drug: 8, biomarker: 7, drug_class: 7, article: 7, endpoint: 6, mechanism: 6 };

const RELATIONSHIP_COLORS = {
  mechanism: "#059669",
  therapeutic: "#1D4ED8",
  biomarker: "#0891B2",
  trial: "#D97706",
  classification: "#7C3AED",
  predictive: "#DC2626",
  literature: "#EC4899",
};

// ─── Left Sidebar ────────────────────────────────────────────────────────────

const LeftSidebar = ({ graphData, typeFilter, setTypeFilter, relFilter, setRelFilter, onSelectNode }) => {
  const typeCounts = useMemo(() => {
    const counts = {};
    graphData.nodes.forEach(n => {
      counts[n.type] = (counts[n.type] || 0) + 1;
    });
    return counts;
  }, [graphData.nodes]);

  const relTypes = useMemo(() => {
    const types = {};
    graphData.links.forEach(l => {
      const label = l.label || "related_to";
      types[label] = (types[label] || 0) + 1;
    });
    return Object.entries(types).sort((a, b) => b[1] - a[1]);
  }, [graphData.links]);

  const toggleType = (type) => {
    setTypeFilter(prev => {
      if (prev.includes(type)) return prev.filter(t => t !== type);
      return [...prev, type];
    });
  };

  const toggleRel = (rel) => {
    setRelFilter(prev => {
      if (prev.includes(rel)) return prev.filter(r => r !== rel);
      return [...prev, rel];
    });
  };

  return (
    <div className="w-[220px] border-r border-slate-200 bg-white flex-shrink-0 overflow-hidden flex flex-col" data-testid="kg-left-sidebar">
      <ScrollArea className="flex-1">
        <div className="p-4">
          {/* Filter by Type */}
          <div className="mb-6">
            <div className="mono-label mb-3 text-slate-400" style={{ fontSize: 10, letterSpacing: "0.1em" }}>FILTER BY TYPE</div>
            <div className="space-y-1.5">
              {Object.entries(typeCounts).sort((a, b) => b[1] - a[1]).map(([type, count]) => {
                const active = typeFilter.length === 0 || typeFilter.includes(type);
                return (
                  <button
                    key={type}
                    data-testid={`filter-type-${type}`}
                    onClick={() => toggleType(type)}
                    className="flex items-center w-full gap-2.5 py-1.5 px-2 rounded-md transition-all text-left"
                    style={{ opacity: active ? 1 : 0.35, background: active ? `${NODE_COLORS[type]}08` : "transparent" }}
                  >
                    <div style={{ width: 10, height: 10, borderRadius: "50%", background: NODE_COLORS[type] || "#94A3B8", flexShrink: 0 }} />
                    <span className="text-xs text-slate-700 font-medium flex-1 capitalize">{NODE_LABELS[type] || type}</span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: "#64748B", fontWeight: 600 }}>{count}</span>
                  </button>
                );
              })}
            </div>
            {typeFilter.length > 0 && (
              <button
                data-testid="clear-type-filter"
                onClick={() => setTypeFilter([])}
                className="text-xs text-blue-600 mt-2 hover:underline font-medium"
              >
                Clear filters
              </button>
            )}
          </div>

          {/* Relationship Types */}
          <div>
            <div className="mono-label mb-3 text-slate-400" style={{ fontSize: 10, letterSpacing: "0.1em" }}>RELATIONSHIP TYPES</div>
            <div className="space-y-1">
              {relTypes.map(([label, count]) => {
                const active = relFilter.length === 0 || relFilter.includes(label);
                return (
                  <button
                    key={label}
                    data-testid={`filter-rel-${label}`}
                    onClick={() => toggleRel(label)}
                    className="flex items-center w-full gap-2 py-1 px-2 rounded-md transition-all text-left"
                    style={{ opacity: active ? 1 : 0.35 }}
                  >
                    <span className="text-xs text-slate-600 flex-1 uppercase" style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 9.5, letterSpacing: "0.02em" }}>
                      {label.replace(/_/g, " ")}
                    </span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: "#94A3B8" }}>{count}</span>
                  </button>
                );
              })}
            </div>
            {relFilter.length > 0 && (
              <button
                data-testid="clear-rel-filter"
                onClick={() => setRelFilter([])}
                className="text-xs text-blue-600 mt-2 hover:underline font-medium"
              >
                Clear filters
              </button>
            )}
          </div>

          {/* Node List */}
          <div className="mt-6">
            <div className="mono-label mb-3 text-slate-400" style={{ fontSize: 10, letterSpacing: "0.1em" }}>ALL NODES ({graphData.nodes.length})</div>
            <div className="space-y-0.5">
              {graphData.nodes.slice(0, 40).map(node => (
                <button
                  key={node.id}
                  data-testid={`node-list-${node.label.replace(/\s+/g, "-")}`}
                  onClick={() => onSelectNode(node)}
                  className="flex items-center w-full gap-2 py-1.5 px-2 rounded-md hover:bg-slate-50 transition-all text-left"
                >
                  <div style={{ width: 7, height: 7, borderRadius: "50%", background: NODE_COLORS[node.type] || "#94A3B8", flexShrink: 0 }} />
                  <span className="text-xs text-slate-600 truncate">{node.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
};

// ─── Right Detail Panel ──────────────────────────────────────────────────────

const RightPanel = ({ node, graphData, onClose }) => {
  // Compute relationships for this node (must be before any conditional return)
  const relationships = useMemo(() => {
    if (!node) return {};
    const rels = {};
    graphData.links.forEach(link => {
      const srcId = typeof link.source === "object" ? link.source.id : link.source;
      const tgtId = typeof link.target === "object" ? link.target.id : link.target;
      if (srcId === node.id || tgtId === node.id) {
        const label = link.label || "related_to";
        if (!rels[label]) rels[label] = { count: 0, targets: [], type: link.type };
        rels[label].count++;
        const otherId = srcId === node.id ? tgtId : srcId;
        const otherNode = graphData.nodes.find(n => n.id === otherId);
        if (otherNode) {
          rels[label].targets.push(otherNode);
        }
      }
    });
    return rels;
  }, [node, graphData]);

  if (!node) return null;

  const totalRels = Object.values(relationships).reduce((sum, r) => sum + r.count, 0);
  const props = node.properties || {};
  const propEntries = Object.entries(props);

  const copyToClipboard = () => {
    const text = [
      `${node.label} (${node.type})`,
      "",
      "Properties:",
      ...propEntries.map(([k, v]) => `  ${k}: ${v}`),
      "",
      `Relationships (${totalRels}):`,
      ...Object.entries(relationships).map(([label, r]) =>
        `  ${label}: ${r.count} (${r.targets.map(t => t.label).join(", ")})`
      ),
    ].join("\n");
    navigator.clipboard.writeText(text);
  };

  return (
    <div className="w-[280px] border-l border-slate-200 bg-white flex-shrink-0 overflow-hidden flex flex-col shadow-xl" data-testid="kg-right-panel">
      <ScrollArea className="flex-1">
        <div className="p-4">
          {/* Header */}
          <div className="flex items-start justify-between mb-1">
            <h2 className="heading-md text-lg leading-tight">{node.label}</h2>
            <button onClick={onClose} className="p-1 hover:bg-slate-100 rounded-md transition-colors flex-shrink-0">
              <X size={14} className="text-slate-400" />
            </button>
          </div>
          <p className="text-xs text-slate-500 mb-3 capitalize">
            {node.type.replace("_", " ")}
            {props.mechanism ? ` · ${props.mechanism}` : ""}
            {props.full_name ? ` · ${props.full_name}` : ""}
          </p>

          {/* Degree: relationships of this node in the loaded graph (not a confidence measure) */}
          <div className="mb-4">
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold"
              style={{
                background: "#F1F5F9",
                color: "#334155",
                border: "1px solid #E2E8F0",
              }}
            >
              {totalRels} {totalRels === 1 ? "relationship" : "relationships"}
            </span>
          </div>

          {/* Properties */}
          {propEntries.length > 0 && (
            <div className="mb-5">
              <div className="mono-label mb-2 text-slate-400" style={{ fontSize: 10, letterSpacing: "0.1em" }}>PROPERTIES</div>
              <div className="space-y-0 rounded-lg overflow-hidden border border-slate-100">
                {propEntries.map(([key, value], i) => (
                  <div
                    key={key}
                    className="flex items-start justify-between px-3 py-2"
                    style={{ background: i % 2 === 0 ? "#FAFBFC" : "#FFF", borderBottom: i < propEntries.length - 1 ? "1px solid #F1F5F9" : "none" }}
                  >
                    <span className="text-xs text-slate-400 font-medium capitalize" style={{ minWidth: 80 }}>{key.replace(/_/g, " ")}</span>
                    <span className="text-xs text-slate-700 font-medium text-right">{String(value)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Relationships */}
          {totalRels > 0 && (
            <div className="mb-5">
              <div className="mono-label mb-2 text-slate-400" style={{ fontSize: 10, letterSpacing: "0.1em" }}>
                RELATIONSHIPS ({totalRels})
              </div>
              <div className="space-y-2">
                {Object.entries(relationships).sort((a, b) => b[1].count - a[1].count).map(([label, rel]) => (
                  <div key={label} className="flex items-center gap-2">
                    <div style={{ width: 8, height: 8, borderRadius: "50%", background: RELATIONSHIP_COLORS[rel.type] || "#94A3B8", flexShrink: 0 }} />
                    <span className="text-xs font-medium uppercase flex-1" style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: "#475569", letterSpacing: "0.02em" }}>
                      {label.replace(/_/g, " ")}
                    </span>
                    <span className="text-xs font-bold text-slate-700">{rel.count}</span>
                    <span className="text-xs text-slate-400">{rel.targets[0]?.type ? rel.targets[0].type.replace("_", " ") + "s" : ""}</span>
                  </div>
                ))}
              </div>

              {/* Connected entities preview */}
              <div className="mt-3 flex flex-wrap gap-1">
                {Object.values(relationships).flatMap(r => r.targets).slice(0, 8).map((t, i) => (
                  <span
                    key={i}
                    className="text-xs font-medium px-2 py-0.5 rounded-full"
                    style={{
                      background: `${NODE_COLORS[t.type] || "#94A3B8"}12`,
                      color: NODE_COLORS[t.type] || "#64748B",
                      border: `1px solid ${NODE_COLORS[t.type] || "#94A3B8"}30`,
                    }}
                  >
                    {t.label}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2 mt-4">
            <button
              data-testid="view-lineage-btn"
              className="w-full py-2.5 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
            >
              <GitBranch size={14} /> View lineage
            </button>
            <button
              data-testid="copy-to-protocol-btn"
              onClick={copyToClipboard}
              className="w-full py-2.5 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
            >
              <Copy size={14} /> Copy to protocol
            </button>
          </div>
        </div>
      </ScrollArea>
    </div>
  );
};

// ─── Main Component ──────────────────────────────────────────────────────────

export default function KnowledgeGraph() {
  const [rawData, setRawData] = useState({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState(null);
  const [dimensions, setDimensions] = useState({ width: 600, height: 500 });
  const [trialFilter, setTrialFilter] = useState(null);
  const [availableTrials, setAvailableTrials] = useState([]);
  const [typeFilter, setTypeFilter] = useState([]);
  const [relFilter, setRelFilter] = useState([]);
  const [activeTab, setActiveTab] = useState(null);
  const containerRef = useRef(null);
  const graphRef = useRef(null);

  const fetchGraph = useCallback(async (filterId = null) => {
    setLoading(true);
    try {
      const params = filterId ? { trial_id: filterId } : {};
      const res = await axios.get(`${API}/knowledge-graph`, { params });
      const nodes = res.data.nodes.map(n => ({
        id: n.id, label: n.label, type: n.type, properties: n.properties,
        color: NODE_COLORS[n.type] || "#94A3B8", size: NODE_SIZES[n.type] || 6,
      }));
      const links = res.data.edges.map(e => ({
        source: e.source, target: e.target, label: e.label, type: e.type,
      }));
      setRawData({ nodes, links });
      if (!filterId) {
        setAvailableTrials(nodes.filter(n => n.type === "trial"));
      }
    } catch (e) {
      console.error("Knowledge graph fetch error:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchGraph(); }, [fetchGraph]);

  // Apply filters
  const graphData = useMemo(() => {
    let nodes = rawData.nodes;
    let links = rawData.links;

    // Type filter
    if (typeFilter.length > 0) {
      const allowedIds = new Set(nodes.filter(n => typeFilter.includes(n.type)).map(n => n.id));
      nodes = nodes.filter(n => allowedIds.has(n.id));
      links = links.filter(l => {
        const sId = typeof l.source === "object" ? l.source.id : l.source;
        const tId = typeof l.target === "object" ? l.target.id : l.target;
        return allowedIds.has(sId) && allowedIds.has(tId);
      });
    }

    // Relationship filter
    if (relFilter.length > 0) {
      links = links.filter(l => relFilter.includes(l.label));
      const linkedIds = new Set();
      links.forEach(l => {
        linkedIds.add(typeof l.source === "object" ? l.source.id : l.source);
        linkedIds.add(typeof l.target === "object" ? l.target.id : l.target);
      });
      nodes = nodes.filter(n => linkedIds.has(n.id));
    }

    // Tab filter (focus on a single type)
    if (activeTab) {
      const focusNodes = nodes.filter(n => n.type === activeTab);
      const focusIds = new Set(focusNodes.map(n => n.id));
      const connectedLinks = links.filter(l => {
        const sId = typeof l.source === "object" ? l.source.id : l.source;
        const tId = typeof l.target === "object" ? l.target.id : l.target;
        return focusIds.has(sId) || focusIds.has(tId);
      });
      const connectedIds = new Set(focusIds);
      connectedLinks.forEach(l => {
        connectedIds.add(typeof l.source === "object" ? l.source.id : l.source);
        connectedIds.add(typeof l.target === "object" ? l.target.id : l.target);
      });
      nodes = nodes.filter(n => connectedIds.has(n.id));
      links = connectedLinks;
    }

    return { nodes, links };
  }, [rawData, typeFilter, relFilter, activeTab]);

  const handleFilterTrial = (label) => {
    if (trialFilter === label) { setTrialFilter(null); fetchGraph(null); }
    else { setTrialFilter(label); fetchGraph(label); }
    setSelectedNode(null);
  };

  useEffect(() => {
    const update = () => {
      if (containerRef.current) {
        setDimensions({ width: containerRef.current.offsetWidth, height: containerRef.current.offsetHeight });
      }
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [selectedNode]);

  const handleNodeClick = useCallback((node) => {
    setSelectedNode(node);
    if (graphRef.current) {
      graphRef.current.centerAt(node.x, node.y, 500);
      graphRef.current.zoom(3, 500);
    }
  }, []);

  const handleReset = () => {
    setSelectedNode(null);
    setTypeFilter([]);
    setRelFilter([]);
    setActiveTab(null);
    if (trialFilter) { setTrialFilter(null); fetchGraph(null); }
    graphRef.current?.zoomToFit(400, 50);
  };

  const handleExport = () => {
    const canvas = containerRef.current?.querySelector("canvas");
    if (canvas) {
      const link = document.createElement("a");
      link.download = `helix-kg-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    }
  };

  const nodeCanvasObject = useCallback((node, ctx, globalScale) => {
    const r = node.size || 6;
    const isSelected = selectedNode?.id === node.id;
    const fontSize = Math.max(10 / globalScale, 3);

    if (isSelected) {
      ctx.shadowColor = node.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(node.x, node.y, r + 3, 0, 2 * Math.PI);
      ctx.fillStyle = `${node.color}30`;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    ctx.shadowColor = node.color;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, 2 * Math.PI);
    ctx.fillStyle = node.color;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.arc(node.x, node.y, r * 0.5, 0, 2 * Math.PI);
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fill();

    if (globalScale > 0.6) {
      ctx.font = `600 ${fontSize}px 'Manrope', sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = isSelected ? node.color : "#334155";
      ctx.fillText(node.label, node.x, node.y + r + 3);
    }
  }, [selectedNode]);

  const linkCanvasObject = useCallback((link, ctx, globalScale) => {
    const start = link.source;
    const end = link.target;
    if (typeof start !== "object" || typeof end !== "object") return;

    const edgeColor = RELATIONSHIP_COLORS[link.type] || "#94A3B8";
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = `${edgeColor}40`;
    ctx.lineWidth = 0.8;
    ctx.stroke();

    if (globalScale > 1.2 && link.label) {
      const midX = (start.x + end.x) / 2;
      const midY = (start.y + end.y) / 2;
      const fontSize = Math.max(7 / globalScale, 2.5);
      ctx.font = `${fontSize}px 'JetBrains Mono', monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = `${edgeColor}90`;
      ctx.fillText(link.label.replace(/_/g, " "), midX, midY);
    }
  }, []);

  const tabs = ["biomarker", "drug", "trial", "disease", "endpoint"];

  return (
    <div className="h-screen flex flex-col" data-testid="knowledge-graph-page" style={{ height: "100vh" }}>
      {/* Top Bar */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between flex-shrink-0 bg-white gap-3">
        <div className="flex items-center gap-3 flex-shrink-0">
          <div>
            <h1 className="heading-lg text-xl leading-none">Knowledge Graph Explorer</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {graphData.nodes.length} nodes &middot; {graphData.links.length} edges
            </p>
          </div>
        </div>

        {/* Entity Type Tabs */}
        <div className="flex items-center gap-1.5">
          {tabs.map(t => (
            <button
              key={t}
              data-testid={`tab-${t}`}
              onClick={() => setActiveTab(activeTab === t ? null : t)}
              className="px-3 py-1.5 rounded-full text-xs font-semibold transition-all capitalize"
              style={{
                background: activeTab === t ? NODE_COLORS[t] : `${NODE_COLORS[t]}12`,
                color: activeTab === t ? "#FFF" : NODE_COLORS[t],
                border: `1.5px solid ${activeTab === t ? NODE_COLORS[t] : `${NODE_COLORS[t]}40`}`,
              }}
            >
              {NODE_LABELS[t] || t}
            </button>
          ))}
        </div>

        {/* Trial Filters */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {availableTrials.map(t => (
            <button
              key={t.label}
              data-testid={`filter-trial-${t.label}`}
              onClick={() => handleFilterTrial(t.label)}
              className="px-2.5 py-1 rounded-full text-xs font-semibold transition-all"
              style={{
                background: trialFilter === t.label ? "#D97706" : "#FFF7ED",
                color: trialFilter === t.label ? "#FFF" : "#D97706",
                border: `1px solid ${trialFilter === t.label ? "#D97706" : "#FDE68A"}`,
              }}
            >
              {t.label}
            </button>
          ))}
          {trialFilter && (
            <button data-testid="clear-trial-filter" onClick={() => handleFilterTrial(trialFilter)} className="text-xs text-slate-400 hover:text-slate-600 ml-1">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Main Content: 3-panel layout */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Left Sidebar */}
        <LeftSidebar graphData={rawData} typeFilter={typeFilter} setTypeFilter={setTypeFilter} relFilter={relFilter} setRelFilter={setRelFilter} onSelectNode={(node) => setSelectedNode(node)} />

        {/* Center Graph */}
        <div className="flex-1 flex flex-col relative" style={{ background: "#F8FAFC" }}>
          <div ref={containerRef} className="flex-1 relative">
            {loading ? (
              <div className="flex items-center justify-center h-full">
                <Loader2 size={32} className="animate-spin text-blue-600" />
              </div>
            ) : (
              <ForceGraph2D
                ref={graphRef}
                graphData={graphData}
                width={dimensions.width}
                height={dimensions.height}
                backgroundColor="#F8FAFC"
                nodeCanvasObject={nodeCanvasObject}
                linkCanvasObject={linkCanvasObject}
                onNodeClick={handleNodeClick}
                onBackgroundClick={() => setSelectedNode(null)}
                nodeRelSize={6}
                linkDirectionalArrowLength={3}
                linkDirectionalArrowRelPos={0.7}
                d3AlphaDecay={0.02}
                d3VelocityDecay={0.3}
                cooldownTicks={100}
                warmupTicks={50}
              />
            )}

            {/* Hint */}
            <div className="absolute bottom-16 left-1/2 -translate-x-1/2 text-xs text-slate-400 pointer-events-none">
              Click any node to see details &middot; Drag to explore &middot; Scroll to zoom
            </div>
          </div>

          {/* Bottom Controls */}
          <div className="px-4 py-2.5 border-t border-slate-200 bg-white flex items-center justify-center gap-2" data-testid="kg-bottom-controls">
            <button
              data-testid="kg-expand-btn"
              onClick={() => graphRef.current?.zoom(graphRef.current.zoom() * 1.4, 300)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <Plus size={14} /> Expand
            </button>
            <button
              data-testid="kg-reset-btn"
              onClick={handleReset}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <RotateCcw size={14} /> Reset view
            </button>
            <button
              data-testid="kg-export-btn"
              onClick={handleExport}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <Download size={14} /> Export PNG
            </button>
            <div className="ml-4 flex items-center gap-2">
              <ZoomIn size={14} className="text-slate-400 cursor-pointer hover:text-slate-600" onClick={() => graphRef.current?.zoom(graphRef.current.zoom() * 1.5, 300)} />
              <ZoomOut size={14} className="text-slate-400 cursor-pointer hover:text-slate-600" onClick={() => graphRef.current?.zoom(graphRef.current.zoom() / 1.5, 300)} />
              <Maximize2 size={14} className="text-slate-400 cursor-pointer hover:text-slate-600" onClick={() => graphRef.current?.zoomToFit(400, 50)} />
            </div>
          </div>
        </div>

        {/* Right Detail Panel - overlays on right side */}
        {selectedNode && (
          <div className="absolute right-0 top-0 bottom-0 z-10">
            <RightPanel
              node={selectedNode}
              graphData={graphData}
              onClose={() => setSelectedNode(null)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
