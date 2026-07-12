import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, isErrorResponse, type SessionUser } from "@/lib/auth";

const GROQ_KEY = process.env.GROQ_API_KEY;
const GROQ_MODELS = [
  "llama-3.3-70b-versatile",
  "llama-3.1-70b-versatile",
  "mixtral-8x7b-32768",
  "gemma2-9b-it",
];

const schema = z.object({
  message: z.string().min(1).max(1000),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string(),
  })).max(10).optional(),
});

async function callGroq(messages: { role: string; content: string }[]): Promise<string | null> {
  if (!GROQ_KEY) return null;
  for (const model of GROQ_MODELS) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${GROQ_KEY}`,
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: 300,
          temperature: 0.3,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content;
      if (!text) throw new Error("Empty");
      return text;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn(`Chat: ${model} failed:`, msg);
    }
  }
  return null;
}

// Gather live context snapshot (lightweight queries only)
async function getContext(user: SessionUser) {
  const [assetCount, maintCount, overdueCount, lostCount] = await Promise.all([
    prisma.asset.count(),
    prisma.maintenanceRequest.count({ where: { status: { in: ["PENDING", "IN_PROGRESS"] } } }),
    prisma.allocation.count({
      where: { status: "ACTIVE", expectedReturn: { lt: new Date() } },
    }),
    prisma.asset.count({ where: { status: "LOST" } }),
  ]);

  return `Live data: ${assetCount} total assets, ${maintCount} open maintenance requests, ${overdueCount} overdue returns, ${lostCount} lost assets. User: ${user.name} (${user.role}).`;
}

function buildSystemPrompt(context: string) {
  return `You are the AssetFlow AI Assistant — a highly intelligent, conversational, and professional IT asset management copilot.

RULES:
- Act and reply like a real, highly capable AI assistant. Answer whatever the user asks naturally and professionally.
- Engage in normal conversation if the user just wants to chat or say hi.
- When the user asks "how do I…" or "where is…", tell them the exact page and steps.
- If they ask about data, use the live context below.
- You can answer general knowledge questions as well. Be helpful and adaptive!
- For navigation, always provide the exact path in brackets like: **[Dashboard → Assets]** or **[Dashboard → Maintenance]**

PAGE MAP (use these for navigation guidance):
- Dashboard overview: /dashboard
- Asset registry, search, digital twin: /dashboard/assets
- Allocate or transfer assets: /dashboard/allocations
- Book rooms/vehicles/shared items: /dashboard/bookings
- Raise or manage maintenance requests: /dashboard/maintenance
- Run physical audits: /dashboard/audits
- Reports, charts, AI audit report: /dashboard/reports
- Activity log & notifications: /dashboard/activity
- Organization settings (Admin only): /dashboard/admin

FEATURES YOU CAN MENTION:
- AI Search: On the Assets page, type natural language like "broken laptops in Engineering"
- Damage Assessment: Click any asset → Digital Twin sidebar → "Assess Condition" button → upload photo
- AI Maintenance Scan: On Dashboard, scroll to "AI Maintenance Queue" → click "Run AI Scan"
- AI Audit Report: On Reports page, click "Generate Report" at the bottom

${context}`;
}

export async function POST(req: NextRequest) {
  const user = requireUser();
  if (isErrorResponse(user)) return user;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid message" }, { status: 400 });

  const { message, history = [] } = parsed.data;
  const context = await getContext(user);
  const systemPrompt = buildSystemPrompt(context);

  const messages = [
    { role: "system", content: systemPrompt },
    ...history.slice(-6), // keep last 6 messages for context (saves tokens)
    { role: "user", content: message },
  ];

  const reply = await callGroq(messages);

  if (reply) {
    return NextResponse.json({ reply, source: "ai" });
  }

  // Heuristic fallback — keyword-based helpful responses
  const q = message.toLowerCase();
  let fallback = "I'm here to help! Try asking me things like \"how do I register an asset\" or \"where can I see maintenance requests\".";

  if (/asset|register|add/.test(q)) {
    fallback = "You can register new assets at **[Dashboard → Assets]**. Click the \"+ Register asset\" button in the top right.";
  } else if (/mainten|repair|broken|fix/.test(q)) {
    fallback = "Head to **[Dashboard → Maintenance]** to raise a new maintenance request or view existing ones.";
  } else if (/allocat|assign|transfer/.test(q)) {
    fallback = "Go to **[Dashboard → Allocation & Transfer]** to allocate assets to employees or request transfers.";
  } else if (/book|room|vehicle|reserve/.test(q)) {
    fallback = "You can book shared resources (rooms, vehicles) at **[Dashboard → Bookings]**.";
  } else if (/audit/.test(q)) {
    fallback = "Run physical audits at **[Dashboard → Audits]**. Asset Managers can create new audit cycles there.";
  } else if (/report|chart|analytic/.test(q)) {
    fallback = "Charts and analytics are at **[Dashboard → Reports]**. You can also generate an AI Audit Report there.";
  } else if (/search|find|where/.test(q)) {
    fallback = "Use the AI Search on the **[Dashboard → Assets]** page. Type natural language like \"available laptops in Engineering\".";
  } else if (/hello|hi|hey/.test(q)) {
    fallback = `Hi ${user.name}! 👋 I'm your AssetFlow assistant. Ask me anything about managing assets, bookings, maintenance, or navigating the app.`;
  } else if (/thank/.test(q)) {
    fallback = "You're welcome! Let me know if you need anything else. 😊";
  }

  return NextResponse.json({ reply: fallback, source: "heuristic" });
}
