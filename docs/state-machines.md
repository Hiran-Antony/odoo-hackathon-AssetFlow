# State Machines

## Asset lifecycle
```
AVAILABLE ─allocate→ ALLOCATED ─return/transfer-approve→ (AVAILABLE | ALLOCATED to new holder)
AVAILABLE ─maintenance approve→ UNDER_MAINTENANCE ─resolve→ AVAILABLE
audit MISSING on close → LOST
manual → RETIRED → DISPOSED
```
Statuses: AVAILABLE, ALLOCATED, RESERVED, UNDER_MAINTENANCE, LOST, RETIRED, DISPOSED.

## Allocation
`ACTIVE → RETURNED` (return) · `ACTIVE → TRANSFERRED` (transfer approved) · overdue is derived (`expectedReturn < now` while ACTIVE).

## Transfer request
```
PENDING ─approve→ APPROVED   (old allocation → TRANSFERRED, new allocation created, asset stays ALLOCATED)
PENDING ─reject→  REJECTED
```
Guards: asset must have an active holder; requester ≠ holder; one PENDING request per asset+requester.

## Booking
`UPCOMING → ONGOING → COMPLETED` (time-derived) · any → `CANCELLED`.
Overlap rule (pure date logic, no AI): `startTime < newEnd AND endTime > newStart` among non-cancelled/completed bookings → 409 + computed next free slot of the same duration.

## Maintenance request
```
PENDING ─approve→ APPROVED ─assign/start→ IN_PROGRESS ─resolve→ RESOLVED
PENDING ─reject→ REJECTED
```
Side effects: approve → asset UNDER_MAINTENANCE; resolve → asset AVAILABLE + condition reset.

## Audit cycle
```
OPEN ─first finding marked→ IN_PROGRESS ─close→ CLOSED
```
On close: MISSING → asset LOST + discrepancy++; DAMAGED → discrepancy++ + condition "Needs Repair"; AI summary generated; assets with discrepancyCount ≥ 2 surface a retirement recommendation everywhere (twin alerts, audit badge, reports).
