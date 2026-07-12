# API Reference

All routes require the `assetflow_token` httpOnly cookie (set by login/signup) unless noted.
Role guards are enforced server-side via `requireUser([...roles])`.

## Auth
| Method | Route | Access | Notes |
|---|---|---|---|
| POST | `/api/auth/signup` | public | `{name,email,password}` — always creates EMPLOYEE |
| POST | `/api/auth/login` | public | `{email,password}` → sets JWT cookie |
| POST | `/api/auth/logout` | any | clears cookie |
| GET | `/api/auth/me` | any | current user (role refreshed from DB) |

## Organization
| Method | Route | Access |
|---|---|---|
| GET/POST | `/api/org/departments` | GET: all · POST: Admin |
| PATCH | `/api/org/departments/:id` | Admin (rename, head, status) |
| GET/POST | `/api/org/categories` | GET: all · POST: Admin |
| GET | `/api/org/employees` | all |
| PATCH | `/api/org/employees/:id` | Admin — promote role / assign department / deactivate |

## Assets
| Method | Route | Access | Notes |
|---|---|---|---|
| GET | `/api/assets` | all | filters: `q, status, categoryId, departmentId, bookable` |
| POST | `/api/assets` | Admin, Asset Manager | tag auto-generated `AF-0001…` |
| GET | `/api/assets/:id` | all | asset + **Digital Twin** (combined timeline, predictive alerts, custody) |
| PATCH | `/api/assets/:id` | Admin, Asset Manager | |

## Allocation & Transfer
| Method | Route | Access | Notes |
|---|---|---|---|
| GET | `/api/allocations?active=true` | all | |
| POST | `/api/allocations` | Admin, Manager, DeptHead | **409** with `{heldBy, action:"TRANSFER_REQUEST"}` if not AVAILABLE |
| GET | `/api/allocations/check?assetId=` | all | predictive pre-submit conflict check |
| POST | `/api/allocations/:id/return` | Admin, Manager | asset → AVAILABLE, captures conditionIn |
| GET/POST | `/api/transfers` | all | POST creates PENDING request, notifies holder |
| PATCH | `/api/transfers/:id` | Admin, Manager, DeptHead | `{action:"APPROVED"|"REJECTED"}` — approval re-allocates |

## Bookings
| Method | Route | Access | Notes |
|---|---|---|---|
| GET | `/api/bookings?assetId=` | all | |
| POST | `/api/bookings` | all | **409** with `{conflicts, nextAvailable}` on overlap |
| POST | `/api/bookings/:id/cancel` | owner or Admin/Manager | |

## Maintenance
| Method | Route | Access | Notes |
|---|---|---|---|
| GET/POST | `/api/maintenance` | all | POST runs **AI triage** (`photoBase64` optional) |
| PATCH | `/api/maintenance/:id` | Admin, Manager | `{action: approve|reject|assign|start|resolve}` — approve flips asset to UNDER_MAINTENANCE, resolve back to AVAILABLE |

## Audits
| Method | Route | Access | Notes |
|---|---|---|---|
| GET/POST | `/api/audits` | GET: all · POST: Admin/Manager | POST takes `assetIds[]` |
| PATCH | `/api/audits/:id/items/:itemId` | auditors + Admin/Manager | `{finding: VERIFIED|MISSING|DAMAGED}` |
| POST | `/api/audits/:id/close` | Admin, Manager | MISSING→LOST, DAMAGED→discrepancy++, generates **AI summary** |

## Intelligence & Reporting
| Method | Route | Notes |
|---|---|---|
| POST | `/api/ai/search` | `{query}` natural language → filters → matching assets |
| GET | `/api/dashboard/kpis` | role-scoped (org / department / personal) |
| GET | `/api/dashboard/alerts` | overdue returns + pending approvals |
| GET | `/api/reports` | status donut, trends, maintenance by category, retirement candidates |
| GET/PATCH | `/api/notifications` | GET list · PATCH marks all read |
| GET | `/api/activity` | org-wide for managers, personal for employees |
