# Wiki CPK (Chou Kaguya Hime)

🎬 **Personal full-stack project.** A MERN wiki for "Chou Kaguya Hime" — built solo to explore modern web dev (React, Node, MongoDB, real-time socket.io, OAuth, multimedia integration).

## 🤔 Why?

Solo passion project to:
- **Learn full-stack**: React (frontend) + Express (backend) + MongoDB + real-time updates
- **Build for fun**: Organize character/movie/music data for a series I love
- **Experiment**: JWT auth, OAuth, synchronized lyrics, YouTube integration, Docker, deployment
- **Polish skills**: Testing (Jest, Vitest, Playwright), error handling, security (rate limiting, input sanitization), modular architecture

No deadline. No team. Just code, ship, iterate. 🚀

## 📖 Table of Contents

- [🚀 What's In Here](#-whats-in-here)
- [🛠️ Tech Stack](#️-tech-stack)
- [🏗️ Architecture](#️-architecture)
- [📦 Installation](#-installation)
- [🏃 Running the Application](#-running-the-application)
- [📡 API Overview](#-api-overview)
- [🧪 Testing](#-testing)
- [📂 Project Structure](#-project-structure)
- [🔑 Key Concepts](#-key-concepts)
- [📜 License](#-license)

## 🚀 What's In Here

- **Wiki Management:** Characters, movies, categories, soundtracks, legal docs—all queryable and filterable.
- **Authentication:**
  - Local: Email + Argon2-hashed password
  - OAuth: Google, X (Twitter), Discord, GitHub (all optional)
  - JWT tokens (15m access, 30d refresh)
  - Role-based access control (RBAC) for admin routes
- **Admin API:** Cache clearing requires a valid access token and the `admin` role. `ADMIN_SECRET_PEPPER` optionally enables MTD: when omitted, only MTD is disabled and the route is `POST /api/v1/admin/soundtrack/cache/clear`; when set to at least 32 characters, use `POST /api/v1/admin/<token>/soundtrack/cache/clear`. MTD is an additional route gate, not authentication or authorization. The client cache helper requires its caller to pass the active MTD token, or `null` when MTD is disabled. See the [Security Defense guide](docs/security_defense.md).
- **Real-time Updates:** Live user counter + socket.io
- **Music Player:** YouTube iframe, shuffle/loop, timeline control
- **Synchronized Lyrics:** Millisecond-precise lyrics highlight + auto-scroll (Japanese, Romaji, Vietnamese)
- **Responsive UI:** React, Tailwind CSS, and component styles
- **Quality and security controls:** Route-level Zod validation, rate limiting, custom error handling, and automated tests. The current inventory is 49 server, 41 client, and 7 Playwright test files; these are file counts, not a current test-run result. See the [Test Plan](docs/TEST_PLAN.md).

## 🛠️ Tech Stack

**Frontend:** React (Vite) | Tailwind CSS | Redux Toolkit | React Hook Form | Lucide React | Socket.io-client | React Router DOM | Axios | Zod | Vitest/RTL | Playwright (E2E)

**Backend:** Node.js | Express | MongoDB (Mongoose) | Redis | Zod | Socket.io | Passport.js | Argon2/JWT/Helmet/CORS | Multer/Cloudinary | Jest/Supertest

## 🏗️ Architecture

**High-Level Flow:**

```
┌─────────────────────────────────────────────────────────────────┐
│                          Browser (Client)                       │
│  React (Vite) + RTK + React Router + Socket.io-client           │
│  - Auth: access token in module memory; refresh token in         │
│    an HttpOnly cookie                                            │
│  - Real-time: User counter, live indicators via Socket.io       │
│  - UI: Components in /src/components, Pages in /src/pages       │
└─────────────────────────────────────────────────────────────────┘
                              ↕ HTTP + WebSocket
┌─────────────────────────────────────────────────────────────────┐
│                     Express API (Backend)                       │
│  Node.js + Express + Socket.io + Passport.js                    │
│  - Routes: /api/v1/wiki/* plus /api/v1/legal/* and /api/v1/admin│
│  - Auth: JWT + OAuth (Google, X, Discord, GitHub)               │
│  - Rate Limiting: global and selected route limits (Redis)      │
│  - Middleware: Auth, RBAC, validation, error handling           │
│  - Modules: Modular by domain (auth/, wiki/, characters/, etc.) │
└─────────────────────────────────────────────────────────────────┘
                              ↕ Mongoose ODM
┌─────────────────────────────────────────────────────────────────┐
│                  MongoDB (Data Layer)                           │
│  - Collections: users, characters, movies, soundtracks, etc.    │
│  - Relationships: Nested schemas (e.g., lyrics in soundtracks)  │
│  - Indexes: Optimized for queries and sorting                   │
└─────────────────────────────────────────────────────────────────┘

External services and configuration:
- MongoDB: application data (required)
- Redis: rate limits, revocation, OAuth state, and cache
- Cloudinary: avatar upload storage (credentials are required by server env validation)
- OAuth providers: Google, X (Twitter), Discord, GitHub (provider credentials are optional)
- YouTube: soundtrack playback through the embedded player
```

**Request-Response Cycle:**

```
User Action → React Component → Axios HTTP → Express Route
  ↓                                                ↓
Validation (Zod) ← ← ← ← ← ← ← ← ← ← ← ← ← ← Error Handler
  ↓
Middleware (Auth, RBAC, Rate Limit)
  ↓
Service (Business Logic) ← MongoDB Query
  ↓
Controller (Format Response)
  ↓
JSON Response → React State (Redux/Context) → Re-render
```

---

## 📦 Installation

**Prerequisites:** Node.js 20.19+ (or 22.12+), MongoDB, and npm. The API defaults to Redis at `redis://localhost:6379`; Redis is used by rate limits, token revocation, OAuth state, and caching.

Cloudinary credentials are required by the server's environment validation. OAuth provider credentials are optional; only providers with configured credentials can be used.

### 1. Clone

```bash
git clone <repository-url>
cd wiki_CPK
```

### 2. Backend

```bash
cd server
npm install
```

`.env` config:

```env
# Required (secret values must be at least 32 characters outside tests)
MONGO_URI=mongodb://localhost:27017/wiki_cpk
FRONTEND_URL=http://localhost:5173
SESSION_SECRET=replace_with_a_random_secret_at_least_32_chars
JWT_ACCESS_SECRET=replace_with_a_random_secret_at_least_32_chars
JWT_REFRESH_SECRET=replace_with_a_random_secret_at_least_32_chars
CLOUD_NAME=your_cloud_name
API_KEY=your_api_key
API_SECRET=your_api_secret

# Optional; defaults to redis://localhost:6379
REDIS_URL=redis://localhost:6379

# Optional; defaults to PORT=3000, NODE_ENV=development,
# JWT_ACCESS_LIFETIME=15m, JWT_REFRESH_LIFETIME=30d
PORT=3000
NODE_ENV=development

# Optional: enables the additional Admin MTD route gate; 32+ characters
ADMIN_SECRET_PEPPER=

# ─── Google OAuth (optional) ─────────────────────────────────────────────────
GOOGLE_CLIENT_ID=your_google_id
GOOGLE_CLIENT_SECRET=your_google_secret
GOOGLE_CALLBACK_URL=http://localhost:3000/api/v1/wiki/auth/google/callback

# ─── X (Twitter) OAuth (optional) ────────────────────────────────────────────
X_LOCAL_CLIENT_ID=your_x_local_id
X_LOCAL_CLIENT_SECRET=your_x_local_secret
X_LOCAL_CALLBACK_URL=http://127.0.0.1:3000/api/v1/wiki/auth/x/callback
# X_PROD_CLIENT_ID=your_x_prod_client_id
# X_PROD_CLIENT_SECRET=your_x_prod_client_secret
# X_PROD_CALLBACK_URL=https://yourdomain.com/api/v1/wiki/auth/x/callback

# ─── Discord OAuth (optional) ────────────────────────────────────────────────
DISCORD_CLIENT_ID=your_discord_id
DISCORD_CLIENT_SECRET=your_discord_secret
DISCORD_LOCAL_CALLBACK_URL=http://localhost:3000/api/v1/wiki/auth/discord/callback
# DISCORD_PROD_CLIENT_ID=your_discord_prod_client_id
# DISCORD_PROD_CLIENT_SECRET=your_discord_prod_client_secret
# DISCORD_PROD_CALLBACK_URL=https://yourdomain.com/api/v1/wiki/auth/discord/callback

# ─── GitHub OAuth (optional) ─────────────────────────────────────────────────
GITHUB_LOCAL_CLIENT_ID=your_github_local_id
GITHUB_LOCAL_CLIENT_SECRET=your_github_local_secret
GITHUB_LOCAL_CALLBACK_URL=http://localhost:3000/api/v1/wiki/auth/github/callback
# GITHUB_PROD_CLIENT_ID=your_github_prod_id
# GITHUB_PROD_CLIENT_SECRET=your_github_prod_secret
# GITHUB_PROD_CALLBACK_URL=https://yourdomain.com/api/v1/wiki/auth/github/callback
```

### 3. Frontend

```bash
cd ../client
npm install
```

`.env` config for local development:

```env
VITE_API_BASE_URL=http://localhost:3000/api/v1/wiki
VITE_DRAGON_ENABLED_KEY=cpkDragonCursorEnabled
VITE_OPEN_CATEGORY_COOKIE=cpkSidebarOpenCategory
```

The development Vite server proxies `/api` requests to `http://localhost:3000`. In production, the client uses the same-origin `/api/v1/wiki` path; the tracked Vercel rewrite forwards API paths to the configured backend. Set deployment environment values in the hosting environment rather than committing secrets.

## 🏃 Running the Application

In one terminal, from the repository root:

```bash
cd server
npm run dev
```

In a second terminal, from the repository root:

```bash
cd client
npm run dev
```

## 📡 API Overview

The following paths are mounted in the current Express application: wiki routes use `/api/v1/wiki`, legal documents use `/api/v1/legal`, and the Admin API is separate. See [server/modules/](server/modules/) for middleware and controller details and the [Security Defense guide](docs/security_defense.md) for Admin API security notes.

Braces in the endpoint table group alternatives and are not literal path characters; `:slug`, `:type`, and `:productionId` are route parameters.

| Module | Endpoint | Methods | Description |
| --- | --- | --- | --- |
| **Auth** | `/api/v1/wiki/auth/{register,login,refresh,logout}` | POST | Local registration, login, refresh, and logout |
|  | `/api/v1/wiki/auth/{google,x,discord,github}` and `/api/v1/wiki/auth/{provider}/callback` | GET | OAuth redirects and callbacks; available only when provider configuration is present |
|  | `/api/v1/wiki/auth/me` | GET, DELETE | Read current user or delete the authenticated account |
|  | `/api/v1/wiki/auth/{profile,avatar}` | PUT | Update profile or avatar for the authenticated user |
| **Wiki** | `/api/v1/wiki/{csrf-token,sidebar,movie-info}` and `/api/v1/wiki/page/:slug` | GET | CSRF token bootstrap, sidebar data, movie information, and wiki page by slug |
|  | `/api/v1/wiki/movies/:productionId/ratings/me` | GET, PUT | Read or submit the authenticated user's community rating |
| **Characters** | `/api/v1/wiki/characters`, `/api/v1/wiki/characters/roles`, `/api/v1/wiki/characters/:slug` | GET | List/filter characters, list roles, or fetch a character by slug |
| **Soundtracks** | `/api/v1/wiki/soundtrack`, `/api/v1/wiki/soundtrack/next`, `/api/v1/wiki/soundtrack/:slug` | GET | List soundtracks, select the next track, or fetch a soundtrack by slug |
| **Legal** | `/api/v1/legal/:type` | GET | Fetch a legal document; the locale can be selected with `?lang=en` or `?lang=vi` |
| **Admin** | `/api/v1/admin/soundtrack/cache/clear` or `/api/v1/admin/:token/soundtrack/cache/clear` | POST | Authenticated admin cache invalidation; the token path is used when optional MTD is enabled |

**Headers:**

- `Authorization: Bearer {accessToken}` — Required by protected routes.
- Refresh tokens are sent as an HttpOnly cookie; access tokens are held in client module memory.
- Legal locale can be sent as `?lang=en` or `?lang=vi`; the legal handler also considers `Accept-Language`.

Response bodies are route-specific; consult the corresponding controller and client service rather than assuming a single response envelope.

---

## 🧪 Testing

**Backend:**

```bash
cd server
npm test
npm run test:unit
npm run test:integration
npm run test:coverage
npm run test:serial
```

**Frontend:**

```bash
cd client
npm test
npm run test:coverage
npm run lint
npm run build
npm run test:e2e
npm run test:e2e:ui
npm run test:e2e:report
```

Playwright starts the Vite frontend; run the backend separately at its default `http://localhost:3000` and install the Chromium browser. The Playwright config has a stale comment mentioning port 5000; the Vite proxy and server default use port 3000. The [Test Plan](docs/TEST_PLAN.md) documents the current test-file inventory, runner setup, and limitations.

## 📚 Documentation

- [Test Plan](docs/TEST_PLAN.md)
- [Backup and Restore Strategy](docs/backup_restore_strategy.md)
- [Security Defense](docs/security_defense.md)

## 📂 Project Structure

```plaintext
wiki_CPK/
├── client/              # React (Vite)
│   ├── src/
│   ├── src/             # components, context, hooks, pages, redux, services, tests, utils, workers
│   ├── e2e/             # Playwright specs
│   ├── public/          # Static assets
│   ├── package.json
│   └── vite.config.js
├── server/              # Express API and Socket.IO
│   ├── config/          # Environment, database, Redis, Passport, Cloudinary, cookies
│   ├── middleware/      # Auth, validation, CSRF, caching, rate limits, errors
│   ├── modules/         # admin, adminPerimeter, auth, characters, legal,
│   │                    # lore-event, soundtrack, and wiki
│   ├── schemas/         # Request validation schemas
│   ├── scripts/         # Operational scripts, including backup.sh
│   ├── tests/           # Jest tests: integration, security, unit, utils
│   ├── server.js
│   └── package.json
├── docs/                # Security, backup/restore, and test-plan documentation
└── README.md
```

## 🔑 Key Concepts

### Authentication & Security

- **Multiple OAuth providers:** Google, X (Twitter), Discord, and GitHub are supported when configured. OAuth credentials are optional.
- **Argon2 Hashing:** Industry-standard password hashing for local accounts.
- **JWT Token Strategy:** Access tokens default to 15 minutes; refresh tokens default to 30 days. The access token is kept in client module memory and the refresh token is an HttpOnly cookie.
- **Role-Based Access Control (RBAC):** The Admin API requires an authenticated user with the `admin` role.
- **OAuth State:** OAuth flow state uses Redis-backed temporary sessions; Redis is also used for token revocation, rate limiting, and caching.
- **Security controls:** CSRF checks, configured CORS/Helmet headers, global and selected-route rate limiting, and structured security event logging are implemented in source. Their production behavior depends on deployment configuration; see the [Security Defense guide](docs/security_defense.md).

### Content & Media

- **Synchronized Lyrics:** Real-time highlight + auto-scroll lyrics (Japanese/Romaji/Vietnamese) synced to millisecond precision.
- **Karaoke Support:** Nested MongoDB schemas enable line-by-line dual-language rendering.
- **YouTube Integration:** IFrame API for background playback, shuffle, loop modes, and timeline control.
- **Cloudinary Asset Management:** Avatar uploads use Cloudinary storage.

### Architecture

- **Domain-Driven Design:** Modular backend organized by feature (Auth, Wiki, Characters, Soundtrack, Legal).
- **Configuration Validation:** The server validates required environment variables with Zod at startup.
- **Real-time Updates:** Socket.io for live user counter and interactive features.
- **Input Validation:** Zod validation is applied to selected routes; it is not a global sanitizer. See the [Security Defense guide](docs/security_defense.md).
- **Error Hierarchy:** Structured error classes for consistent API responses (`CustomAPIError` → `AuthError`, `WikiError`, `BadRequestError`, `NotFoundError`, `ValidationError`, `UnauthenticatedError`, `UnauthorizedError`, `SoundtrackError`).

### Legal Documents

- **Version-Controlled Policies:** Each `LegalDocument` has `type`, `version`, `effectiveDate`, and `isPublished` fields enabling soft-update workflows without breaking live docs.
- **Dual-Locale (EN/VI):** Both `en` and `vi` locales stored in a single MongoDB document; the controller resolves the locale from `?lang=` query param first, then from `Accept-Language` header.
- **Leaky-Bucket Rate Limiting:** The `/api/v1/legal/:type` route uses Redis-backed leaky-bucket middleware. Other route-specific limits are applied only where registered.
- **Frontend Hook:** `useLegalDocument(type, lang)` resolves the backend URL dynamically from `VITE_API_BASE_URL` (strips `/api/v1/wiki` suffix), so it works in both dev proxy and production.

## 📜 License

Personal/educational. "Chou Kaguya Hime" content © respective owners.
