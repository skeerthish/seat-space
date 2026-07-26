# SeatSpace architecture

## Runtime shape

SeatSpace is a strict TypeScript React application compiled by Vinext into a Cloudflare-compatible ESM worker. Pages are client-interactive, while identity, booking validation, persistence, analytics export and role checks run in server route handlers.

```text
Browser UI
  ├─ development sign-in / secure cookie
  ├─ availability bootstrap (date + time)
  └─ booking and administration commands
           │
           ▼
Protected route handlers
  ├─ origin and session checks
  ├─ central role checks
  ├─ Zod request validation
  ├─ policy validation
  └─ atomic D1 statements
           │
           ▼
D1 / SQLite-compatible relational ledger
  ├─ bookings + unique hourly locks
  ├─ floor coordinates and equipment
  ├─ identity/directory records
  ├─ notifications
  └─ immutable audit events
```

## Floor-plan model

The supplied 1808×860 top-down plan is stored as the floor asset. Every marker comes from a `seats` row with normalised `x` and `y` coordinates; the application never hard-codes marker elements into the page. Date/time changes reload overlapping bookings and blocks from the server, then derive each marker state.

## Booking transaction

1. Authenticate the actor from the HttpOnly session cookie.
2. Authorise self-service or administrator-on-behalf access.
3. Validate the request body, employee state, policy, date, office hours, seat state and blocks.
4. Insert one booking and one lock row for each occupied hour in a D1 atomic batch.
5. Insert the recipient notification and audit event in the same batch.
6. Convert unique constraint failures into a safe 409 conflict.

The lock table has unique constraints for both seat-time and employee-time. That makes concurrent requests safe even if both pass an earlier availability read.

## Security controls

- HttpOnly, SameSite=Lax, path-scoped session cookies; Secure is added in production.
- Same-origin enforcement for writes.
- Zod validation and bound prepared statements for every user-controlled mutation.
- Server-side role checks for booking-on-behalf, employee roles, policies and workplace operations.
- Output is rendered through React; raw HTML from users is never inserted.
- Safe error messages and no secret material in client bundles.
- Audit events include actor, affected user, entity, before/after values and reason where relevant.
- Disabled accounts are rejected on every authenticated request.

Production should add rate limiting at the edge, a cryptographically opaque server-side session store, organisation allow-listing, central log export and managed secret rotation.

## Accessibility and responsive behaviour

The app uses semantic headings, labels, tables, visible focus rings, status text in addition to colour, keyboard map pan/zoom, touch scrolling, reduced-motion handling, accessible chart data tables and responsive desktop/tablet/mobile layouts. Dialogs identify themselves with `role=dialog` and focus their close control on open.

## Adapter boundaries

`lib/adapters/contracts.ts` is the stable boundary for authentication, directory lookup/sync, notifications, analytics and sessions. Local route implementations can be replaced one adapter at a time. Booking policy and integrity remain within the SeatSpace domain and do not move into an identity or directory provider.
