# Enterprise migration guide

SeatSpace’s local mode is a replaceable demonstration environment. The UI, booking domain, floor-plan model and permission rules remain in place during enterprise migration.

## 1. Microsoft Entra ID (OIDC) and SAML SSO

Replace the development login route with provider-specific `AuthenticationAdapter` implementations and keep both UWA sign-in choices enabled. The Microsoft path uses the Microsoft identity platform authorisation-code flow with PKCE. Keep the client secret server-only. Validate issuer, tenant, audience, nonce and state, then map the provider subject into `authentication_identities`. Use Entra object IDs as immutable subjects; do not key users by mutable email addresses.

Map approved Entra groups to SeatSpace roles on the server. Keep SeatSpace permissions central so a hidden navigation item is never the security boundary. Replace the local cookie value with an opaque, rotated session ID stored by a production `SessionStore`.

### SAML 2.0

Add a SAML implementation behind the same authentication contract. Validate signed assertions, audience, recipient, `InResponseTo`, clock skew and replay. Map NameID plus IdP entity ID to an authentication identity. SAML and Entra identities may coexist for the same SeatSpace user; enabling one provider must not disable or hide the other.

## 2. Organisation directory and Microsoft Graph

Implement `DirectoryAdapter` with Microsoft Graph or the HR directory API. A scheduled sync should upsert departments, teams, employee profiles and account state, archive records that leave scope, and preserve SeatSpace booking history. Directory sync must never delete audit or booking records.

Recommended ownership:

- Directory: name, email, manager, department, team and employment status.
- Entra groups: administrator/workplace-manager assignments.
- SeatSpace: privacy preference, favourites, bookings, maintenance and floor-specific policy.

## 3. PostgreSQL

Translate the Drizzle SQLite schema to PostgreSQL types, then provide a PostgreSQL booking repository behind the service boundary. Preserve the hourly-lock uniqueness constraints and use a serialisable transaction or transaction-scoped advisory lock for booking writes. Migrate in this order: reference data, directory users, seats/coordinates, policies, bookings, locks, notifications and audit records.

Verify row counts, foreign keys, booking/lock parity, overlapping-booking scans and analytics totals before switching traffic. Run the local and PostgreSQL repositories in shadow-read mode before cutover.

## 4. Notifications

Replace the local notification implementation with a fan-out adapter. Keep the in-app row as the delivery source of truth, then enqueue email, Teams, Slack or SMS delivery with the notification ID as the idempotency key. Provider failures must not roll back a successful seat reservation; retry them asynchronously.

## 5. Multi-tenancy

Add `organisation_id` to every tenant-owned table that does not already inherit it directly, include it in all unique indexes, and derive tenant context from the authenticated identity on the server. Never accept organisation identity from a client-supplied request body. Apply tenant-scoped database policies or repository guards to every read and write.

## Cutover checklist

- Production OIDC and SAML metadata and redirect URIs approved, with both sign-in paths enabled.
- Entra groups mapped and least-privilege role tests passing.
- Secrets loaded only through hosted secret management.
- PostgreSQL concurrency, rollback and restore tests passing.
- Graph/HR sync dry-run reviewed by People Operations.
- Edge rate limits, CSP, security headers and central logs enabled.
- Audit retention and privacy policy approved.
- Employee, administrator and workplace-manager end-to-end suites pass against production adapters.
