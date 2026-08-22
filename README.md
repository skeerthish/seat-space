# SeatSpace

SeatSpace is a full-stack workplace seat-booking application for The University of Western Australia. UWA users can see live date-and-time availability on the supplied Level 2 plan, reserve a seat, manage bookings, find colleagues, view analytics, and report maintenance issues. Workplace managers can manage seats, attendance outcomes and maintenance, while administrators can also book for employees, manage roles, change booking policy, export the booking ledger, and inspect an immutable audit trail.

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

Local Admin sign-in is available only when `ENABLE_DEV_AUTH=true` and the request hostname is localhost. It is never exposed on the public deployment.

Microsoft Entra and SAML SSO are both implemented as concurrent UWA sign-in methods. They remain unavailable until their server-side credentials are configured; secrets and identity-provider metadata are never bundled into the browser or repository. See [Production identity configuration](#production-identity-configuration).

## Commands

```bash
npm run dev          # local development server
npm run typecheck    # strict TypeScript validation
npm run test:unit    # booking-policy and analytics tests
npm test             # typecheck, production build and all tests
npm run build        # production worker build
npm run start        # run the production build locally
```

## Data and booking integrity

- The schema contains organisations, locations, buildings, floors, zones, seats, amenities, users, teams, roles, identities, opaque sessions, login transactions, policies, bookings, hourly booking locks, seat blocks, maintenance reports, favourites, notifications, rate limits and audit events.
- Each booking expands to hourly lock rows. Unique database constraints protect both `(seat, date, hour)` and `(employee, date, hour)`.
- D1 batches make the booking plus its lock rows, notification and audit event atomic.
- Server routes re-check identity, role, office hours, booking window, seat state, blocks and active-booking limits. UI state is never treated as authorisation.
- Analytics are visible to every signed-in UWA user and calculated from the trailing 90-day booking ledger. Elapsed reservations complete automatically; workplace managers can record or correct no-shows so attendance, cancellation and utilisation metrics remain meaningful.
- Employee-level CSV export remains restricted to workplace managers and administrators.
- Cancellation claims, seat-block days and maintenance resolutions use unique database records to make repeat or concurrent mutations idempotent.

## Production identity configuration

Configure these as hosted secrets or environment variables, never committed files:

- Microsoft: `MICROSOFT_TENANT_ID` (the tenant GUID), `MICROSOFT_CLIENT_ID`, and `MICROSOFT_CLIENT_SECRET`.
- SAML: `SAML_ENTITY_ID`, `SAML_METADATA_URL`, and optionally `SAML_PRIVATE_KEY` when signed authentication requests are required.
- Access control: `UWA_ALLOWED_EMAIL_DOMAINS` (for example `uwa.edu.au`) and `SEATSPACE_ADMIN_EMAILS`.

Register `https://<public-host>/api/auth/microsoft/callback` as the Microsoft redirect URI. Configure the SAML assertion consumer service as `https://<public-host>/api/auth/saml/callback`; service-provider metadata is available at `https://<public-host>/api/auth/saml/metadata` after SAML settings are loaded.

Deployment readiness is available at `GET /api/health`. It returns `200` only when the Level 2 workspace and all 144 seats are present.

## Project map

- `app/seat-space-app.tsx` — responsive employee and administrator experience
- `app/api` — protected booking, action, bootstrap, auth and export routes
- `db/schema.ts` — canonical relational schema
- `drizzle` — reviewed, deployable SQL migrations
- `lib/database.ts` — D1 initialisation, safe compatibility migrations and clean UWA workspace data
- `lib/sso.ts` — Microsoft OIDC/PKCE and signed SAML authentication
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
