// AI service layer — Groq for text reasoning, Gemini for vision.
// Every function degrades to a deterministic heuristic when no API key is set,
// so the demo never depends on network or rate limits.

type Triage = { severity: "Low" | "Medium" | "High"; category: string; summary: string };

const GROQ_KEY = process.env.GROQ_API_KEY;
const GEMINI_KEY = process.env.GEMINI_API_KEY;

async function groqChat(prompt: string): Promise<string | null> {
  if (!GROQ_KEY) return null;
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_KEY}` },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  }
}

async function geminiVision(prompt: string, imageBase64: string, mimeType: string): Promise<string | null> {
  if (!GEMINI_KEY) return null;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: imageBase64 } },
              ],
            },
          ],
        }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  } catch {
    return null;
  }
}

function extractJson(text: string): unknown | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

/** Heuristic triage from the issue text — used when no vision key or no photo. */
function heuristicTriage(issueText: string): Triage {
  const t = issueText.toLowerCase();
  const high = ["crack", "broken", "shatter", "fire", "smoke", "leak", "brake", "not turning on", "dead", "won't start", "wont start", "fail"];
  const medium = ["battery", "slow", "overheat", "noise", "intermittent", "flicker", "error"];
  const severity = high.some((k) => t.includes(k)) ? "High" : medium.some((k) => t.includes(k)) ? "Medium" : "Low";
  const category =
    /screen|display|pixel|flicker/.test(t) ? "Display" :
    /battery|charge|power/.test(t) ? "Power / Battery" :
    /brake|engine|tyre|tire|wheel/.test(t) ? "Mechanical" :
    /key|button|hinge|port/.test(t) ? "Hardware / Physical" :
    /software|boot|os|app/.test(t) ? "Software" : "General";
  return {
    severity,
    category,
    summary: issueText.length > 120 ? issueText.slice(0, 117) + "..." : issueText,
  };
}

export async function triageDamage(issueText: string, photoBase64?: string, mimeType?: string): Promise<Triage & { source: "ai" | "heuristic" }> {
  const prompt = `You are an asset maintenance triage system. Analyze the reported issue${photoBase64 ? " and the attached damage photo" : ""} and respond with ONLY a JSON object: {"severity": "Low"|"Medium"|"High", "category": "<short issue category>", "summary": "<one-line description of the damage>"}. Reported issue: "${issueText}"`;

  let raw: string | null = null;
  if (photoBase64 && mimeType) raw = await geminiVision(prompt, photoBase64, mimeType);
  if (!raw) raw = await groqChat(prompt);

  if (raw) {
    const parsed = extractJson(raw) as Partial<Triage> | null;
    if (parsed?.severity && parsed.category && parsed.summary) {
      return { severity: parsed.severity as Triage["severity"], category: parsed.category, summary: parsed.summary, source: "ai" };
    }
  }
  return { ...heuristicTriage(issueText), source: "heuristic" };
}

export type SearchFilters = { status?: string; category?: string; department?: string; text?: string };

/** Natural-language asset search → structured filters. */
export async function parseSearchQuery(
  query: string,
  categories: string[],
  departments: string[]
): Promise<SearchFilters & { source: "ai" | "heuristic" }> {
  const prompt = `Convert this asset search query to JSON filters. Valid statuses: AVAILABLE, ALLOCATED, RESERVED, UNDER_MAINTENANCE, LOST, RETIRED, DISPOSED. Valid categories: ${categories.join(", ")}. Valid departments: ${departments.join(", ")}. Respond ONLY with JSON: {"status"?: string, "category"?: string, "department"?: string, "text"?: string}. Query: "${query}"`;
  const raw = await groqChat(prompt);
  if (raw) {
    const parsed = extractJson(raw) as SearchFilters | null;
    if (parsed) return { ...parsed, source: "ai" };
  }
  // heuristic fallback
  const q = query.toLowerCase();
  const filters: SearchFilters = {};
  if (/(repair|broken|maintenance|damaged)/.test(q)) filters.status = "UNDER_MAINTENANCE";
  else if (/available|free/.test(q)) filters.status = "AVAILABLE";
  else if (/allocated|assigned|in use/.test(q)) filters.status = "ALLOCATED";
  else if (/lost|missing/.test(q)) filters.status = "LOST";
  else if (/retired/.test(q)) filters.status = "RETIRED";
  for (const c of categories) if (q.includes(c.toLowerCase())) filters.category = c;
  for (const d of departments) if (q.includes(d.toLowerCase())) filters.department = d;
  if (/laptop|macbook|thinkpad|dell/.test(q)) filters.text = "laptop";
  return { ...filters, source: "heuristic" };
}

/** Audit discrepancy summary on cycle close. */
export async function summarizeAudit(
  cycleName: string,
  scope: string,
  items: { assetTag: string; assetName: string; finding: string | null; discrepancyCount: number }[]
): Promise<{ summary: string; source: "ai" | "heuristic" }> {
  const verified = items.filter((i) => i.finding === "VERIFIED").length;
  const missing = items.filter((i) => i.finding === "MISSING");
  const damaged = items.filter((i) => i.finding === "DAMAGED");
  const repeat = items.filter((i) => i.finding && i.finding !== "VERIFIED" && i.discrepancyCount >= 2);

  const raw = await groqChat(
    `Write a 2-3 sentence audit discrepancy summary for audit "${cycleName}" (scope: ${scope}). Data: ${JSON.stringify(items)}. Mention counts of verified/missing/damaged, name specific flagged assets, and recommend retirement for any asset with discrepancyCount >= 2. Plain text only.`
  );
  if (raw) return { summary: raw.trim(), source: "ai" };

  const parts = [`${verified} verified, ${missing.length} missing, ${damaged.length} damaged out of ${items.length} audited assets.`];
  if (missing.length) parts.push(`Missing: ${missing.map((i) => `${i.assetTag} (${i.assetName})`).join(", ")} — auto-flagged as LOST.`);
  if (damaged.length) parts.push(`Damaged: ${damaged.map((i) => `${i.assetTag} (${i.assetName})`).join(", ")} — maintenance review suggested.`);
  if (repeat.length) parts.push(`Retirement recommended: ${repeat.map((i) => i.assetTag).join(", ")} flagged in multiple consecutive cycles.`);
  return { summary: parts.join(" "), source: "heuristic" };
}
