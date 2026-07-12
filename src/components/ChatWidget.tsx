"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircle, X, Send, Sparkles, ArrowRight, RotateCcw } from "lucide-react";
import { api } from "@/lib/client";
import { useRouter } from "next/navigation";

type Message = {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
};

const SUGGESTIONS = [
  "How do I register an asset?",
  "Where can I see maintenance?",
  "Show me AI features",
  "How to run an audit?",
];

// Parse **[Page → Subpage]** into clickable navigation links
function parseNavLinks(text: string): { parts: (string | { label: string; href: string })[] } {
  const regex = /\*\*\[([^\]]+)\]\*\*/g;
  const parts: (string | { label: string; href: string })[] = [];
  let lastIndex = 0;
  let match;

  const routeMap: Record<string, string> = {
    "dashboard": "/dashboard",
    "assets": "/dashboard/assets",
    "asset": "/dashboard/assets",
    "allocation": "/dashboard/allocations",
    "transfer": "/dashboard/allocations",
    "booking": "/dashboard/bookings",
    "bookings": "/dashboard/bookings",
    "maintenance": "/dashboard/maintenance",
    "audit": "/dashboard/audits",
    "audits": "/dashboard/audits",
    "report": "/dashboard/reports",
    "reports": "/dashboard/reports",
    "activity": "/dashboard/activity",
    "alert": "/dashboard/activity",
    "organization": "/dashboard/admin",
    "admin": "/dashboard/admin",
  };

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const label = match[1];
    // Find the best matching route
    const words = label.toLowerCase().split(/[\s→>]+/);
    const lastWord = words[words.length - 1].trim();
    const href = routeMap[lastWord] || routeMap[words[0]?.trim()] || "/dashboard";
    parts.push({ label, href });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return { parts };
}

// Strip remaining markdown bold
function cleanText(text: string): string {
  return text.replace(/\*\*/g, "");
}

export default function ChatWidget() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasGreeted, setHasGreeted] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && !hasGreeted) {
      setMessages([{
        role: "assistant",
        content: "Hi! 👋 I'm your AssetFlow AI assistant. Ask me anything — from navigating the app to checking asset stats.",
        timestamp: new Date(),
      }]);
      setHasGreeted(true);
    }
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, hasGreeted]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function send(text?: string) {
    const msg = (text || input).trim();
    if (!msg || loading) return;
    setInput("");

    const userMsg: Message = { role: "user", content: msg, timestamp: new Date() };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
      const r = await api<{ reply: string; source: string }>("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message: msg, history }),
      });

      const reply = r.ok ? r.data.reply : "Sorry, I couldn't process that. Try again!";
      setMessages((prev) => [...prev, { role: "assistant", content: reply, timestamp: new Date() }]);
    } catch {
      setMessages((prev) => [...prev, {
        role: "assistant",
        content: "Something went wrong. Please try again!",
        timestamp: new Date(),
      }]);
    }
    setLoading(false);
  }

  function navigateTo(href: string) {
    router.push(href);
    setOpen(false);
  }

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => setOpen(!open)}
        className={`fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full shadow-xl transition-all duration-300 ${
          open
            ? "bg-line text-slate-300 rotate-0 scale-90"
            : "bg-primary text-white hover:scale-110 hover:shadow-primary/40"
        }`}
        style={{ boxShadow: open ? undefined : "0 4px 24px rgba(99, 102, 241, 0.35)" }}
      >
        {open ? <X size={20} /> : <MessageCircle size={22} />}
      </button>

      {/* Chat panel */}
      {open && (
        <div
          className="fixed bottom-24 right-6 z-50 flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
          style={{
            width: 380,
            maxHeight: "min(520px, calc(100vh - 120px))",
            animation: "chat-slide-up 0.25s ease-out",
          }}
        >
          {/* Header */}
          <div className="flex items-center gap-3 border-b border-line bg-bg px-4 py-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/20">
              <Sparkles size={16} className="text-primary" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-slate-100">AssetFlow AI</p>
                <div className="flex h-2 w-2 rounded-full bg-success" title="Online" />
              </div>
              <p className="text-[11px] text-slate-500">Always ready to help</p>
            </div>
            <button
              onClick={() => {
                setMessages([{
                  role: "assistant",
                  content: "Chat cleared! How can I help you today?",
                  timestamp: new Date(),
                }]);
              }}
              title="New Chat"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-slate-200"
            >
              <RotateCcw size={15} />
            </button>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 pb-6 space-y-3" style={{ scrollbarWidth: "thin" }}>
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    msg.role === "user"
                      ? "rounded-br-md bg-primary text-white"
                      : "rounded-bl-md bg-bg border border-line text-slate-200"
                  }`}
                >
                  {msg.role === "assistant" ? (
                    <MessageContent content={msg.content} onNavigate={navigateTo} />
                  ) : (
                    msg.content
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md bg-bg border border-line px-4 py-3">
                  <div className="flex gap-1">
                    <span className="h-2 w-2 rounded-full bg-slate-500 animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="h-2 w-2 rounded-full bg-slate-500 animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="h-2 w-2 rounded-full bg-slate-500 animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              </div>
            )}

            {/* Quick suggestions (only show at start) */}
            {messages.length <= 1 && !loading && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Quick questions</p>
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="flex w-full items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2 text-left text-xs text-slate-300 transition-colors hover:border-primary/50 hover:bg-primary/5"
                  >
                    <ArrowRight size={12} className="shrink-0 text-primary" />
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Input */}
          <div className="border-t border-line bg-bg px-3 py-3">
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                className="flex-1 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-primary focus:outline-none"
                placeholder="Ask anything..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
                disabled={loading}
              />
              <button
                onClick={() => send()}
                disabled={!input.trim() || loading}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-white transition-all hover:bg-indigo-500 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <Send size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes chat-slide-up {
          from { opacity: 0; transform: translateY(16px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
    </>
  );
}

// Render assistant message with clickable navigation links
function MessageContent({ content, onNavigate }: { content: string; onNavigate: (href: string) => void }) {
  const { parts } = parseNavLinks(content);

  return (
    <span>
      {parts.map((part, i) => {
        if (typeof part === "string") {
          return <span key={i}>{cleanText(part)}</span>;
        }
        return (
          <button
            key={i}
            onClick={() => onNavigate(part.href)}
            className="inline-flex items-center gap-1 rounded-md bg-primary/15 px-1.5 py-0.5 text-[12px] font-semibold text-primary hover:bg-primary/25 transition-colors mx-0.5"
          >
            {part.label}
            <ArrowRight size={10} />
          </button>
        );
      })}
    </span>
  );
}
