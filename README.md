# SeatSpace

SeatSpace is a full-stack workplace seat-booking application for The University of Western Australia. UWA users can see live date-and-time availability on the supplied Level 3 plan, reserve a seat, manage bookings, find colleagues, view analytics, and report maintenance issues. Administrators can also book for employees, manage seats and roles, change booking policy, export analytics, and inspect an immutable audit trail.

## Run locally

Requirements: Node.js 22.13 or newer.

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`. The local D1-compatible database is created on first use with the UWA workspace, seat inventory, and one Admin account. It starts with no employees, bookings, maintenance records, or generated analytics activity.

Development accounts:

| Access | Account | Purpose |
|---|---|---|
| Administrator | Admin | Local configuration and directory setup |

Microsoft Entra and SAML SSO are presented as concurrent UWA sign-in methods. Both are integration-ready rather than connected in local mode because real tenant credentials and identity-provider metadata are never bundled into the browser or repository.

## Commands

```bash
npm run dev          # local development server
npm run typecheck    # strict TypeScript validation
npm run test:unit    # booking-policy and analytics tests
npm test             # typecheck, production build and all tests
npm run build        # production worker build
npm run start        # run the production build locally
npm run db:generate  # generate a migration from db/schema.ts
```

## Data and booking integrity

- The schema contains organisations, locations, buildings, floors, zones, seats, amenities, users, teams, roles, identities, policies, bookings, hourly booking locks, seat blocks, maintenance reports, favourites, notifications and audit events.
- Each booking expands to hourly lock rows. Unique database constraints protect both `(seat, date, hour)` and `(employee, date, hour)`.
- D1 batches make the booking plus its lock rows, notification and audit event atomic.
- Server routes re-check identity, role, office hours, booking window, seat state, blocks and active-booking limits. UI state is never treated as authorisation.
- Analytics are calculated from booking rows in the database and CSV export is generated from the same ledger.

## Project map

- `app/seat-space-app.tsx` — responsive employee and administrator experience
- `app/api` — protected booking, action, bootstrap, auth and export routes
- `db/schema.ts` — canonical relational schema
- `drizzle` — generated SQL migrations
- `lib/database.ts` — local D1 initialisation and clean UWA workspace data
- `lib/booking-rules.mjs` — tested policy and hourly-lock rules
- `lib/analytics.mjs` — tested analytics calculations
- `lib/adapters/contracts.ts` — identity, directory, notification, analytics and session boundaries
- `docs/ARCHITECTURE.md` — runtime, security and data-flow design
- `docs/ENTERPRISE_MIGRATION.md` — Entra, SAML, Graph and PostgreSQL migration path

## Docker

```bash
docker compose up --build
```

The container exposes the application on port 3000 and keeps its local runtime state in the mounted `.wrangler` volume.
