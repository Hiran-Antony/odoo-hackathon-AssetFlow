# AssetFlow — Workflows

Diagrams for the core flows implemented in the app. All render natively on GitHub (Mermaid).

---

## 1. Auth & RBAC

```mermaid
flowchart TD
    A[Visitor] -->|Sign up| B[Account created as EMPLOYEE]
    A -->|Log in| C{Valid credentials?}
    C -->|No| A
    C -->|Yes| D[JWT set in httpOnly cookie]
    D --> E[Dashboard — role-scoped view]
    E -->|Admin only| F[Org Setup: promote EMPLOYEE to<br/>Asset Manager / Dept Head / Admin]
    F --> G[Notified user re-logs in with new permissions]
```

No one can self-elevate. Every account starts as Employee; only an Admin can promote from the Employee Directory.

---

## 2. Allocation & Transfer (hero flow)

```mermaid
flowchart TD
    A[Manager selects Asset + Employee] --> B{Asset status check<br/>on selection, before submit}
    B -->|AVAILABLE| C[Allocate]
    C --> D[Asset → ALLOCATED<br/>Holder notified]
    B -->|ALLOCATED| E[Conflict panel shown live:<br/>holder, since date, overdue days]
    E --> F{Manager's choice}
    F -->|Choose different asset| A
    F -->|Request Transfer| G[TransferRequest created: PENDING]
    G --> H[Current holder notified]
    H --> I{Approver decision}
    I -->|Reject| J[Status → REJECTED<br/>Requester notified]
    I -->|Approve| K[Old allocation → TRANSFERRED<br/>New allocation created<br/>Asset stays ALLOCATED to new holder]
    K --> L[Both parties notified]
    D --> M[Asset Manager marks Returned]
    M --> N[Asset → AVAILABLE<br/>conditionIn captured]
```

> **Known gap:** this is currently binary approve/reject. The blueprint's "counter-offer + auto-queue" negotiation (propose a date, queue behind current holder) is **not implemented** — see [STATUS.md](STATUS.md).

---

## 3. Resource Booking

```mermaid
flowchart TD
    A[User picks bookable resource + start/end time] --> B[Submit]
    B --> C{Overlaps an existing<br/>non-cancelled booking?}
    C -->|No| D[Booking created: UPCOMING]
    C -->|Yes| E[409: conflicting booking shown<br/>+ auto-computed next free slot]
    E --> F{User's choice}
    F -->|Accept suggestion| G[Form pre-filled with<br/>suggested start/end]
    G --> B
    F -->|Pick different time| A
    D --> H[Time passes: UPCOMING → ONGOING → COMPLETED]
    D --> I[User/Manager cancels anytime before completion]
    I --> J[Booking → CANCELLED]
```

Overlap detection is pure date-range logic (`start < newEnd AND end > newStart`) — deliberately **not** AI, per the blueprint's own "don't use AI where a rule works better" principle.

---

## 4. Maintenance (hero flow — AI triage)

```mermaid
flowchart TD
    A[Employee raises request:<br/>issue text + optional damage photo] --> B[AI triage runs on submit]
    B --> C{Photo attached +<br/>Gemini key configured?}
    C -->|Yes| D[Gemini Vision reads photo + text]
    C -->|No| E[Groq reads text only]
    D --> F{AI call succeeded?}
    E --> F
    F -->|No / no keys| G[Heuristic fallback:<br/>keyword-based severity/category]
    F -->|Yes| H[AI severity + category + summary]
    G --> I[Request created: PENDING<br/>priority = AI/heuristic severity]
    H --> I
    I --> J[Asset Managers notified]
    J --> K{Manager decision}
    K -->|Reject| L[Status → REJECTED]
    K -->|Approve| M[Status → APPROVED<br/>Asset → UNDER_MAINTENANCE]
    M --> N[Assign technician / Start work → IN_PROGRESS]
    N --> O[Resolve → RESOLVED<br/>Asset → AVAILABLE, condition reset]
```

The heuristic fallback means this flow **never breaks in a demo** even with zero API keys configured — verified live in-browser.

---

## 5. Audit Cycle

```mermaid
flowchart TD
    A[Admin/Manager creates cycle:<br/>name, scope, date range, asset list] --> B[Cycle: OPEN]
    B --> C[Auditor marks each asset:<br/>VERIFIED / MISSING / DAMAGED]
    C --> D[Cycle: IN_PROGRESS<br/>progress bar updates live]
    D --> E{All items checked?}
    E -->|No| C
    E -->|Yes / manager decides to close| F[Close cycle]
    F --> G[MISSING assets → status LOST<br/>discrepancyCount++]
    F --> H[DAMAGED assets → condition<br/>Needs Repair, discrepancyCount++]
    G --> I[AI generates discrepancy summary<br/>Groq, or heuristic fallback]
    H --> I
    I --> J[Cycle: CLOSED<br/>Summary + retirement badges shown]
    J --> K{discrepancyCount >= 2?}
    K -->|Yes| L[RETIREMENT RECOMMENDED badge<br/>surfaced in Twin, Audits, Reports]
    K -->|No| M[No further flag]
```

---

## 6. End-to-end system view

```mermaid
flowchart LR
    subgraph Frontend
        UI[Next.js App Router pages]
    end
    subgraph API["API Routes (Zod + requireUser role guard)"]
        Auth[/auth/*/]
        Org[/org/*/]
        Assets[/assets/*/]
        Alloc[/allocations, /transfers/]
        Book[/bookings/]
        Maint[/maintenance/]
        Audit[/audits/]
        Dash[/dashboard, /reports/]
        AI[/ai/search/]
    end
    subgraph Data
        Prisma[(Prisma ORM)]
        DB[(SQLite dev.db)]
    end
    subgraph Intelligence
        Groq[Groq — text reasoning]
        Gemini[Gemini — vision]
        Heuristic[Heuristic fallback]
    end

    UI --> Auth & Org & Assets & Alloc & Book & Maint & Audit & Dash & AI
    Auth & Org & Assets & Alloc & Book & Maint & Audit & Dash --> Prisma --> DB
    Maint --> Groq
    Maint --> Gemini
    Audit --> Groq
    AI --> Groq
    Groq -.fails/no key.-> Heuristic
    Gemini -.fails/no key.-> Heuristic
    Heuristic --> Maint
    Heuristic --> Audit
    Heuristic --> AI
```

---

For feature-completion status against these workflows, see [STATUS.md](STATUS.md). For endpoint-level detail, see [docs/api-reference.md](docs/api-reference.md) and [docs/state-machines.md](docs/state-machines.md).
