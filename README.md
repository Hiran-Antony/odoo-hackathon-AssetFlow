# AssetFlow

> **Operational control for every asset your organization owns.**
> Enterprise Asset & Resource Management with real-time conflict prevention, negotiated transfers, AI-triaged maintenance, and a living Digital Twin timeline for every asset. Built in a single hackathon window.

**It's not a tracker. It's a guardian.** Most asset tools are databases with forms — they tell you *who has what*. AssetFlow validates every action by business rules **before** it happens: it blocks conflicting allocations and mediates them into transfers, rejects overlapping bookings and suggests the next free slot, and reads maintenance reports (and damage photos) with AI to triage severity instantly.

## ✨ Key Differentiators

- **Predictive Conflict Engine** — selecting an already-held asset shows the holder, custody dates, and overdue status *before submit*, with a one-click "Request Transfer" resolution path.
- **Negotiation Engine (counter-offer + auto-queue)** — transfer requests aren't binary. The holder can counter with a different handover date, the requester can accept/reject the counter, and a second request on the same asset auto-queues and is promoted the moment the active one resolves.
- **Custody Trust Score** — a 0–100 per-employee score computed from on-time return rate, condition degradation on handover, and current overdue items — visible in the Employee Directory.
- **Return Risk Prediction** — the allocation form surfaces a target employee's late-return history live, before the manager commits to the allocation.
- **Approval Escalation Chains** — a pending transfer or maintenance request that sits untouched auto-escalates to the Dept. Head, then Admin, with a live countdown and a notification fired on each escalation.
- **Cross-Department Asset Marketplace** — a department can list an idle AVAILABLE asset for any other department to claim, moving both custody and department ownership atomically.
- **Bundle Booking** — reserve multiple resources (room + projector + vehicle) together as one atomic, all-or-nothing booking.
- **Smart booking rebound** — overlap rejection includes who holds the conflicting slot *and* a bookable next-available suggestion.
- **Digital Twin sidebar** — every asset has a combined lifecycle timeline (registration, allocations, returns, maintenance, audits) plus predictive alerts (maintenance overdue, retirement recommended).
- **AI maintenance triage** — issue text + optional damage photo → severity/category/summary auto-filled (Gemini vision / Groq text, with a deterministic offline fallback so the demo never breaks).
- **AI audit summaries & NL asset search** — "laptops that need repair" becomes a real filter query; closing an audit generates a written discrepancy report and auto-flags repeat-damaged assets for retirement.
- **Realistic RBAC** — signup only ever creates an Employee; roles are promoted by an Admin from the directory. No self-declared admins.

## 🛠 Tech Stack

| Layer | Tech |
|---|---|
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, Recharts, Lucide |
| Backend | Next.js API routes, Zod validation, JWT (httpOnly cookie) auth |
| Database | Prisma ORM + SQLite (zero-setup local; swap `datasource` to PostgreSQL for production) |
| AI | Groq (Llama 3.3, text) + Google Gemini Flash (vision) via `src/lib/aiService.ts`, heuristic fallback when keys are absent |

## 📦 Getting Started

```bash
npm install
# .env is pre-configured for SQLite; optionally add GROQ_API_KEY / GEMINI_API_KEY
npx prisma db push
npx tsx prisma/seed.ts
npm run dev            # → http://localhost:3000
```

### Demo credentials (seeded)

| Role | Email | Password |
|---|---|---|
| Admin | admin@assetflow.com | admin123 |
| Asset Manager | manager@assetflow.com | manager123 |
| Department Head | head@assetflow.com | head123 |
| Employee (Priya) | employee1@assetflow.com | emp123 |
| Employee (Kumar) | employee2@assetflow.com | emp123 |
| Employee (Anita) | employee3@assetflow.com | emp123 |

The seed includes deliberately edge-case data: two overdue allocations, an asset under maintenance, a LOST asset, a closed audit cycle with a repeat-damaged asset flagged for retirement.

## 🎬 Suggested Demo Flow (3 minutes)

1. **Login as Manager** → dashboard with live KPIs, pulsing overdue alerts.
2. **Allocation** → select AF-0001 (held by Priya, overdue) → conflict panel appears *before submit* → Request Transfer → Approve → watch custody flip live.
3. **Booking** → book Room B2 over an existing slot → rejection + "next available" suggestion → one-click rebook.
4. **Maintenance** → raise a request with a damage photo → AI severity/category auto-fill → Approve (asset → UNDER_MAINTENANCE) → Resolve (asset → AVAILABLE).
5. **Audits** → show AI discrepancy summary + RETIREMENT RECOMMENDED badge.
6. **Reports** → status donut, trends, retirement candidates.

## 🏗 Architecture

```
Next.js Frontend (App Router, Tailwind)
        │ REST/JSON
Next.js API Routes ──── Zod validation + role guards (requireUser)
   │                        │
Prisma ORM              AI Service Layer (Groq text / Gemini vision / heuristic fallback)
   │
SQLite (dev) / PostgreSQL (prod)
```

See [`docs/`](docs/) for the data model, API reference, and state machines.

## 📄 License

MIT
