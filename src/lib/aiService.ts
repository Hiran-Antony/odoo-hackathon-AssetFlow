// AI service layer — Groq for text reasoning, Gemini for vision.
// Multi-model fallback chains: every call tries multiple models silently.
// Every function degrades to a deterministic heuristic when no API key is set,
// so the demo never depends on network or rate limits.

// ─── Model Fallback Chains ─────────────────────────────────────────────

const GROQ_MODELS = [
  "llama-3.3-70b-versatile",
  "llama-3.1-70b-versatile",
  "mixtral-8x7b-32768",
  "gemma2-9b-it",
];

const GEMINI_MODELS = [
  "gemini-2.0-flash",
  "gemini-1.5-flash",
  "gemini-1.5-flash-8b",
];

const GROQ_KEY = process.env.GROQ_API_KEY;
const GEMINI_KEY = process.env.GEMINI_API_KEY;

// ─── Core AI Callers with Fallback ─────────────────────────────────────

async function callGroqWithFallback(prompt: string, maxTokens = 512): Promise<string | null> {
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
          messages: [{ role: "user", content: prompt }],
          max_tokens: maxTokens,
          temperature: 0.1,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content;
      if (!text) throw new Error("Empty response");
      return text;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Groq model ${model} failed:`, message);
    }
  }
  return null;
}

async function callGeminiWithFallback(
  prompt: string,
  imageBase64?: string,
  mimeType?: string
): Promise<string | null> {
  if (!GEMINI_KEY) return null;
  for (const model of GEMINI_MODELS) {
    try {
      const parts: Record<string, unknown>[] = [{ text: prompt }];
      if (imageBase64) {
        parts.unshift({
          inline_data: { mime_type: mimeType || "image/jpeg", data: imageBase64 },
        });
      }
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts }] }),
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error("Empty response");
      return text;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Gemini model ${model} failed:`, message);
    }
  }
  return null;
}

// ─── JSON Parsing Helpers ──────────────────────────────────────────────

/** Safely parse JSON from AI response, handling markdown fences and preamble. */
function safeParseJSON(raw: string): unknown | null {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const jsonMatch = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (!jsonMatch) return null;
  try {
    return JSON.parse(jsonMatch[0]);
  } catch {
    return null;
  }
}

function extractJson(text: string): unknown | null {
  return safeParseJSON(text);
}

// ─── Feature 1: Damage Triage (existing, upgraded) ────────────────────

type Triage = { severity: "Low" | "Medium" | "High"; category: string; summary: string };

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
  if (photoBase64 && mimeType) raw = await callGeminiWithFallback(prompt, photoBase64, mimeType);
  if (!raw) raw = await callGroqWithFallback(prompt);

  if (raw) {
    const parsed = extractJson(raw) as Partial<Triage> | null;
    if (parsed?.severity && parsed.category && parsed.summary) {
      return { severity: parsed.severity as Triage["severity"], category: parsed.category, summary: parsed.summary, source: "ai" };
    }
  }
  return { ...heuristicTriage(issueText), source: "heuristic" };
}

// ─── Feature 2: Natural Language Search (existing, upgraded) ──────────

export type SearchFilters = {
  statuses?: string[];
  categories?: string[];
  departments?: string[];
  keyword?: string;
  holderName?: string;
  minCost?: number;
  maxCost?: number;
  condition?: string;
  bookableOnly?: boolean;
  insight?: string;
};

export async function parseSearchQuery(
  query: string,
  categories: string[],
  departments: string[]
): Promise<SearchFilters & { source: "ai" | "heuristic" }> {
  const prompt = `You are a semantic search query parser for an IT Asset Management system.
Convert the user's natural language search query into a structured JSON filter object.

Valid statuses: AVAILABLE, ALLOCATED, RESERVED, UNDER_MAINTENANCE, LOST, RETIRED, DISPOSED. (Map synonyms: broken/damaged/repair → UNDER_MAINTENANCE, free/unused → AVAILABLE, assigned/in use → ALLOCATED).
Valid categories: ${categories.join(", ")}.
Valid departments: ${departments.join(", ")}.

Return ONLY valid JSON matching this schema:
{
  "statuses": ["STATUS1"], // Array of mapped statuses, or omit
  "categories": ["Category"], // Array of mapped categories, or omit
  "departments": ["Dept"], // Array of mapped departments, or omit
  "keyword": "string", // Any specific item name, model, tag, or serial number (e.g. "macbook", "AF-001")
  "holderName": "string", // Name of the person holding/assigned to the asset
  "minCost": 1000, // Number for minimum cost/price
  "maxCost": 2000, // Number for maximum cost/price
  "condition": "string", // Any condition string (e.g. "Poor", "Good", "Damaged")
  "bookableOnly": true, // Boolean if they only want bookable/shared items
  "insight": "string" // A helpful, 1-sentence analytical insight about this specific search request (e.g. 'We found 3 damaged items that are ready for retirement.')
}

No markdown. No preamble. No text outside JSON.
Query: "${query.slice(0, 500)}"`;

  const raw = await callGroqWithFallback(prompt);
  if (raw) {
    const parsed = extractJson(raw) as SearchFilters | null;
    if (parsed) return { ...parsed, source: "ai" };
  }
  
  // Advanced Heuristic Fallback
  const q = query.toLowerCase();
  const filters: SearchFilters = { statuses: [], categories: [], departments: [] };
  if (/(repair|broken|maintenance|damaged)/.test(q)) filters.statuses!.push("UNDER_MAINTENANCE");
  else if (/available|free/.test(q)) filters.statuses!.push("AVAILABLE");
  else if (/allocated|assigned|in use/.test(q)) filters.statuses!.push("ALLOCATED");
  else if (/lost|missing/.test(q)) filters.statuses!.push("LOST");
  else if (/retired/.test(q)) filters.statuses!.push("RETIRED");
  
  for (const c of categories) if (q.includes(c.toLowerCase())) filters.categories!.push(c);
  for (const d of departments) if (q.includes(d.toLowerCase())) filters.departments!.push(d);
  
  if (filters.statuses?.length === 0) delete filters.statuses;
  if (filters.categories?.length === 0) delete filters.categories;
  if (filters.departments?.length === 0) delete filters.departments;
  
  if (/laptop|macbook|thinkpad|dell/.test(q)) filters.keyword = "laptop";
  return { ...filters, source: "heuristic" };
}

// ─── Feature 3: Damage Photo Assessment (NEW) ─────────────────────────

export type DamageAssessmentResult = {
  severity_score: number;
  damage_type: string;
  detailed_findings: string;
  repair_cost_bracket: string;
  recommended_action: string;
  confidence: number;
  technician_notes: string;
  deprecation_risk: boolean;
  model_used?: string;
};

export async function assessDamagePhoto(
  imageBase64: string,
  mimeType: string,
  notes?: string
): Promise<DamageAssessmentResult & { source: "ai" | "heuristic" }> {
  const prompt = `You are an IT asset condition assessment specialist.

Analyze this image of an electronics or office asset. Evaluate:
1. Physical damage: dents, cracks, bent chassis, missing parts
2. Screen or display: cracks, dead pixels, burn-in, discoloration
3. Corrosion: battery contacts, ports, connectors
4. Liquid damage: discoloration, swelling, staining
5. Cosmetic wear: scratches, fading, label damage
${notes ? `\nAdditional context from user: "${notes.slice(0, 500)}"` : ""}

Return ONLY valid JSON. No markdown. No preamble. No backticks. No text outside JSON.
{
  "severity_score": 1,
  "damage_type": "Cosmetic",
  "detailed_findings": "2-3 sentences describing what was observed.",
  "repair_cost_bracket": "$0-100",
  "recommended_action": "Continue use",
  "confidence": 0.85,
  "technician_notes": "No action required.",
  "deprecation_risk": false
}
severity_score scale: 1=pristine, 3=minor wear, 5=moderate damage, 7=major damage, 10=non-functional.
damage_type options: Physical | Liquid | Electrical | Cosmetic | Structural
recommended_action options: Continue use | Monitor condition | Repair immediately | Plan replacement | Retire
repair_cost_bracket options: $0-100 | $100-500 | $500-1500 | $1500+
If no damage visible: severity_score=1, damage_type=Cosmetic, recommended_action=Continue use.`;

  const raw = await callGeminiWithFallback(prompt, imageBase64, mimeType);
  if (raw) {
    const parsed = safeParseJSON(raw) as Partial<DamageAssessmentResult> | null;
    if (parsed && typeof parsed.severity_score === "number" && parsed.damage_type) {
      return {
        severity_score: Math.max(1, Math.min(10, parsed.severity_score)),
        damage_type: parsed.damage_type,
        detailed_findings: parsed.detailed_findings || "Assessment completed.",
        repair_cost_bracket: parsed.repair_cost_bracket || "$0-100",
        recommended_action: parsed.recommended_action || "Continue use",
        confidence: parsed.confidence || 0.5,
        technician_notes: parsed.technician_notes || "",
        deprecation_risk: parsed.deprecation_risk || false,
        source: "ai",
      };
    }
  }
  // heuristic fallback: if we got an image but AI failed, assume minor wear
  return {
    severity_score: 3,
    damage_type: "Cosmetic",
    detailed_findings: "AI assessment unavailable. Manual inspection recommended based on the uploaded image.",
    repair_cost_bracket: "$0-100",
    recommended_action: "Monitor condition",
    confidence: 0.3,
    technician_notes: "Automated assessment could not be completed. Please review manually.",
    deprecation_risk: false,
    source: "heuristic",
  };
}

// ─── Feature 4: Predictive Maintenance Alerts (NEW) ───────────────────

export type MaintenanceAlertResult = {
  asset_id: string;
  asset_name: string;
  alert_type: string;
  priority: "High" | "Medium" | "Low";
  recommendation: string;
  estimated_cost_usd?: number;
  estimated_downtime_hours?: number;
  action_by_date?: string;
};

export type PredictMaintenanceResult = {
  alerts: MaintenanceAlertResult[];
  summary: string;
  model_used?: string;
};

export async function predictMaintenance(
  assetData: { id: string; name: string; category: string; status: string; age_months: number; repair_count: number }[]
): Promise<PredictMaintenanceResult & { source: "ai" | "heuristic" }> {
  const assetJson = JSON.stringify(assetData.slice(0, 100)); // limit to avoid token overflow
  const prompt = `You are a predictive maintenance analyst for enterprise IT assets.

Asset inventory:
${assetJson}

Evaluate each asset against these rules:
- age_months > 48: flag "Deprecation Review" — priority High if repair_count >= 2, else Medium
- Category contains Electronics/Laptops/Computers with age_months > 24: flag "Battery/Thermal Service" — priority Medium
- repair_count >= 3 in last 12 months: flag "High Failure Rate" — priority High
- repair_count == 2 in last 12 months: flag "Elevated Risk" — priority Medium
- status == UNDER_MAINTENANCE AND repair_count == 0: flag "Assessment Needed" — priority Medium
- name contains "Monitor" AND age_months > 36: flag "Backlight Check" — priority Low

Only flag assets that match at least one rule. Skip healthy assets.

Return ONLY valid JSON. No markdown. No preamble. No backticks. No text outside JSON.
{
  "alerts": [
    {
      "asset_id": "uuid-here",
      "asset_name": "Asset Name",
      "alert_type": "Preventive Maintenance",
      "priority": "High",
      "recommendation": "Specific recommended action.",
      "estimated_cost_usd": 150,
      "estimated_downtime_hours": 2,
      "action_by_date": "YYYY-MM-DD"
    }
  ],
  "summary": "X assets require immediate attention; Y assets in monitoring period."
}
If no assets meet the rules, return: { "alerts": [], "summary": "All assets within healthy parameters." }`;

  const raw = await callGroqWithFallback(prompt, 1024);
  if (raw) {
    const parsed = safeParseJSON(raw) as Partial<PredictMaintenanceResult> | null;
    if (parsed && Array.isArray(parsed.alerts)) {
      return {
        alerts: parsed.alerts.map((a: Partial<MaintenanceAlertResult>) => ({
          asset_id: a.asset_id || "",
          asset_name: a.asset_name || "Unknown",
          alert_type: a.alert_type || "General",
          priority: (["High", "Medium", "Low"].includes(a.priority || "") ? a.priority : "Medium") as "High" | "Medium" | "Low",
          recommendation: a.recommendation || "Review asset condition.",
          estimated_cost_usd: a.estimated_cost_usd,
          estimated_downtime_hours: a.estimated_downtime_hours,
          action_by_date: a.action_by_date,
        })),
        summary: parsed.summary || `${parsed.alerts.length} alerts generated.`,
        source: "ai",
      };
    }
  }

  // Heuristic fallback: apply rules manually
  const alerts: MaintenanceAlertResult[] = [];
  const today = new Date();
  const in30Days = new Date(today.getTime() + 30 * 86400000).toISOString().slice(0, 10);

  for (const asset of assetData) {
    if (asset.age_months > 48) {
      alerts.push({
        asset_id: asset.id,
        asset_name: asset.name,
        alert_type: "Deprecation Review",
        priority: asset.repair_count >= 2 ? "High" : "Medium",
        recommendation: `Asset is ${asset.age_months} months old. ${asset.repair_count >= 2 ? "Multiple repairs recorded — consider retirement." : "Schedule deprecation review."}`,
        action_by_date: in30Days,
      });
    } else if (asset.repair_count >= 3) {
      alerts.push({
        asset_id: asset.id,
        asset_name: asset.name,
        alert_type: "High Failure Rate",
        priority: "High",
        recommendation: `${asset.repair_count} repairs recorded. Evaluate cost of continued maintenance vs replacement.`,
        action_by_date: in30Days,
      });
    } else if (asset.repair_count === 2) {
      alerts.push({
        asset_id: asset.id,
        asset_name: asset.name,
        alert_type: "Elevated Risk",
        priority: "Medium",
        recommendation: "Two repairs recorded. Monitor closely for further issues.",
        action_by_date: in30Days,
      });
    } else if (asset.status === "UNDER_MAINTENANCE" && asset.repair_count === 0) {
      alerts.push({
        asset_id: asset.id,
        asset_name: asset.name,
        alert_type: "Assessment Needed",
        priority: "Medium",
        recommendation: "Currently under maintenance with no prior repair history. Initial assessment needed.",
        action_by_date: in30Days,
      });
    }
  }

  return {
    alerts: alerts.slice(0, 10),
    summary: alerts.length > 0
      ? `${alerts.filter((a) => a.priority === "High").length} high-priority, ${alerts.filter((a) => a.priority === "Medium").length} medium-priority alerts.`
      : "All assets within healthy parameters.",
    source: "heuristic",
  };
}

// ─── Feature 5: Audit Report Generation (NEW) ─────────────────────────

export type AuditReportResult = {
  title: string;
  executive_summary: string;
  sections: { heading: string; content: string }[];
  generated_timestamp: string;
  report_confidence?: number;
  model_used?: string;
};

export async function generateAuditReport(inventoryData: {
  statusCounts: Record<string, number>;
  categoryCounts: Record<string, number>;
  ageBrackets: { "0-2yr": number; "2-4yr": number; "4plus_yr": number };
  topRepairAssets: { name: string; repair_count: number }[];
  idleAssets: string[];
  totalAssets: number;
  totalValue: number;
}): Promise<AuditReportResult & { source: "ai" | "heuristic" }> {
  const inventoryJson = JSON.stringify(inventoryData);
  const now = new Date().toISOString();
  const monthYear = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const prompt = `You are an IT asset management auditor producing a formal compliance report.

Inventory data:
${inventoryJson}

Generate a professional report with exactly these 5 sections:
1. Executive Summary — 3-4 sentences: overall health, top risks, budget signal
2. Inventory Snapshot — markdown table showing counts by status, category, and age bracket
3. Key Findings — 5-7 bullet points covering aging hardware, high-repair items, idle assets, depreciation
4. Risk Assessment — operational risks: unsupported hardware, end-of-life items, coverage gaps
5. Recommendations — prioritized action list: retire, upgrade, budget allocations

Return ONLY valid JSON. No markdown wrapper. No preamble. No backticks. No text outside JSON.
{
  "title": "IT Asset Audit Report — ${monthYear}",
  "executive_summary": "paragraph text here",
  "sections": [
    { "heading": "Inventory Snapshot", "content": "markdown table here" },
    { "heading": "Key Findings", "content": "• bullet\\n• bullet" },
    { "heading": "Risk Assessment", "content": "paragraph or bullets" },
    { "heading": "Recommendations", "content": "numbered list" },
    { "heading": "Compliance Notes", "content": "paragraph" }
  ],
  "generated_timestamp": "${now}",
  "report_confidence": 0.95
}
Use markdown inside content fields: | tables |, ## headings, • bullets, 1. numbered lists.
Write at C-level executive quality. Be specific with numbers from the data provided.`;

  const raw = await callGroqWithFallback(prompt, 1500);
  if (raw) {
    const parsed = safeParseJSON(raw) as Partial<AuditReportResult> | null;
    if (parsed && parsed.executive_summary && Array.isArray(parsed.sections)) {
      return {
        title: parsed.title || `IT Asset Audit Report — ${monthYear}`,
        executive_summary: parsed.executive_summary,
        sections: parsed.sections,
        generated_timestamp: parsed.generated_timestamp || now,
        report_confidence: parsed.report_confidence,
        source: "ai",
      };
    }
  }

  // Heuristic fallback: generate a basic report from data
  const { statusCounts, categoryCounts, ageBrackets, topRepairAssets, idleAssets, totalAssets, totalValue } = inventoryData;

  const statusTable = Object.entries(statusCounts).map(([s, c]) => `| ${s.replace(/_/g, " ")} | ${c} |`).join("\n");
  const categoryTable = Object.entries(categoryCounts).map(([s, c]) => `| ${s} | ${c} |`).join("\n");

  return {
    title: `IT Asset Audit Report — ${monthYear}`,
    executive_summary: `The organization manages ${totalAssets} assets with a total book value of ₹${totalValue.toLocaleString()}. ${ageBrackets["4plus_yr"]} assets are over 4 years old and may require deprecation review. ${topRepairAssets.length > 0 ? `${topRepairAssets[0]?.name} leads in repair frequency.` : "No significant repair patterns detected."} ${idleAssets.length > 0 ? `${idleAssets.length} assets show no recent activity.` : "All assets show recent activity."}`,
    sections: [
      {
        heading: "Inventory Snapshot",
        content: `### By Status\n| Status | Count |\n|--------|-------|\n${statusTable}\n\n### By Category\n| Category | Count |\n|----------|-------|\n${categoryTable}\n\n### By Age\n| Bracket | Count |\n|---------|-------|\n| 0–2 years | ${ageBrackets["0-2yr"]} |\n| 2–4 years | ${ageBrackets["2-4yr"]} |\n| 4+ years | ${ageBrackets["4plus_yr"]} |`,
      },
      {
        heading: "Key Findings",
        content: [
          `• Total portfolio: ${totalAssets} assets valued at ₹${totalValue.toLocaleString()}`,
          `• ${ageBrackets["4plus_yr"]} assets (${totalAssets > 0 ? Math.round((ageBrackets["4plus_yr"] / totalAssets) * 100) : 0}%) are beyond the standard 4-year lifecycle`,
          topRepairAssets.length > 0 ? `• Top repair asset: ${topRepairAssets[0].name} with ${topRepairAssets[0].repair_count} maintenance requests` : "• No high-frequency repair items detected",
          `• ${statusCounts["UNDER_MAINTENANCE"] || 0} assets currently under maintenance`,
          `• ${statusCounts["LOST"] || 0} assets reported as lost or missing`,
          `• ${idleAssets.length} assets show no recent update activity`,
        ].join("\n"),
      },
      {
        heading: "Risk Assessment",
        content: `${ageBrackets["4plus_yr"] > 0 ? `• **Aging hardware risk**: ${ageBrackets["4plus_yr"]} assets exceed recommended lifecycle. These may lack vendor support and pose security risks.` : "• No significant aging hardware risk."}\n${(statusCounts["LOST"] || 0) > 0 ? `• **Asset control gap**: ${statusCounts["LOST"]} assets are unaccounted for, indicating potential tracking deficiencies.` : ""}\n${topRepairAssets.length > 0 ? `• **Reliability concern**: ${topRepairAssets.map((a) => a.name).join(", ")} show elevated repair patterns.` : ""}`,
      },
      {
        heading: "Recommendations",
        content: `1. **Immediate**: Review and retire ${ageBrackets["4plus_yr"]} assets exceeding 4-year lifecycle\n2. **Short-term**: Investigate ${statusCounts["LOST"] || 0} lost/missing assets\n3. **Ongoing**: Monitor high-repair assets for replacement planning\n4. **Budget**: Allocate replacement budget for aging fleet\n5. **Process**: Implement quarterly mini-audits for high-value categories`,
      },
      {
        heading: "Compliance Notes",
        content: `This report was generated using available inventory data as of ${new Date().toLocaleDateString()}. Findings are based on system records and may require physical verification. Asset valuations reflect acquisition cost and do not account for depreciation.`,
      },
    ],
    generated_timestamp: now,
    report_confidence: 0.7,
    source: "heuristic",
  };
}

// ─── Feature 6: Audit Summary (existing, upgraded) ────────────────────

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

  const raw = await callGroqWithFallback(
    `Write a 2-3 sentence audit discrepancy summary for audit "${cycleName}" (scope: ${scope}). Data: ${JSON.stringify(items)}. Mention counts of verified/missing/damaged, name specific flagged assets, and recommend retirement for any asset with discrepancyCount >= 2. Plain text only.`
  );
  if (raw) return { summary: raw.trim(), source: "ai" };

  const parts = [`${verified} verified, ${missing.length} missing, ${damaged.length} damaged out of ${items.length} audited assets.`];
  if (missing.length) parts.push(`Missing: ${missing.map((i) => `${i.assetTag} (${i.assetName})`).join(", ")} — auto-flagged as LOST.`);
  if (damaged.length) parts.push(`Damaged: ${damaged.map((i) => `${i.assetTag} (${i.assetName})`).join(", ")} — maintenance review suggested.`);
  if (repeat.length) parts.push(`Retirement recommended: ${repeat.map((i) => i.assetTag).join(", ")} flagged in multiple consecutive cycles.`);
  return { summary: parts.join(" "), source: "heuristic" };
}
