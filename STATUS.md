# AssetFlow — Build Status

_Last updated: 2026-07-12 (post unique-features pass)_

Legend: ✅ Done · ⚠️ Partial / simplified · ❌ Not built

---

## 1. Foundation

| Item | Status | Notes |
|---|---|---|
| Next.js 14 (App Router) + TypeScript + Tailwind scaffold | ✅ | |
| Prisma schema — all 11 models (User, Department, AssetCategory, Asset, Allocation, TransferRequest, Booking, MaintenanceRequest, AuditCycle, AuditItem, ActivityLog, Notification) | ✅ | |
| Database | ⚠️ | **SQLite**, not PostgreSQL as the blueprint specified. Zero-setup for local dev/demo; enum fields are Zod-validated strings so switching `datasource` to Postgres is a one-line change, but that switch has not been made or tested. |
| Seed script (`prisma/seed.ts`) | ✅ | 6 users, 3 departments, 4 categories, 15 assets, 6 allocations (2 overdue), 3 bookings, 4 maintenance requests, 1 closed audit cycle with a repeat-damage asset. |
| Hosted deployment (Vercel + Supabase/Neon) | ❌ | Runs locally only (`npm run dev`). No live demo URL. |
| CI/CD (GitHub Actions) | ❌ | Not set up. |
| Automated tests | ❌ | None written — verification was manual, live in-browser only. |

## 2. Auth & RBAC

| Item | Status | Notes |
|---|---|---|
| Signup always creates EMPLOYEE (no self-elevation) | ✅ | |
| Login / logout / session (`/api/auth/me`) | ✅ | JWT in httpOnly cookie, 7-day expiry. |
| Edge middleware route protection | ✅ | Redirects `/dashboard/*` when unauthenticated. |
| Admin-only role promotion | ✅ | `/api/org/employees/:id` PATCH, with a UI warning ("grants elevated access"). |
| Password reset / forgot-password | ❌ | Not implemented. |
| NextAuth.js | ❌ | Custom JWT auth used instead — functionally equivalent, but deviates from the stack named in the blueprint. |

## 3. Organization Setup

| Item | Status | Notes |
|---|---|---|
| Departments CRUD + activate/deactivate | ✅ | |
| Department hierarchy (parent/child) | ⚠️ | Data model supports `parentId`; creation UI lets you pick a parent, but there's no tree/org-chart visualization. |
| Asset categories CRUD | ✅ | |
| Category custom fields (e.g. warranty period) | ⚠️ | Schema stores a JSON `fields` blob; no UI to define or fill custom fields per category. |
| Employee directory + promote | ✅ | |
| Employee directory search/filter | ❌ | Table lists everyone, no search/filter controls. |

## 4. Asset Registry & Digital Twin

| Item | Status | Notes |
|---|---|---|
| Asset registration, search, status filters | ✅ | |
| Auto-generated tags (`AF-0001…`) | ✅ | |
| Digital Twin sidebar: combined lifecycle timeline | ✅ | Merges registration, allocations, returns, maintenance, audit findings, sorted by date. |
| Predictive alerts (maintenance overdue, retirement recommended, return overdue) | ✅ | |
| Asset photo upload at registration | ❌ | Only maintenance requests support photo upload; asset registration has no photo field wired up in the UI (schema has `photoUrl` but it's unused there). |
| File storage (Supabase Storage / Cloudinary) | ⚠️ | Damage photos are stored as base64 data URLs directly in SQLite, not as files in object storage. Fine for a demo, not production-appropriate. |

## 5. Allocation & Transfer (hero feature #1)

| Item | Status | Notes |
|---|---|---|
| Allocate with conflict block (409 + holder info) | ✅ | |
| **Predictive conflict check before submit** | ✅ | Live check on asset selection — this is the centerpiece demo moment and works as specced. |
| Request Transfer → Approve/Reject | ✅ | Approval re-allocates the asset and notifies both parties. |
| Mark returned | ✅ | |
| **Counter-offer on transfer** (propose alternate date) | ✅ | Holder can Counter with a `counterDate`; requester (or an approver) can Accept/Reject the counter. |
| **Auto-queue for transfer requests** (`QUEUED` status, `queuePosition`) | ✅ | A second request on an already-contested asset auto-queues; resolving the active request promotes the next one and renumbers the rest. |
| **Custody Trust Score** | ✅ | 0–100 score per employee from on-time return rate, condition degradation, and current overdue count. Shown in Employee Directory (`src/lib/trustScore.ts`). |
| **Return Risk Prediction** | ✅ | Allocation form shows the target employee's late-return history live, alongside the asset conflict check. |
| **Approval Escalation Chains** | ✅ | Pending transfers/maintenance requests auto-escalate (Dept. Head → Admin) after a timeout, computed lazily on read with a live countdown badge (`src/lib/escalation.ts`). |
| Predictive Return Estimate (heuristic ETA for queued requests) | ❌ | Not built — the queue now exists, but there's no ETA prediction for when a queued request will activate. |

## 6. Resource Booking

| Item | Status | Notes |
|---|---|---|
| Overlap validation (pure date logic) | ✅ | |
| 409 with conflicting booker + auto-computed next available slot | ✅ | |
| One-click "book the suggested slot instead" | ✅ | |
| Cancel booking | ✅ | |
| Live overlap check *as the user types* the end time (before submit) | ⚠️ | Overlap is checked on submit attempt (which surfaces the same conflict panel), not on every keystroke while picking the end time. |
| Booking calendar/heatmap view | ❌ | List view only — no calendar grid or peak-hours heatmap. |
| **Bundle Booking** | ✅ | Reserve 2+ bookable resources together as one atomic reservation (`BookingBundle` model); all-or-nothing, per-resource conflicts + suggestions returned together. |

## 7. Maintenance (hero feature #2)

| Item | Status | Notes |
|---|---|---|
| Raise request → Approve → Assign/Start → Resolve pipeline | ✅ | Visual stepper included. |
| Asset auto-flips to UNDER_MAINTENANCE on approve, AVAILABLE on resolve | ✅ | |
| **AI damage triage** (photo + text → severity/category/summary) | ✅ | Gemini vision + Groq text, with a deterministic **heuristic fallback** when no API keys are configured — verified live in demo. |
| Technician assignment (named technician, scheduling) | ⚠️ | `technicianId` field exists and is settable via the `assign` action, but there's no technician directory/picker UI — it's a placeholder string field only. |

## 8. Audit Cycles

| Item | Status | Notes |
|---|---|---|
| Create cycle, assign assets, mark Verified/Missing/Damaged | ✅ | |
| Progress bar + live counts | ✅ | |
| Close cycle → MISSING becomes LOST, DAMAGED increments discrepancy count | ✅ | |
| **AI discrepancy summary** on close | ✅ | Groq-generated, with heuristic fallback — verified live. |
| Retirement recommendation badge (discrepancyCount ≥ 2) | ✅ | Shown on audit items and in Reports. |
| Auditor-restricted assignment (only named auditors can mark items) | ✅ | Enforced server-side; Admin/Manager can always override. |
| Dedicated "my audit assignments" view for auditors | ❌ | Auditors use the same shared Audits screen; no personal filtered view. |
| Export report as PDF | ❌ | Not implemented. |

## 9. Cross-Department Marketplace

| Item | Status | Notes |
|---|---|---|
| List an idle AVAILABLE asset for other departments | ✅ | Asset flips to RESERVED while listed; only the lister's role tier (Admin/Manager/DeptHead) can list. |
| Claim a listing (moves custody + department ownership) | ✅ | Claimer must belong to a different department than the lister; atomic transaction updates both the listing and the asset. |
| Cancel a listing | ✅ | Lister or Admin only; asset reverts to AVAILABLE. |
| Listing history view | ✅ | "Open listings" / "All history" tabs. |
| Countered/negotiated marketplace pricing or terms | ❌ | Marketplace claims are first-come-first-served — no negotiation layer on top (unlike the Transfer negotiation engine). |

## 10. Dashboard, Reports, Activity

| Item | Status | Notes |
|---|---|---|
| Role-scoped KPIs (org / department / personal) | ✅ | |
| Live polling refresh (30s) + animated count-up | ✅ | |
| Overdue alerts + pending approvals panel | ✅ | |
| Recent activity feed | ✅ | |
| Reports: status donut, 30-day allocation trend, maintenance-by-category, assets-by-department, retirement candidates | ✅ | Recharts, dark-themed. |
| CSV export on report sections | ❌ | Not implemented. |
| Booking peak-hours heatmap | ❌ | Not implemented. |
| Notifications: mark all read, type icons | ✅ | |
| Notification grouping (Today / This Week / Earlier) | ❌ | Flat reverse-chronological list instead. |
| Activity log filters (by user/asset/action/date) | ❌ | Plain list, no filter controls. |
| Natural-language asset search ("laptops that need repair") | ✅ | Groq-parsed filters with heuristic fallback — verified live. |

## 11. Real-time / Polish

| Item | Status | Notes |
|---|---|---|
| Dashboard/notification "live" feel | ⚠️ | Implemented via 30s polling, not WebSockets/Pusher/Supabase Realtime as the blueprint suggested. Good enough for a demo, not true real-time. |
| Micro-animations (status transitions, count-up, slide-ins) | ✅ | Built with plain CSS keyframes + a `CountUp` component, not Framer Motion as named in the blueprints — same visual effect, different implementation. |
| Dark enterprise theme, consistent status color language | ✅ | |
| Component library | ⚠️ | Hand-built Tailwind components (`src/components/ui.tsx`) instead of shadcn/ui — functionally complete, less polished than a full design-system port would be. |
| Mobile responsiveness | ❌ | Not verified or specifically tuned; layout assumes desktop widths (fixed 240px sidebar, wide tables). |
| Light/dark mode toggle | ❌ | App is dark-only by design; no theme switch. |

## 12. Docs & Repo

| Item | Status | Notes |
|---|---|---|
| README with setup, demo credentials, 3-minute demo script | ✅ | |
| `docs/api-reference.md` | ✅ | |
| `docs/state-machines.md` | ✅ | |
| Data model / architecture doc | ⚠️ | Covered inline in README's architecture diagram; no standalone `docs/architecture.md` or `docs/data-model.md`. |
| Pushed to GitHub (`main` branch) | ✅ | https://github.com/Hiran-Antony/odoo-hackathon-AssetFlow |
| `.env` / secrets excluded from repo | ✅ | `.env.example` committed instead; real keys never pushed. |

---

## Summary

**Solidly done:** the two original headline "wow" features (predictive conflict engine on allocation, AI-triaged maintenance) plus the full MVP checklist from both blueprints, **plus six additional unique features** built in a follow-up pass: Negotiation Engine (counter-offer + auto-queue on transfers), Custody Trust Score, Return Risk Prediction, Approval Escalation Chains, Cross-Department Asset Marketplace, and Bundle Booking. All verified live in-browser on 2026-07-12, not just type-checked.

Competitive research (web search against Cheqroom/EZO/Asset Panda/SAP EAM and dedicated AI-damage-assessment tools like RAVIN/OxMaint/T2D2) found no existing product combining transfer negotiation-with-counter-offer-and-queue on a specific asset conflict — that mechanic, plus the Trust Score/Return Risk behavioral layer, are the most defensible "nobody else has this" claims in the app. AI photo damage triage itself is **not** novel — it's an established pattern in other industries (vehicles, insurance, facilities) — the novelty there is applying it to internal office/equipment asset management specifically, not the AI technique itself.

**Biggest remaining gaps:** no deployment (local-only), SQLite instead of Postgres, polling instead of real WebSockets, escalation timers are short (3min/8min) tuned for live demos rather than realistic org SLAs, and several "nice-to-have" polish items (CSV/PDF export, calendar/heatmap views, notification grouping, mobile tuning, marketplace negotiation) remain cut.
