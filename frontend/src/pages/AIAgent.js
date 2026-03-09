import { useState, useRef, useEffect } from "react";
import axios from "axios";
import { Send, Bot, User, Loader2, Sparkles, Trash2 } from "lucide-react";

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
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between flex-shrink-0 bg-white">
        <div className="flex items-center gap-3">
          <div style={{ background: "#F5F3FF", border: "1px solid #DDD6FE", borderRadius: 10, padding: 8 }}>
            <Bot size={20} style={{ color: "#7C3AED" }} />
          </div>
          <div>
            <h1 className="heading-lg text-xl">HELIX Intelligence Agent</h1>
            <p className="text-xs text-slate-500">Powered by Claude Sonnet 4.5 // Precision Medicine Analysis</p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            data-testid="clear-chat-btn"
            onClick={() => setMessages([])}
            className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <Trash2 size={16} className="text-slate-400" />
          </button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-4" style={{ background: "#F8FAFC" }}>
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center py-12">
            <div style={{ background: "#F5F3FF", border: "1px solid #DDD6FE", borderRadius: 16, padding: 16, marginBottom: 24 }}>
              <Sparkles size={32} style={{ color: "#7C3AED" }} />
            </div>
            <h2 className="heading-md text-xl text-slate-700 mb-2">HELIX Intelligence Agent</h2>
            <p className="text-sm text-slate-500 max-w-lg mb-8">
              Ask questions about biomarkers, drug-biomarker relationships, companion diagnostics, clinical trial endpoints, or competitive intelligence in precision medicine.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl w-full">
              {SUGGESTED_QUERIES.map((q, i) => (
                <button
                  key={i}
                  data-testid={`suggested-query-${i}`}
                  onClick={() => sendMessage(q)}
                  className="text-left text-xs text-slate-600 p-3 rounded-lg border border-slate-200 hover:border-violet-300 hover:text-violet-600 transition-colors bg-white shadow-sm"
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
              <div className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "#F5F3FF", border: "1px solid #DDD6FE" }}>
                <Bot size={14} style={{ color: "#7C3AED" }} />
              </div>
            )}
            <div className={`max-w-2xl ${msg.role === "user" ? "chat-message-user" : "chat-message-ai"}`}>
              <div className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</div>
            </div>
            {msg.role === "user" && (
              <div className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
                <User size={14} style={{ color: "#1D4ED8" }} />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex gap-3" data-testid="chat-loading">
            <div className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "#F5F3FF", border: "1px solid #DDD6FE" }}>
              <Bot size={14} style={{ color: "#7C3AED" }} />
            </div>
            <div className="chat-message-ai flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-violet-500" />
              <span className="text-sm text-slate-500">Analyzing biomarker intelligence...</span>
            </div>
          </div>
        )}
      </div>

      <div className="p-4 border-t border-slate-200 flex-shrink-0 bg-white">
        <form onSubmit={handleSubmit} className="flex gap-3" data-testid="chat-form">
          <input
            data-testid="chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about biomarkers, drug targets, diagnostics, trial endpoints..."
            className="flex-1 bg-white border border-slate-200 rounded-lg px-4 py-3 text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all text-sm shadow-sm"
            disabled={loading}
          />
          <button
            data-testid="chat-send-btn"
            type="submit"
            disabled={loading || !input.trim()}
            className="px-5 py-3 rounded-lg text-white font-medium transition-all text-sm flex items-center gap-2 disabled:opacity-40 shadow-sm"
            style={{ background: "#7C3AED" }}
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
      </div>
    </div>
  );
}
