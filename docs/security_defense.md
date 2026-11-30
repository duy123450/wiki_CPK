# Wiki CPK Security Architecture and Defense

## Review Scope and Status Language

This document combines the earlier security overview and architecture audit. Current implementation statements were rechecked against the source, configuration, and tests in the repository on 2026-12-01. This was static inspection only: no production service, secret value, live deployment, or attack traffic was accessed. Test files were inspected but no security test suite was run for this documentation update.

The earlier architecture audit reviewed snapshot `bf66c28` from 2026-11-25. Findings from that snapshot are retained below as historical context and are not treated as current where the code has since changed.

Status labels distinguish **implemented**, **partial**, **planned**, **removed**, and **unverified** controls. A control present in source does not establish that production infrastructure is configured to use it.

## 1. Executive Summary

The current source implements conventional application controls including Argon2 password hashing, HS256 JWT verification, Redis-backed token revocation, an HttpOnly refresh cookie, OAuth state handling, double-submit CSRF checks, configured CORS and Helmet middleware, request-size limits, rate limiting, and authenticated admin cache invalidation. The optional MTD admin route is now mounted behind authentication and admin-role authorization, and the decoy paths no longer use a broad `/api/v1/admin` prefix mount. The current tests include admin-route and perimeter resource-bound coverage.

Important limitations remain:

1. **The Admin UI does not supply an MTD token.** The server requires one when `ADMIN_SECRET_PEPPER` enables MTD, but `AdminPage` calls the cache-clear helper with `null`. The UI operation therefore works only when MTD is disabled unless a token is supplied through some other mechanism.
2. **Refresh tokens are not rotated.** Refresh returns a new access token while continuing to accept the same stored refresh JWT until expiry, logout, or replacement by another token issuance. The token is stored as a value in MongoDB.
3. **Perimeter state is process-local and IP-wide.** Trap and registry capacity are bounded, but a strike affects subsequent requests from that IP on that process. Shared NAT addresses can include unrelated users, and strikes are not shared across instances.
4. **Proxy-derived client IP depends on deployment topology.** Express trusts one proxy hop. This must match the real ingress and direct-access policy for IP-based controls to behave as intended.
5. **The security boundary is not wholly established by repository files.** TLS termination, network restrictions, managed secret storage, production log retention, and deployed headers/rate controls require deployment evidence that is not present here.
6. **Security testing is selective.** Tests cover a number of middleware and admin-perimeter cases, but do not prove production proxy configuration, browser behavior, load capacity, or penetration resistance.

### Current Findings

| # | Severity | Confidence | Current finding | Evidence / condition |
|---|---|---:|---|---|
| 1 | Medium | 10/10 | Admin cache-clear UI does not provide the optional MTD route token. | `client/src/pages/AdminPage.jsx` calls `clearServerCache(null)`; `server/modules/admin/admin.route.js` requires a token when MTD is enabled. |
| 2 | Medium | 9/10 | Refresh tokens are reusable and are not rotated during refresh. | `server/modules/auth/auth.service.js` validates the stored token and returns a new access token only. |
| 3 | Medium | 9/10 | Perimeter strike state is process-local and IP-wide. | `server/modules/adminPerimeter/adminPerimeter.js` stores strikes in a local `Map`; `frontGateFilter` blocks that IP for later requests handled by the process. |
| 4 | Medium, deployment-dependent | 7/10 | IP-based security controls rely on `trust proxy = 1` matching the actual ingress. | `server/server.js` configures one trusted hop; the live proxy chain is not verified here. |
| 5 | Low | 8/10 | Some generic errors expose underlying messages, and CastError responses include the submitted value. | `server/middleware/error-handler.js` uses `err.message` for generic errors and includes `err.value` for CastErrors. |
| 6 | Low / configuration concern | 8/10 | `SESSION_SECRET` is required by environment validation, but OAuth sessions use `JWT_REFRESH_SECRET`. | `server/config/env.config.js` and `server/modules/auth/auth.route.js`; whether a distinct secret is operationally required is a design decision. |
| 7 | Unverified | 10/10 | Production origin, TLS, proxy, database, Redis, and log controls cannot be confirmed from source. | No live deployment was inspected; repository configuration is incomplete for proving these properties. |

These are source-based findings, not claims that a production system is exploitable. Confidence rates confidence in the described source behavior, not exploitability.

## 2. Historical Findings and Status Changes

The earlier security review and architecture audit reviewed `bf66c28` on 2026-11-25. This table records how their notable findings compare with the current source:

| Historical finding | Status after current-source check |
|---|---|
| The `/api/v1/admin` honeypot prefix captured the dynamic Admin route before it could be reached. | **Resolved in current source.** `server.js` mounts `app.all(HONEYPOT_PATHS, tarpitTrap)` and then mounts the Admin router. The decoy list includes the bare `/api/v1/admin` path; the current tests verify valid MTD admin requests and ordinary route reachability. |
| Tarpit concurrency and strike-registry size were unbounded. | **Resolved in part.** Current source caps active traps at 100 and strike entries at 10,000, expires strikes after 24 hours, performs 256-entry cleanup batches each second, and limits an individual trap hold to 55 seconds. Process-local state and IP-wide blocking remain. |
| MTD routing and tarpit behavior lacked direct tests. | **Changed.** `admin.test.js` tests MTD validation, auth/RBAC, route reachability, and decoys; `admin-perimeter-resource-bounds.test.js` tests capacity, cleanup, and trap lifecycle. These are integration/unit-style checks, not load or penetration tests. |
| The client did not bootstrap or send a CSRF token. | **Updated in current source.** The client enables Axios XSRF-cookie/header handling; registration, login, and community-rating writes explicitly bootstrap the cookie, while the server issues it on API responses. The tracked Vercel rewrites proxy API paths through the frontend origin. Browser behavior and other deployment topologies remain unverified. |
| Refresh tokens were not rotated. | **Still current.** The refresh service issues a new access token but does not replace the refresh token. |
| Proxy trust was fixed at one hop. | **Still current and deployment-dependent.** No production ingress configuration was inspected. |
| The general limiter was documented as 300 requests per 15 minutes. | **Corrected here.** Current `rate-limiter.js` sets 1,000 per IP per 15 minutes. |
| Claims about Sentry, CI security gates, automatic dependency remediation, and a June 2026 CVE report. | **Not evidenced as implemented.** No matching tracked CI workflow, Sentry configuration, or referenced report was found in the repository. They are not described below as active controls. |

## 3. Security Architecture Inventory

| Mechanism | Current status | Assessment |
|---|---|---|
| Password authentication | **Implemented** | Argon2 hash/verify; registration and login validation; five failed auth requests per IP per 15 minutes outside tests. Password minimum is six characters. |
| Access JWT | **Implemented** | HS256 verification allowlist; `jti`; default 15-minute lifetime; Redis blacklist lookup. |
| Refresh JWT | **Partial** | HttpOnly cookie and stored-token equality check; no refresh-time rotation. |
| Redis token revocation | **Implemented with failure considerations** | Required auth checks `blacklist:<jti>`; Redis errors in required auth are handled as unauthenticated. Other Redis-backed middleware has its own behavior. |
| OAuth | **Implemented with provider configuration dependency** | Google, X, Discord, and GitHub routes/strategies use OAuth state; X also enables PKCE. Provider credentials are optional. Provider email verification is not independently checked by the local account-linking code. |
| CSRF | **Implemented in source; topology-sensitive** | Double-submit cookie/header check; client token bootstrap for registration, login, and community-rating writes, plus Axios XSRF header handling. Cross-origin deployment outside the tracked Vercel rewrite path has not been runtime-verified. |
| RBAC | **Implemented on current Admin API** | Admin router requires authentication and the `admin` role. Generic role middleware is available. The Admin UI additionally has a client-side route guard, which is not a substitute for server authorization. |
| Optional MTD | **Implemented, optional, and not wired into the Admin UI** | HMAC-SHA256 token over a 60-second epoch; validation accepts previous/current/next windows. MTD adds a route gate after authentication/RBAC. The Admin UI currently supplies `null`, so the cache-clear action cannot use an enabled MTD route. |
| Honeypot and tarpit | **Implemented with bounded resource use** | Exact decoy paths; up to 100 active traps, 10,000 strike entries, 24-hour strike lifetime, 256-entry cleanup batch, and 55-second maximum hold. Strikes are process-local and apply by resolved IP. |
| CORS and Helmet | **Implemented on the API** | Exact configured frontend origin in production; selected localhost origins in development; credentialed CORS; Helmet HSTS, CSP, and frame denial. This does not establish headers served by the frontend host or prove TLS termination. |
| Global/auth/per-route rate limiting | **Implemented, with different failure behavior** | Global Redis-backed limit is 1,000/IP/15 minutes; auth limit is five failed requests/IP/15 minutes outside tests; route-specific Redis leaky buckets are used by selected APIs. Leaky-bucket Redis errors fail open. |
| Input validation | **Partial** | Zod validation is mounted on selected routes. The shared middleware parses request pieces but discards the parsed result; it does not globally replace `req` data or sanitize Mongo operators. |
| Avatar upload checks | **Partial** | Authenticated upload, 5 MB cap, MIME and extension allowlists, Cloudinary storage. File signatures are not checked; local allowlists and Cloudinary formats differ for WebP. |
| Security logging | **Implemented locally** | Structured security events go to console outside production and append to `server/logs/security.log` in production. Rotation, retention, remote alerting, and production access controls are not established in tracked source. |
| Browser DevTools deterrence | **Implemented as deterrence, not a security boundary** | App enables selected key/context-menu, resize, console, selection, and drag restrictions in production for non-admin users. Timing detection is disabled in `App.jsx`; getter detection is combined with console suppression. Source and API data remain accessible to users controlling their browser. |
| Deployment controls | **Unverified** | Vercel API rewrites are tracked; backend network policy, TLS termination, production proxy chain, secret manager, and centralized log controls are not established by tracked deployment files. |

## 4. Authentication, Tokens, and Sessions

### Passwords and Access Tokens

The user model hashes passwords with Argon2 before save and verifies them at login (`server/modules/auth/user.model.js`). Test mode lowers the Argon2 cost; production uses package defaults, and no explicit production work factors are configured in this repository. Registration currently enforces a six-character minimum; no MFA, email-verification flow, or account-recovery route was found in the active auth router.

Access JWTs contain a user ID, username, role, and random `jti`. Verification restricts accepted JWT algorithms to HS256 (`server/utils/security.js`). Required auth checks the `jti` in Redis before attaching claims to `req.user`; it does not reload the user role from MongoDB on every request. Role changes therefore do not update an already-issued token unless it is revoked or expires.

The primary client access token is held in module memory (`client/src/services/tokenStore.js`), not in localStorage/sessionStorage. The Axios response interceptor attempts one refresh on 401. This does not prove that no legacy helper reads localStorage; review each helper separately before treating it as the primary token store.

### Refresh Cookie and Refresh Lifecycle

The refresh cookie is HttpOnly, has a 30-day max age, uses `SameSite=Lax` in development and `SameSite=None; Secure` in production, and is scoped to `/api/v1/wiki/auth` (`server/config/cookie.js`). The service stores the refresh JWT value on the user record. Refresh verifies the JWT, checks the Redis blacklist, requires that the exact token still matches the stored value, and returns a new access token. It does **not** rotate or replace the refresh JWT. A later token issuance for the account replaces its stored refresh token.

Logout blacklists the access token JTI and revokes a matching stored refresh token, including its remaining lifetime in Redis. The current integration tests cover revocation and failure cases, but do not establish refresh rotation because it is not implemented.

### OAuth and Session Configuration

OAuth routes exist for Google, X, Discord, and GitHub. Provider strategy configuration is conditional on credentials; OAuth sessions are mounted only on provider route prefixes. The session cookie is HttpOnly, Secure in production, SameSite Lax, and has a 10-minute max age. Passport state is enabled for these strategies, with PKCE configured for X. Current tests mock provider exchanges and do not prove production provider setup or provider-specific email verification.

`SESSION_SECRET` is required and validated by `server/config/env.config.js`, but `server/modules/auth/auth.route.js` configures `express-session` using `JWT_REFRESH_SECRET`. This is a source-level configuration discrepancy; this document does not assert that it has caused a production compromise.

## 5. CSRF, CORS, and HTTP Security Headers

`server/middleware/csrf.js` issues a random `XSRF-TOKEN` cookie and requires an equal `X-CSRF-Token` or `X-XSRF-TOKEN` header for unsafe methods, except in test mode unless explicitly enforced. The browser API client configures `withCredentials`, `withXSRFToken`, the cookie name, and the header name. Registration, login, and community-rating writes call `/api/v1/wiki/csrf-token` when the readable cookie is absent. Other authenticated writes rely on the cookie having been set by an earlier API response; session restoration first requests the current user, which also passes through the global CSRF-cookie middleware. The tracked Vercel rewrite keeps API requests on the frontend origin. This behavior has not been verified in a real browser or alternate deployment topology.

In the tracked production client configuration, `client/src/services/api.js` uses a relative `/api/v1/wiki` base URL and `client/vercel.json` rewrites API routes to the backend. This is intended to keep browser API calls on the frontend origin while proxying them. A deployment that changes this to a separate, inaccessible cookie origin needs a browser-level check of token bootstrap and header delivery. Static inspection is not proof of production behavior.

The server allows the configured `FRONTEND_URL` in production and selected localhost origins in development, with credentials enabled. Requests without an `Origin` are permitted by the CORS callback; CORS is not authentication.

Helmet is configured in `server/server.js` for one-year HSTS, `includeSubDomains`, preload, a nonce-based API CSP, and frame denial. These are Express API response headers. They do not configure TLS termination, force an HTTP-to-HTTPS redirect, or prove that separately served frontend assets receive the same headers.

## 6. Admin API, MTD, and Honeypot Perimeter

### Admin Route and Authorization

`server/modules/admin/admin.route.js` applies `authenticateUser` and `authorizeRoles(ROLES.ADMIN)` before Admin operations. The active operation is `POST /api/v1/admin/soundtrack/cache/clear` when MTD is disabled, or `POST /api/v1/admin/<token>/soundtrack/cache/clear` when MTD is enabled. A configured `ADMIN_SECRET_PEPPER` must be at least 32 characters. When unset, MTD is disabled; authentication and Admin RBAC remain required.

The route-order issue reported against snapshot `bf66c28` is no longer present: `server.js` mounts exact honeypot paths with `app.all(...)`, then mounts the Admin router. The bare `/api/v1/admin` is a decoy, not a prefix catch-all. `server/tests/integration/admin.test.js` covers the valid token path, role checks, missing-token behavior, unknown routes, and decoys.

**Admin UI integration limitation:** `client/src/pages/AdminPage.jsx` invokes `clearServerCache(null)`. `client/src/hooks/useRefreshData.js` correctly accepts a token argument, but the page does not provide one. Therefore the Admin cache-clear button is incompatible with MTD-enabled server configuration unless another mechanism supplies the active token. No token-distribution flow is documented or present in the inspected UI.

### MTD Token and Perimeter State

The token is HMAC-SHA256 over the current 60-second time-window index. Validation compares previous, current, and next windows using a constant-time byte comparison. The token is deterministic for the pepper and time window; it is not a user identity or replacement for auth/RBAC.

The current perimeter implementation has these limits:

| Control | Current value | Notes |
|---|---:|---|
| Active traps | 100 | New traps are rejected with 404 after capacity is reached. |
| Strike registry | 10,000 entries | Registry-capacity rejection does not add a new strike entry. |
| Strike lifetime | 24 hours | Active traps are retained until finalization. |
| Cleanup cadence/batch | 1 second / 256 entries | Bounded cleanup rotates retained entries for later examination. |
| Maximum trap hold | 55 seconds | Client/socket/response termination also releases the reservation. |
| Log suppression interval | 60 seconds | Summaries are emitted during cleanup or expiry; event-loop delays can defer them. |

An active-trap-cap rejection can create a non-active strike entry for that IP; a registry-capacity rejection does not. Strike state is a process-local `Map`, is not shared across instances, and is lost on restart. A strike is associated with the resolved IP, so users behind a shared NAT can affect one another on that process. The configured proxy trust determines how that IP is resolved.

The server logs MTD enabled/disabled status at startup. No token-distribution or route-discovery interface is present in the Admin UI. The route token is a bearer-like secret while valid and should not be exposed in logs or support material.

### Honeypot and Tarpit

`HONEYPOT_PATHS` lists exact scanner/decoy paths (including the bare `/api/v1/admin`). A decoy request or invalid MTD token may reserve a bounded trap slot, add an IP strike, and hold the request for randomized 2–5 second drips up to 55 seconds. Subsequent requests from that IP can have their socket destroyed before normal response middleware. The code also cleans up on request abort, socket/response close, response finish, and errors.

The current implementation is bounded in source and has dedicated resource-bound tests. The bounds are application defaults, not measured deployment capacity or a guarantee against load-related service impact.

## 7. API Hardening and Data Handling

### Middleware Order

The current request pipeline in `server/server.js` is:

1. Process-local strike front gate.
2. Per-request CSP nonce.
3. Helmet.
4. `trust proxy = 1` and Redis-backed global rate limiter.
5. JSON body parser with a 10 KB limit and cookie parser.
6. CORS, CSRF cookie generation/validation, and the CSRF bootstrap route.
7. Passport initialization.
8. Exact honeypot routes.
9. Admin, wiki, soundtrack, character, auth, and legal routers.
10. Not-found and error handlers.

Route-specific authentication, validation, caching, and leaky-bucket middleware is registered in the individual route modules.

### Rate Limiting

`server/middleware/rate-limiter.js` sets a global limit of 1,000 requests per IP per 15 minutes and skips `/health`. The auth limiter permits five failed requests per IP per 15 minutes outside tests; successful requests are skipped. Both use a Redis store outside tests. Auth limiter maximum is 1,000 in test mode.

Selected character/wiki/legal routes use a Redis Lua leaky bucket with capacity 50 and leak rate 10 per second; soundtrack proxy routes use capacity 10 and leak rate 2 per second. The leaky-bucket middleware logs Redis errors and calls `next()`, so those route-specific limits fail open if Redis operations fail. Exact route coverage must be checked in each router.

### Validation, MongoDB Queries, and Uploads

Zod validation is mounted on selected auth, character, soundtrack, community-rating, and legal routes. The shared validator parses request body/query/params but discards the parsed result. Therefore do not describe the middleware as globally sanitizing or replacing request values. No global NoSQL sanitizer was found; application services should be assessed by the specific query construction they use.

Avatar upload routes require authentication and use a 5 MB Multer limit, MIME-type and filename-extension checks, and Cloudinary storage. No file-signature validation was found. The local allowlists include WebP while the configured Cloudinary allowed formats do not.

### Errors, Logging, Cache, and Sockets

The error handler returns an error message for generic errors; Mongoose CastErrors include the supplied value. Consider error text in context before assuming it is safe for clients.

`server/utils/logger.js` writes structured security events to console outside production and appends to a local file in production. Log rotation, retention, centralized monitoring, alerts, and production file permissions are not specified by tracked source. MTD route tokens should be treated as sensitive if they appear in request paths or diagnostics.

Redis cache middleware is applied to selected GET routes. It bypasses caching in tests and when Redis is not ready; cache read/write errors are logged and request handling proceeds. Cache is a performance layer, not an authorization boundary. Socket.IO currently tracks connection counts; the connection handler has no authentication middleware, and no privileged socket event was found in the inspected server code.

## 8. Security Request-Flow Diagrams

### Current Express Request Chain

```mermaid
flowchart TD
  A[Incoming HTTP request] --> B{IP has active strike?}
  B -- yes --> C[Destroy socket]
  B -- no --> D[Create CSP nonce]
  D --> E[Helmet]
  E --> F[trust proxy = 1]
  F --> G[Global Redis rate limit]
  G --> H[10 KB JSON parser and cookie parser]
  H --> I[CORS]
  I --> J[Generate or validate CSRF]
  J --> K[Passport initialization]
  K --> L{Exact honeypot path?}
  L -- yes --> M[Bounded tarpit and IP strike]
  L -- no --> N[Registered API routers]
  N --> O[Admin authentication and admin role]
  O --> P{MTD enabled?}
  P -- yes --> Q[Validate token, then Admin operation]
  P -- no --> R[Admin operation]
  N --> S[Not-found and error handlers]
```

### Login, Refresh, and Logout

```mermaid
sequenceDiagram
  participant B as Browser
  participant API as Express API
  participant DB as MongoDB
  participant R as Redis
  B->>API: GET /api/v1/wiki/csrf-token if needed
  API-->>B: XSRF-TOKEN cookie
  B->>API: POST /auth/login with XSRF header
  API->>DB: Find user; verify Argon2 password
  API->>DB: Store refresh JWT
  API-->>B: Access JWT in response; refresh JWT as HttpOnly cookie
  B->>API: API request with Bearer access JWT
  API->>R: Check blacklist:<jti>
  API-->>B: Protected response
  B->>API: POST /auth/refresh with cookie and XSRF header
  API->>DB: Require stored refresh-token equality
  API-->>B: New access JWT; refresh JWT is not rotated
  B->>API: POST /auth/logout
  API->>R: Blacklist access and matching refresh JTIs
  API->>DB: Clear matching stored refresh JWT
  API-->>B: Clear refresh cookie
```

### Admin Cache-Clear Flow

```mermaid
sequenceDiagram
  participant UI as Admin UI
  participant API as Express API
  participant R as Redis
  UI->>API: POST /api/v1/admin/.../soundtrack/cache/clear
  API->>API: Authenticate access JWT
  API->>API: Require admin role
  opt MTD enabled
    API->>API: Validate rolling path token
  end
  API->>R: Invalidate soundtrack cache keys
  API-->>UI: 200 cache cleared
  Note over UI,API: Current AdminPage passes null for the MTD token, so the MTD-enabled path is not supplied by this UI.
```

## 9. Security Test Coverage

The following describes what current test files are intended to exercise, based on their names and assertions. No tests were run for this documentation update.

| Test file | Source-backed coverage |
|---|---|
| `server/tests/integration/admin.test.js` | MTD token validation, Admin authentication/RBAC, token redaction, valid/invalid paths, route reachability, and exact honeypot handling. |
| `server/tests/integration/admin-perimeter-resource-bounds.test.js` | Active trap and strike registry caps, cleanup rotation/expiry, terminal-event cleanup, max hold, and log suppression. |
| `server/tests/security/csrf-cors.test.js` | CSRF double-submit and basic CORS cases in an isolated Express harness; not a full browser/deployed-origin test. |
| `server/tests/integration/auth-extended.test.js` | Refresh/logout revocation and Redis failure cases; does not test refresh rotation. |
| `server/tests/integration/oauth-state.test.js` | OAuth state handling with mocked provider exchanges; does not prove production OAuth configuration. |
| `server/tests/integration/rate-limiting.test.js` | Auth/global limiter scenarios; verify its assertions against test-mode configuration before relying on its stated limits. |
| `server/tests/security/redos-nosql-fuzzing.test.js` | Fuzz/payload examples and selected route responses; local example sanitizers are not evidence of global application sanitization. |
| `server/tests/security/security-enhancements.test.js` | Selected timing-safe helper, logger, and security-related behavior; not a full MTD or production-header assessment. |
| `client/src/tests/services/api.test.js` | Mocked Axios request token attachment and refresh retry; does not prove real browser cookie or proxy behavior. |
| `client/src/tests/hooks/useRefreshData.test.jsx` | Client cache helper behavior, if assertions are maintained in the current test file; does not itself prove the AdminPage supplies an MTD token. |

Coverage gaps include production proxy trust, cross-instance strike sharing, real load capacity, actual frontend-to-backend CSRF behavior in the deployed topology, refresh-token rotation, OAuth provider configuration, file-signature validation, and production security-header/TLS deployment behavior.

## 10. Infrastructure, Configuration, and Unverified Assumptions

The tracked Vercel configuration rewrites `/api/v1/wiki/*` and `/api/v1/admin/*` to the backend service, then routes other paths to the SPA entry point. This is repository configuration, not confirmation of current production deployment.

The server environment schema requires MongoDB URI, frontend URL, session/JWT secrets, and Cloudinary credentials. Redis URL defaults to localhost; Redis connection errors are logged without terminating the process. Authentication and rate-limiter behavior may still depend on Redis availability. `ADMIN_SECRET_PEPPER` is optional and enables MTD when present. OAuth client credentials are optional.

No tracked backend Dockerfile/Compose, infrastructure-as-code, firewall policy, reverse-proxy configuration, TLS termination policy, CI workflow, or production secret-manager configuration was found during this review. A deployment may configure these externally; this source inspection cannot verify that.

`trust proxy = 1` affects `req.ip` and therefore global/auth rate limits and perimeter behavior. The value is safe only when the actual ingress chain has one trusted proxy hop and direct clients cannot supply trusted forwarding headers.

## 11. Recommendations (Not Implemented by This Document)

1. Supply the active MTD token to the Admin UI through an explicitly designed, protected mechanism, or disable MTD where that UI operation is expected to work. Do not treat route secrecy as authentication.
2. Rotate refresh tokens atomically on refresh, detect reuse, and consider storing a verifier/hash rather than a reusable bearer token.
3. Decide whether IP-wide, process-local strike behavior is acceptable for shared NATs and multi-instance operation; centralize state only if the deployment requires it.
4. Confirm the production proxy chain and ensure direct access cannot bypass the trusted ingress boundary.
5. Separate the OAuth session secret from the JWT refresh secret if distinct keying is intended.
6. Review generic error responses and operational log retention/access controls.
7. Add browser integration coverage for the configured production API rewrite and CSRF flow, and controlled tests for MTD-enabled Admin UI use.
8. Treat DevTools restrictions as UX deterrence only. Do not rely on them for confidentiality or authorization.

## 12. Source Reference Index

### Server pipeline and security middleware

- [`server/server.js`](../server/server.js): middleware order, CORS/Helmet, body limit, CSRF bootstrap, route mounts.
- [`server/modules/admin/admin.route.js`](../server/modules/admin/admin.route.js): Admin authentication, role, optional MTD gate, cache operation.
- [`server/modules/adminPerimeter/adminPerimeter.js`](../server/modules/adminPerimeter/adminPerimeter.js): token derivation, strike registry, bounds, cleanup, decoy paths.
- [`server/modules/adminPerimeter/adminPerimeter.middleware.js`](../server/modules/adminPerimeter/adminPerimeter.middleware.js): front gate, token validation, bounded tarpit.
- [`server/middleware/rate-limiter.js`](../server/middleware/rate-limiter.js): global and auth rate limits.
- [`server/middleware/leakyBucket.js`](../server/middleware/leakyBucket.js): route leaky-bucket implementation and Redis failure behavior.
- [`server/middleware/csrf.js`](../server/middleware/csrf.js): double-submit cookie/header enforcement.
- [`server/middleware/validateRequest.js`](../server/middleware/validateRequest.js): Zod validation behavior.
- [`server/middleware/error-handler.js`](../server/middleware/error-handler.js): API error serialization.
- [`server/utils/logger.js`](../server/utils/logger.js): security event output.

### Auth, route, and configuration references

- [`server/config/env.config.js`](../server/config/env.config.js): required and optional server environment variables.
- [`server/config/cookie.js`](../server/config/cookie.js): refresh-cookie properties.
- [`server/config/redis.js`](../server/config/redis.js): Redis connection and failure handling.
- [`server/config/cloudinary.js`](../server/config/cloudinary.js): avatar upload filters and size limit.
- [`server/modules/auth/auth.route.js`](../server/modules/auth/auth.route.js): active auth/OAuth routes and sessions.
- [`server/modules/auth/auth.service.js`](../server/modules/auth/auth.service.js): password auth, token issuance, refresh, logout.
- [`server/modules/auth/user.model.js`](../server/modules/auth/user.model.js): Argon2, roles, JWT creation.
- [`server/modules/characters/character.route.js`](../server/modules/characters/character.route.js), [`server/modules/wiki/wiki.route.js`](../server/modules/wiki/wiki.route.js), [`server/modules/soundtrack/soundtrack.route.js`](../server/modules/soundtrack/soundtrack.route.js), [`server/modules/legal/legal.route.js`](../server/modules/legal/legal.route.js): active route/middleware inventory.
- [`client/src/services/api.js`](../client/src/services/api.js), [`client/src/services/tokenStore.js`](../client/src/services/tokenStore.js): browser API client, CSRF, and access-token storage.
- [`client/src/hooks/useRefreshData.js`](../client/src/hooks/useRefreshData.js), [`client/src/pages/AdminPage.jsx`](../client/src/pages/AdminPage.jsx): client Admin cache-clear token behavior.
- [`client/vercel.json`](../client/vercel.json): tracked API and SPA rewrites.

### Test references

- [`server/tests/integration/admin.test.js`](../server/tests/integration/admin.test.js)
- [`server/tests/integration/admin-perimeter-resource-bounds.test.js`](../server/tests/integration/admin-perimeter-resource-bounds.test.js)
- [`server/tests/integration/auth-extended.test.js`](../server/tests/integration/auth-extended.test.js)
- [`server/tests/integration/oauth-state.test.js`](../server/tests/integration/oauth-state.test.js)
- [`server/tests/integration/rate-limiting.test.js`](../server/tests/integration/rate-limiting.test.js)
- [`server/tests/security/csrf-cors.test.js`](../server/tests/security/csrf-cors.test.js)
- [`server/tests/security/redos-nosql-fuzzing.test.js`](../server/tests/security/redos-nosql-fuzzing.test.js)
- [`server/tests/security/security-enhancements.test.js`](../server/tests/security/security-enhancements.test.js)
- [`client/src/tests/services/api.test.js`](../client/src/tests/services/api.test.js)
- [`client/src/tests/hooks/useRefreshData.test.jsx`](../client/src/tests/hooks/useRefreshData.test.jsx)
