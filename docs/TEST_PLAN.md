# Test Plan and Current Inventory

## Status and scope

This document describes the test runners and test files currently present in the repository. The counts below are a static inventory of test files, not counts of test cases or a report that the suites passed. No test results are implied; record the command, date, and environment whenever a suite is run.

The project has no root `package.json`. Run commands from the `server/` or `client/` directory, as appropriate.

## Current inventory

The current source tree contains:

- **49 server Jest files** under `server/tests/`: 24 integration, 22 unit, and 3 security test files.
- **41 client Vitest files** under `client/src/tests/`: 24 component, 5 unit, 4 hook, 3 Redux, 3 service, 1 page, and 1 artifact-storage test file.
- **7 Playwright E2E spec files** under `client/e2e/`: `auth-flow.spec.js`, `error-recovery.spec.js`, `oauth-flow.spec.js`, `profile.spec.js`, `session-expiry.spec.js`, `wiki-navigation.spec.js`, and `wiki-player-flow.spec.js`.

These are file counts, not assertions or individual test counts. Some E2E cases are explicitly skipped when OAuth credentials, UI elements, or player controls are unavailable. Review the current specs for their exact preconditions.

## Test commands

### Server

Run from `server/`:

```bash
npm test
npm run test:unit
npm run test:integration
npm run test:serial
npm run test:coverage
```

`npm test` runs Jest. The unit and integration scripts select `tests/unit` and `tests/integration`; `test:serial` runs the full Jest suite in-band. `test:coverage` runs Jest with coverage. The Jest configuration sets global coverage thresholds of 70% branches, 80% functions, 80% lines, and 80% statements. Those are configured thresholds, not a statement of current measured coverage.

To run one server test file:

```bash
npm test -- --runTestsByPath tests/integration/admin.test.js
```

The server has no lint script in its package manifest.

### Client

Run from `client/`:

```bash
npm test
npm run test:coverage
npm run lint
npm run build
```

`npm test` runs Vitest once; `npm run test:coverage` enables coverage collection. `npm run lint` runs ESLint and `npm run build` runs the production Vite build.

### Browser E2E

Run from `client/`:

```bash
npm run test:e2e
```

Playwright is configured for Chromium at `http://localhost:5173` and starts the Vite development server. The tracked Vite proxy forwards `/api` to `http://localhost:3000`, which is also the server's default port; start the backend separately from `server/` using `npm run dev`. The Playwright config contains a stale comment mentioning port 5000, but its test setup and Vite proxy do not configure that port. E2E tests may require additional external OAuth or media/player setup; skipped cases and their reasons are recorded in the specs.

The Playwright configuration retries twice and uses one worker when `CI` is set. Locally it uses the default worker count and does not retry.

## Coverage and verification guidance

Use the smallest relevant suite first, then run broader suites when the change crosses boundaries:

- Client-only behavior: run the related Vitest file(s), then `npm run lint` and `npm run build` when changing client code.
- Server-only behavior: run the related Jest file(s), then the relevant unit or integration suite.
- Shared API/authentication, persistence, or browser flows: run applicable server tests and client tests; run E2E only when the required services and browser environment are available.
- Security-sensitive behavior: include tests for denied as well as allowed requests, and verify middleware ordering and relevant boundary conditions.

Coverage thresholds and suites can reveal regressions, but passing tests do not establish production configuration, deployment behavior, or a security guarantee. Report what actually ran, including skipped tests, environment limitations, and failures. Do not copy test counts or pass claims from prior runs as current results without rerunning them.

## Environment and limitations

- The client build/test toolchain and server's Mongoose dependency require a supported Node version. Vite 8 requires Node `^20.19.0 || >=22.12.0`; Mongoose 9 requires Node `>=20.19.0`. Check the installed Node version when diagnosing setup failures.
- Server integration tests may depend on the test setup and services declared by the current Jest configuration and test helpers. Inspect `server/tests/setup.js` and `server/tests/globalSetup.js` for the active setup; do not assume production services are used.
- Playwright requires an installed Chromium browser and a reachable backend. The test runner starts only the Vite frontend from its configured `webServer` entry.
- Test coverage is not equivalent to behavioral completeness. Review assertions and skipped tests, especially for external OAuth providers and browser-only behavior.
