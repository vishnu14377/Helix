import { useState, useRef, useEffect } from "react";
import axios from "axios";
import { Send, Bot, User, Loader2, Sparkles, Trash2 } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const SUGGESTED_QUERIES = [
  "What are the key biomarkers for non-muscle invasive bladder cancer?",
  "Explain the role of PD-L1 as a predictive biomarker in immunotherapy",
  "Compare companion diagnostic approaches for EGFR mutations vs PD-L1 in NSCLC",
  "What biomarkers predict response to checkpoint inhibitors?",
  "Summarize the diagnostic landscape for BRCA1/2 testing in breast cancer",
  "What is the significance of TMB as a biomarker across tumor types?",
];

export default function AIAgent() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const sendMessage = async (text) => {
    const userMsg = text || input.trim();
    if (!userMsg || loading) return;

    setMessages(prev => [...prev, { role: "user", content: userMsg }]);
    setInput("");
    setLoading(true);

    try {
      const res = await axios.post(`${API}/agent/chat`, { message: userMsg });
      setMessages(prev => [...prev, { role: "assistant", content: res.data.response }]);
    } catch (e) {
      console.error("Chat error:", e);
      setMessages(prev => [...prev, { role: "assistant", content: "I encountered an error processing your request. Please try again." }]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage();
  };

  return (
    <div className="h-screen flex flex-col" data-testid="ai-agent-page" style={{ height: "calc(100vh)" }}>
      <div className="px-6 py-4 border-b border-slate-800/50 flex items-center justify-between flex-shrink-0" style={{ background: "rgba(5,5,5,0.8)", backdropFilter: "blur(8px)" }}>
        <div className="flex items-center gap-3">
          <div style={{ background: "rgba(139,92,246,0.15)", border: "1px solid rgba(139,92,246,0.25)", borderRadius: 10, padding: 8 }}>
            <Bot size={20} style={{ color: "#A78BFA" }} />
          </div>
          <div>
            <h1 className="heading-lg text-xl text-slate-100">Biomarker Intelligence Agent</h1>
            <p className="text-xs text-slate-500">Powered by Claude Sonnet 4.5 // Precision Medicine Analysis</p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            data-testid="clear-chat-btn"
            onClick={() => setMessages([])}
            className="p-2 hover:bg-slate-800 rounded-lg transition-colors"
          >
            <Trash2 size={16} className="text-slate-500" />
          </button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-4" style={{ background: "#050505" }}>
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center py-12">
            <div style={{ background: "rgba(139,92,246,0.1)", border: "1px solid rgba(139,92,246,0.2)", borderRadius: 16, padding: 16, marginBottom: 24 }}>
              <Sparkles size={32} style={{ color: "#A78BFA" }} />
            </div>
            <h2 className="heading-md text-xl text-slate-300 mb-2">Biomarker Intelligence Agent</h2>
            <p className="text-sm text-slate-500 max-w-lg mb-8">
              Ask questions about biomarkers, drug-biomarker relationships, companion diagnostics, clinical trial endpoints, or competitive intelligence in precision medicine.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl w-full">
              {SUGGESTED_QUERIES.map((q, i) => (
                <button
                  key={i}
                  data-testid={`suggested-query-${i}`}
                  onClick={() => sendMessage(q)}
                  className="text-left text-xs text-slate-400 p-3 rounded-lg border border-slate-800/50 hover:border-violet-500/30 hover:text-violet-300 transition-colors"
                  style={{ background: "rgba(15,23,42,0.3)" }}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex gap-3 animate-fade-in-up ${msg.role === "user" ? "justify-end" : "justify-start"}`} data-testid={`chat-message-${i}`}>
            {msg.role === "assistant" && (
              <div className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "rgba(139,92,246,0.15)", border: "1px solid rgba(139,92,246,0.25)" }}>
                <Bot size={14} style={{ color: "#A78BFA" }} />
              </div>
            )}
            <div className={`max-w-2xl ${msg.role === "user" ? "chat-message-user" : "chat-message-ai"}`}>
              <div className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</div>
            </div>
            {msg.role === "user" && (
              <div className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "rgba(59,130,246,0.15)", border: "1px solid rgba(59,130,246,0.25)" }}>
                <User size={14} style={{ color: "#60A5FA" }} />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex gap-3" data-testid="chat-loading">
            <div className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "rgba(139,92,246,0.15)", border: "1px solid rgba(139,92,246,0.25)" }}>
              <Bot size={14} style={{ color: "#A78BFA" }} />
            </div>
            <div className="chat-message-ai flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-violet-400" />
              <span className="text-sm text-slate-400">Analyzing biomarker intelligence...</span>
            </div>
          </div>
        )}
      </div>

      <div className="p-4 border-t border-slate-800/50 flex-shrink-0" style={{ background: "rgba(5,5,5,0.9)", backdropFilter: "blur(8px)" }}>
        <form onSubmit={handleSubmit} className="flex gap-3" data-testid="chat-form">
          <input
            data-testid="chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about biomarkers, drug targets, diagnostics, trial endpoints..."
            className="flex-1 bg-slate-900/50 border border-slate-800 rounded-lg px-4 py-3 text-slate-200 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500 transition-all text-sm"
            disabled={loading}
          />
          <button
            data-testid="chat-send-btn"
            type="submit"
            disabled={loading || !input.trim()}
            className="px-5 py-3 rounded-lg text-white font-medium transition-all text-sm flex items-center gap-2 disabled:opacity-40"
            style={{ background: "rgba(139,92,246,0.8)", boxShadow: "0 0 20px rgba(139,92,246,0.3)" }}
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
      </div>
    </div>
  );
}
