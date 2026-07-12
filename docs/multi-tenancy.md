# Multi-Tenancy Status

This is a **foundation pass**, not a complete implementation. Read this before assuming any route is tenant-isolated.

## What's done

- `Organization` model added; `organizationId` added directly to `User`, `Department`, `AssetCategory`, `Asset`.
- Signup now creates a new `Organization` (first user becomes that org's `ADMIN`) or joins an existing one by `orgSlug` (as `EMPLOYEE`).
- `organizationId` is in the JWT session (`SessionUser`) and refreshed on `/api/auth/me`.
- `Asset.tag` uniqueness is now scoped per-organization (`@@unique([organizationId, tag])`) instead of globally — each org's asset tags start at `AF-0001` independently.
- **Verified isolated, live**: `/api/assets`, `/api/assets/[id]` (GET+PATCH), `/api/org/departments`, `/api/org/categories`, `/api/org/employees`, `/api/org/employees/[id]` (PATCH), `/api/dashboard/kpis`.
- Live test: created a second organization via signup — its asset/employee/department lists and dashboard KPIs came back completely empty (0 rows), confirming no crossover with the first org's 15 seeded assets and 6 users. Registered an asset in the new org and got `AF-0001` independently of the first org's own `AF-0001`.

## What's NOT done — still cross-tenant

These routes query `Allocation`, `Booking`, `TransferRequest`, `MaintenanceRequest`, `AuditCycle`/`AuditItem`, `MarketplaceListing`, `ActivityLog`, `Notification`, `LedgerEntry`, `OffboardingCase` **without any organization filter**. In a real second-tenant scenario, they currently return or act on data across every organization on the instance:

- `/api/allocations`, `/api/allocations/check`, `/api/allocations/[id]/return`
- `/api/bookings`, `/api/bookings/check`, `/api/bookings/bundle`, `/api/bookings/[id]/cancel`
- `/api/transfers`, `/api/transfers/[id]`
- `/api/maintenance`, `/api/maintenance/[id]`
- `/api/audits`, `/api/audits/[id]/*`, `/api/audits/my-assignments`
- `/api/marketplace`, `/api/marketplace/[id]`
- `/api/activity`
- `/api/notifications` (scoped by `userId` already, which is *effectively* org-safe since a user only belongs to one org — lower priority)
- `/api/reports`, `/api/reports/forecast`
- `/api/ledger`, `/api/ledger/verify`
- `/api/offboarding`, `/api/offboarding/[id]`
- `/api/ai/search`, `/api/ai/*` (damage assessment, audit report, predict-maintenance)

**The fix pattern is established** — the routes above already show it: add `organizationId: user.organizationId` to top-level `where` clauses on `Asset`/`Department`/`User`/`AssetCategory` directly, or `asset: { organizationId: user.organizationId }` / `user: { organizationId: user.organizationId }` as a relation filter for models that don't carry `organizationId` themselves (`Allocation`, `Booking`, `TransferRequest`, `MaintenanceRequest`, `LedgerEntry`, etc.). Applying it to the remaining ~20 routes is mechanical but must be done individually and verified — do not treat multi-tenancy as complete until this list is empty.

## Also not done

- No UI for switching/selecting an organization (single-org-per-account only; no "invite a teammate" flow beyond sharing the `orgSlug`).
- No per-organization billing/plan concept.
- `resetToken`/`resetTokenExpiry` on `User` are global-unique-safe as-is (token itself is the lookup key, not scoped, which is fine — a reset token is single-use and unguessable).
