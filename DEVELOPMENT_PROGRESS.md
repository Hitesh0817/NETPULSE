# NETPULSE — Development Progress

## Architecture & Speed Testing Engine Plan

### Full-Stack JavaScript Architecture (ES6+)
NETPULSE runs as a unified ES Module JavaScript application with strict separation between UI presentation, browser measurement logic, and Express/MongoDB backend infrastructure:

- **Frontend (`src/`)**: React 19 + Vite + Tailwind CSS v4 + Framer Motion + Chart.js + Lucide React. All components, hooks, services, and calculation utilities are pure `.js`/`.jsx` modules.
- **Speed Testing Engine (`src/engine/`)**: Completely decoupled from React components. Exposes deterministic math utilities and will host the real browser measurement runners (HTTP RTT probe, parallel `ReadableStream` download runner, parallel in-memory upload runner, `AbortController` cancellation, and optional Web Worker aggregation) in Phase 2.
- **Backend (`server.js` & `server/`)**: Express.js API mounted alongside Vite middleware in development (and static `dist/` serving in production) on port 3000. Uses Helmet, CORS, `express-rate-limit`, centralized error handling, honest single-node server config, and Mongoose models for MongoDB persistence.
- **Testing (`tests/`)**: Vitest + React Testing Library + Supertest covering unit math, backend API contracts, and frontend UI behavior.

### How the Real Speed Testing Engine Measures Internet Performance
1. **HTTP Latency (Ping)**: Sends sequential lightweight `GET /api/speedtest/ping?_t=<nonce>` requests with `cache: "no-store"` and records high-resolution `performance.now()` round-trip deltas. Explicitly labeled as HTTP latency (not ICMP ping).
2. **Jitter**: Calculated as the mean absolute difference between consecutive RTT samples: `Jitter = (1 / (N - 1)) * Σ |RTT_i - RTT_(i-1)|`.
3. **Download Throughput**: Opens configurable parallel streams to `GET /api/speedtest/download`, reads raw chunks via `response.body.getReader()`, sums actual received `chunk.byteLength`, prevents intermediary/browser caching (`Cache-Control: no-store`), and calculates live throughput via `Mbps = (Downloaded Bytes × 8) / (Elapsed Seconds × 1,000,000)`.
4. **Upload Throughput**: Allocates random binary buffers (`Uint8Array` / `Blob`) in browser memory and transmits parallel `POST /api/speedtest/upload` streams while tracking transmitted bytes and elapsed time. The backend drains the incoming request stream and immediately discards chunks without writing payloads to disk or MongoDB.
5. **Packet Loss**: Displays `N/A` unless sequence-tracked transport acknowledgements are supported by the configured test infrastructure.
6. **Reliability & Cancellation**: Every active fetch/stream binds to an `AbortController`, cleans up timers/streams on cancel or unmount, guards against overlapping tests, and handles offline/network drops cleanly.

---

## Phase 1 — Foundation (Completed)

### Completed Work
- Converted project runtime, build, lint, and test tooling to pure ES6+ JavaScript (`.js` / `.jsx`, no TypeScript).
- Established modular folder architecture across `src/` (components, pages, hooks, services, engine, utils), `server/` (config, models, middleware, controllers, routes, app), and `tests/` (backend, unit, frontend).
- Configured Tailwind CSS v4 with dark mode (`@custom-variant dark`), NETPULSE dark palette (`#080B12`, `#101622`, `#3B82F6`, `#06B6D4`, `#F8FAFC`, `#94A3B8`), and full light-mode theme toggle support.
- Built Express server (`server.js` + `server/app.js`) with Helmet, CORS, rate limiting, `GET /api/health`, centralized error handling, and graceful shutdown.
- Configured Mongoose connection manager (`server/config/database.js`) and `SpeedTestResult` schema (`server/models/SpeedTestResult.js`) with non-fatal degraded guest mode when `MONGODB_URI` is not yet configured.
- Built responsive NETPULSE dashboard UI:
  - 3-zone header (`NETPULSE`, `Home`, `Speed Test`, `Test History`, `About`, theme toggle, mobile drawer).
  - Precision circular SVG speedometer gauge with calibrated scale and Framer Motion transitions (starts cleanly at `0.00 Mbps` with zero simulated speeds).
  - Interactive `Start Test` button wired to live `/api/health` verification in Phase 1.
  - Connection & server status bar displaying real server node metadata, live HTTP RTT, and explicitly labeled device-reported browser `navigator.connection` hints.
  - Five dedicated metric cards (`Download Speed`, `Upload Speed`, `Ping (HTTP)`, `Jitter`, `Packet Loss`).
  - Chart.js real-time performance stage with interactive metric tabs (`Download`, `Upload`, `HTTP Latency`).
  - `Test History` page with live MongoDB readiness status and honest empty state.
  - `About` methodology page documenting exact formulas and transparency principles.
- Added automated Vitest, React Testing Library, and Supertest suites.

---

## Phase 2 — Speed Testing Engine (Completed)

### Completed Work
- Built a fully decoupled, UI-agnostic ES6+ JavaScript speed testing engine under `src/engine/` with zero React dependencies and zero simulated or hardcoded speed values:
  - `src/engine/constants.js` — Stage constants (`SPEED_TEST_STAGES`), typed error codes (`ENGINE_ERROR_CODES`), `SpeedTestError`, safe defaults/clamping limits, cache-busting URL builder, and monotonic clock/offline helpers.
  - `src/engine/metrics.js` — Pure throughput (`Mbps = (Bytes × 8) / (Seconds × 1,000,000)`), mean HTTP latency, consecutive-delta jitter, series summary stats, gauge mapping, and incompressible `Uint8Array` upload payload generator (chunked for the 64 KB Web Crypto limit).
  - `src/engine/pingTest.js` — Repeated uncached HTTP latency probes with configurable warmup exclusion, per-probe timeout, live sample callbacks, and consecutive-sample jitter calculation (explicitly labeled `protocol: 'HTTP'`).
  - `src/engine/downloadTest.js` — Real multi-stream HTTP download measurement reading actual `ReadableStream` chunk byte lengths (with `arrayBuffer` fallback), cache prevention, time/byte safety caps, live sampling, stall/timeout detection, and `AbortController` cancellation.
  - `src/engine/uploadTest.js` — Real multi-stream HTTP upload measurement using reusable in-memory binary payloads, incremental `XMLHttpRequest` upload progress tracking (rolling back unconfirmed bytes on failure) with `fetch` fallback, safety caps, and immediate memory release.
  - `src/engine/SpeedTestEngine.js` — Stateful orchestrator enforcing strict concurrency locking (`TEST_ALREADY_RUNNING`), real-time `offline` detection (`NETWORK_OFFLINE`), master & external `AbortController` cancellation (`TEST_CANCELLED`), full timer/listener cleanup, and honest `packetLossStatus: 'unavailable'`.
  - `src/engine/index.js` — Public module barrel maintaining backward compatibility with Phase 1 imports.
- Added automated unit tests (`tests/unit/speedTestEngine.test.js`) and real HTTP/TCP loopback socket integration tests (`tests/integration/speedTestEngine.test.js`) verifying actual multi-stream byte transfers, Mbps formula accuracy, HTTP RTT/jitter, cancellation, and request timeouts.

---

## Phase 4 — Backend and Server Management (Completed)

### Completed Work
- Implemented real speedtest Express backend endpoints under `/api/speedtest` mounted before `express.json()` so binary upload streams never buffer into memory:
  - `GET /api/speedtest/download` — Streams actual binary data from a single reusable 64 KB high-entropy `Buffer` with backpressure (`drain`), configurable `?bytes=<N>` validation (`16 KB`–`25 MB` limits), cache-prevention headers (`Cache-Control: no-store...`, `Pragma: no-cache`, `Expires: 0`), max stream duration cutoff, concurrency guard, and immediate client-abort cleanup.
  - `POST /api/speedtest/upload` — Streams and immediately discards incoming binary data without writing to disk or MongoDB, enforces upload size limits (`413 Payload Too Large` on both declared `Content-Length` and chunked streams), enforces max duration (`408`), cleans up aborted transfers, and returns exact server-confirmed `receivedBytes` upon completion.
  - `GET /api/speedtest/ping` — Returns lightweight uncached JSON responses for repeated HTTP RTT probes (`protocol: "HTTP"`).
  - `GET /api/speedtest/servers` — Returns the honest single-server manifest (`mode: "single-server"`, endpoints, active transfer limits, and zero fabricated geographic nodes).
- Added dedicated rate limiters (`createSpeedTestPingRateLimiter`, `createSpeedTestTransferRateLimiter`) and `applyNoCacheHeaders` in `server/middleware/security.js`.
- Upgraded `src/engine/uploadTest.js` to base confirmed upload throughput calculations on server-confirmed `receivedBytes` acknowledgements (`byteSource: "server-confirmed"`).
- Added decoupled `src/engine/serverSelection.js` supporting automatic lowest-latency probing and manual server selection, and wired `SpeedTestEngine` to actively target the selected server's resolved endpoints.
- Added Supertest API tests (`tests/backend/speedtest.test.js`) and live Express + Engine integration tests (`tests/integration/backendSpeedTest.test.js`) covering binary downloads, binary uploads, server-confirmed byte counts, concurrency, cache headers, 413 oversized uploads (declared and chunked), aborted streams, rate limiting, and auto/manual server selection.

---

## Phase 3 — Live Dashboard (Completed)

### Completed Work
- Connected the Phase 2 `SpeedTestEngine` and Phase 4 `/api/speedtest/*` backend endpoints into the live React dashboard without duplicating engine logic or introducing simulated speeds:
  - `src/hooks/useServerSelection.js` — Fetches `GET /api/speedtest/servers`, supports `Auto` (lowest measured HTTP RTT) and `Manual` selection, exposes live server probing state, and cleans up `AbortController` instances on unmount.
  - `src/hooks/useSpeedTest.js` — Wraps a single `SpeedTestEngine` instance in a ref, enforces single-run locking, streams real-time ping/download/upload samples into bounded chart buffers, tracks live elapsed time (`100ms` interval cleaned up on finish/cancel/unmount), and handles cancellation and structured errors cleanly.
  - `src/components/speedtest/SpeedometerGauge.jsx` — Memoized circular SVG speedometer connected to live Download/Upload Mbps and HTTP RTT readouts with smooth Framer Motion transitions and `Start Test` / `Cancel Test` / `Retest` controls.
  - `src/components/speedtest/TestProgressPanel.jsx` — Displays the 4-stage pipeline (`Ping (HTTP)`, `Download`, `Upload`, `Complete`), live percentage bar, elapsed timer, active server metadata, server-confirmed upload indicator, and `Copy Results` clipboard action.
  - `src/components/speedtest/ServerSelector.jsx` — Interactive `Auto`/`Manual` mode toggle, configured server dropdown, live HTTP RTT readout, honest single-server configuration indicator, and `Probe` refresh control (disabled while a test is active).
  - `src/components/speedtest/LiveChartStage.jsx` — Memoized Chart.js live graph connected to real `download`, `upload`, and `latency` samples, displaying real `Avg`, `Max`, `Min`, and sample counts with `animation: false` during live ticks to avoid frame jank.
  - `src/components/speedtest/MetricCard.jsx` — Memoized metric cards with active-stage highlighting and peak/min-max sub-readouts.
  - `src/pages/DashboardPage.jsx` — Integrates all live dashboard components with accessible `role="alert"` error banners and `role="status"` cancellation notices.
- Added Phase 3 UI integration test suite (`tests/frontend/LiveDashboard.test.jsx`) and aligned `tests/frontend/Dashboard.test.jsx`.

---

## Phase 5 — Test History & Analytics (Completed)

### Completed Work
- **MongoDB Model & Persistence APIs**:
  - Updated `server/models/SpeedTestResult.js` with `testId` (unique/indexed for duplicate-save prevention), `peakDownloadMbps`, `peakUploadMbps`, `durationMs`, nullable `server.name` & `server.location`, `protocol`, `uploadByteSource`, `metadata`, and `serializeSpeedTestResult()`.
  - Added strict payload & query validation (`server/validators/resultValidator.js`) rejecting negative/non-finite numbers, cancelled/failed tests, invalid ObjectIds, out-of-bounds pagination, and NoSQL operator keys (`$` / `.`).
  - Built `/api/results` Express controller and router (`server/controllers/resultsController.js`, `server/routes/resultsRoutes.js`, mounted in `server/app.js` with dedicated read/write rate limiters and CORS support for `X-Confirm-Clear`):
    - `POST /api/results` — Validates, deduplicates by `testId`, and persists completed tests (`201` created, `200` with `duplicate: true` on repeat `testId`).
    - `GET /api/results` — Paginated (`page`, `limit`), sorted newest first (`testedAt: -1`), returning `totalCount`, `totalPages`, `hasNextPage`, `hasPrevPage`.
    - `GET /api/results/:id` — Returns a single validated record (`400` invalid ID, `404` missing).
    - `DELETE /api/results/:id` — Deletes a single record by ID.
    - `DELETE /api/results` — Clears all history only when explicit confirmation safeguard (`X-Confirm-Clear: CLEAR_ALL_HISTORY` or matching body `confirm`) is supplied (`400 CONFIRMATION_REQUIRED` otherwise).
  - Returns honest `503 DATABASE_UNAVAILABLE` (`persistent: false`) whenever `MONGODB_URI` is not configured or MongoDB is disconnected — never claiming a result was persisted when DB is unavailable.
- **Frontend History State, Auto-Save & Guest Mode**:
  - Added `src/services/resultsApi.js` and `src/hooks/useTestHistory.js` managing MongoDB history fetching, pagination, duplicate-submission prevention, and honest temporary `sessionStorage` guest-mode fallback when MongoDB returns `503 DATABASE_UNAVAILABLE`.
  - Wired automatic saving in `src/App.jsx`, `src/hooks/useSpeedTest.js`, and `src/pages/DashboardPage.jsx` strictly after successful test completion (never on cancelled or failed tests), displaying an explicit save-status banner (`saving`, `saved` to MongoDB, `guest-temporary` notice, or `error`).
  - Upgraded `src/pages/HistoryPage.jsx` with persistent MongoDB vs. temporary browser session storage banners, pagination controls, per-row delete, accessible inline `Clear History` confirmation safeguard (no browser alert/confirm dialogs), and loading/empty/error states.
- **Analytics & CSV Export**:
  - Added `src/utils/analytics.js`, `src/components/history/HistoryAnalyticsPanel.jsx`, and `src/components/history/HistoryChartsPanel.jsx` computing average download/upload/ping/jitter, highest download/upload, completed test count, recent performance trends (explicitly showing insufficient history when `< 2` tests), and chronological Chart.js Download, Upload, and Ping history charts strictly from actual stored records.
  - Added `src/utils/csvExport.js` generating RFC-4180 CSV exports with spreadsheet formula-injection neutralization and honest `N/A` packet loss without fabricating rows.
- **Automated Testing & Verification Scope**:
  - Added `tests/backend/results.test.js`, `tests/unit/analyticsAndCsv.test.js`, and `tests/frontend/HistoryAndAutoSave.test.jsx` (plus updated `tests/frontend/Dashboard.test.jsx`).
  - **MongoDB Verification Note**: Because `MONGODB_URI` is not configured in this local environment, `/api/results` database persistence tests ran against an in-memory Mongoose-compatible model mock (`tests/backend/results.test.js` also includes a conditional live MongoDB test skipped unless `TEST_MONGODB_URI` is set). Live `GET /api/results` against the running server verified the honest `503 DATABASE_UNAVAILABLE` fallback.

---

## Pre-Phase 6 Correction — Navigation & Live Speedometer (Completed)

### Root Cause Resolved
- Previously, `src/App.jsx` used local `useState('speedtest')` without browser History API synchronization and fell through for both `'home'` and `'speedtest'` into the same `<DashboardPage />` branch, causing clicking **Home** to display the Speed Test dashboard and preventing browser Back/Forward navigation.

### Completed Work
- **Dedicated Home Page & History API Navigation**:
  - Created `src/utils/navigation.js` and `src/hooks/useAppNavigation.js` mapping `/`, `/speedtest`, `/history`, and `/about` with `window.history.pushState` and `popstate` listeners so browser Back/Forward and direct URLs stay synchronized.
  - Created `src/pages/HomePage.jsx` introducing NETPULSE, its purpose, all 5 core features (Download Speed, Upload Speed, HTTP Latency, Jitter, Test History & Analytics), the 4-stage execution workflow, and a primary **Start Speed Test** button navigating to `/speedtest`.
  - Updated `src/components/layout/Header.jsx`, `src/components/layout/Footer.jsx`, `src/pages/AboutPage.jsx`, and `src/App.jsx` so every navigation link opens its dedicated page with accurate `aria-current="page"` state and responsive mobile drawer support.
- **Truly Live, Adaptive Speedometer**:
  - Created `src/utils/gaugeScale.js` providing adaptive non-linear scale tiers (`0–1G` standard with generous low-speed resolution across `0, 5, 10, 25` Mbps, expanding automatically to `0–2.5G` and `0–10G` for high-speed links) and strict `[0, 1]` ratio / `[135°, 405°]` angle clamping.
  - Upgraded `src/components/speedtest/SpeedometerGauge.jsx` (and wired peak + final metrics in `src/pages/DashboardPage.jsx`) with a pivoting precision SVG needle, live exponential `requestAnimationFrame` interpolation driven exclusively by real `SpeedTestEngine` `onLiveSample` callbacks during Download and Upload, clean `cancelAnimationFrame` cleanup on `COMPLETE`/`CANCELLED`/`ERROR`/unmount, `prefers-reduced-motion` support, and a final Download + Upload summary while holding the final Download speed on the dial upon completion.
  - Zero changes were made to `SpeedTestEngine.js`, speed calculation formulas, Phase 4 backend endpoints, or Phase 5 persistence/guest-mode behavior.
- **Verification Results**:
  - `npm test`: **13/13 test files passed** (`60` passed, `1` conditional live-MongoDB test skipped; includes new `tests/unit/gaugeScale.test.js`, `tests/frontend/SpeedometerLive.test.jsx`, and expanded `tests/frontend/Dashboard.test.jsx`).
  - `npm run lint`: Passed (`0` errors, `0` warnings).
  - `npm run build`: Passed cleanly.

---

## Home & About Redesign — NETPULSE: The Network Observatory (Completed)

### Visual Direction & Identity
- Established an original technical exhibition and network observatory identity (**NETPULSE — The Network Observatory**) built strictly in pure ES6+ JavaScript without TypeScript or external dependencies, avoiding imitations of Speedtest.sg, Ookla, or generic SaaS card grids.
- Unified dark palette (`#07080A` primary dark canvas, `#0E1015` secondary elevated surfaces, `#3B82F6` electric blue, `#2563EB` deep blue, `#06B6D4` cyan accents, crisp white/muted gray hierarchy) while preserving full light-mode theme parity across `index.html`, `src/App.jsx`, `src/components/layout/Header.jsx`, and `src/components/layout/Footer.jsx`.

### Files Created & Modified
- **Created 10 modular Observatory components under `src/components/observatory/`**:
  - `NetworkTopologyCanvas.jsx` — Lightweight 3D-projected HTML5 Canvas topology (`hero`, `about`, `closing` variants) with deterministic geometry, pointer parallax, flowing electric-blue/cyan signal packets, automatic mobile node reduction (`width < 640`), full `prefers-reduced-motion` static-frame compliance, and complete `requestAnimationFrame` / `ResizeObserver` / listener cleanup.
  - `ObservatoryFlowExplorer.jsx` — Interactive 5-node measurement path (`Browser`, `NETPULSE Measurement Engine`, `Test Server`, `Data Transfer`, `Measurement Results`) with animated SVG signal rail and accessible tabpanel inspector.
  - `HomeCapabilitiesSection.jsx` — Asymmetric 12-column editorial index and live technical lens with custom inline SVG schematics for Download Throughput, Upload Throughput, HTTP Latency, Jitter, and Test History.
  - `TestingWorkflowTimeline.jsx` — Interactive 4-stage execution sequence (`01 — LATENCY`, `02 — DOWNLOAD`, `03 — UPLOAD`, `04 — RESULTS`) detailing active endpoints and outputs.
  - `MeasurementScienceSection.jsx` — Mathematical monograph highlighting `Mbps = (Transferred Bytes × 8) / Elapsed Seconds / 1,000,000` paired with 5 interactive science factor tabs.
  - `ArchitectureExhibition.jsx` — Interactive dual-pipeline system diagram separating the 5-node Live Measurement Pipeline from the 3-node Persistence Layer, explicitly clarifying *"MongoDB stores test history. It does not measure internet speed."*
  - `MethodologyExplorer.jsx` — Expandable technical reference (`M1`–`M5`) covering Download, Upload, HTTP Latency, Jitter, and Packet Loss (`N/A` when unsupported).
  - `TechnologyEcosystem.jsx` — Layer-filterable stack explorer listing exclusively verified dependencies present in `package.json` and active source files.
  - `DevelopmentTimeline.jsx` — 6-stage engineering milestone timeline (`01 — Foundation` through `06 — Production Optimization`) separating completed implementation from pending production/WAN verification.
  - `ObservatoryFaq.jsx` — Accessible animated Framer Motion accordion answering all 9 technical questions honestly.
- **Redesigned Pages & Refined Shell**:
  - `src/pages/HomePage.jsx` — Rebuilt with all 7 Observatory sections (Cinematic Hero, Interactive Network Observatory, Performance Capabilities, How NETPULSE Works, Measurement Science, Platform Principles manifesto, and Closing CTA).
  - `src/pages/AboutPage.jsx` — Rebuilt with a distinct stacked architectural exhibition composition (About Hero with orbital canvas, Dual-Pipeline Architecture, Measurement Methodology, Technology Ecosystem, Development Journey, 9-item FAQ, and Transparency & Limitations).
  - `index.html`, `src/App.jsx`, `src/components/layout/Header.jsx`, `src/components/layout/Footer.jsx` — Aligned dark canvas tokens to `#07080A`, added `<MotionConfig reducedMotion="user">` at the app root, added visible keyboard `focus-visible` outlines across footer and mobile drawer links, and preserved existing routing and theme toggle behavior.
- **Preserved Core Systems (Zero Changes)**:
  - `src/engine/SpeedTestEngine.js`, speed calculation formulas, Phase 4 `/api/speedtest/*` backend endpoints, MongoDB models/APIs, Phase 5 history & guest-mode persistence, `src/pages/DashboardPage.jsx`, `src/pages/HistoryPage.jsx`, and `src/components/speedtest/SpeedometerGauge.jsx` remain completely untouched.

### Verification Results & Scope
- Added `tests/frontend/ObservatoryPages.test.jsx` and updated `tests/frontend/Dashboard.test.jsx` and `tests/setup.js` (`createRadialGradient` jsdom stub).
- Verified responsive rendering across `1920px`, `1440px`, `768px`, `390px`, and `360px` container widths, keyboard focusability, `prefers-reduced-motion` static canvas & paused SVG motion behavior, all CTAs (`Start Speed Test` -> `/speedtest`, `Explore the Observatory` -> `/about`), footer links, and History API Back/Forward navigation.
- `npm test`: **14/14 test files passed** (`68` passed, `1` conditional live-MongoDB test skipped out of `69`).
- `npm run lint`: Passed (`0` errors, `0` warnings).
- `npm run build`: Passed cleanly.
- **Verification Limitations**: No headless Chromium/Playwright screenshot binary is installed in this sandbox environment, so live visual pixel screenshots, physical device touch inspection, external real-world WAN verification, and live MongoDB production validation remain deferred to Phase 6.

---

## Cinematic Intro Loading Experience (Completed)

### Implementation Summary
- **Created `src/components/observatory/IntroLoader.jsx`**:
  - Full-screen `#07080A` Observatory intro overlay featuring atmospheric radial lighting, a subtle grid vignette, a responsive 3D-projected HTML5 Canvas topology (connecting nodes, glowing `#3B82F6`/`#2563EB` links, `#06B6D4` flowing signals, and drifting particles with mobile node reduction below `640px` and safe try/catch fallback to the SVG core if Canvas is unavailable), a dual-ring SVG calibration reticle + animated NETPULSE waveform emblem, continuous signal-sweep indicator (no fabricated percentages), and the required typography (`NETPULSE`, `INITIALIZING NETWORK OBSERVATORY`, `Establishing secure interface connections...`).
  - Deterministic timing lifecycle targeting `1.6s` minimum (`INTRO_MIN_DURATION_MS = 1600`, `350ms` under `prefers-reduced-motion`) paired with a hard `2.1s` safety ceiling (`INTRO_MAX_DURATION_MS = 2100`) and non-blocking `document.fonts.ready` check so slow APIs, MongoDB requests, or stalled assets can never trap visitors.
  - Full accessibility and cleanup: `role="status"` + `aria-live="polite"` screen reader announcement, `Escape` key early dismissal, zero focus trapping, full `prefers-reduced-motion` support (no continuous `requestAnimationFrame` scheduling), and cleanup of timers/frames/`ResizeObserver`/listeners on unmount.
- **Updated `src/App.jsx`**:
  - Added deterministic `'active' -> 'exiting' -> 'done'` intro lifecycle state synchronized with Framer Motion exit (`0.42s`) and underlying app-shell reveal (`opacity: 0 -> 1` preventing background flash while preserving light/dark theme preferences).
  - Plays strictly once on initial application mount (including direct loads to `/`, `/about`, `/speedtest`, or `/history`) and never replays during internal navigation or browser Back/Forward (`popstate`) transitions.
- **Preserved Core Systems (Zero Changes)**:
  - Zero edits to `SpeedTestEngine.js`, speed formulas, backend endpoints, MongoDB models/APIs, Speed Test dashboard, History functionality, or Server selection.

### Verification Results
- Added `tests/frontend/IntroLoader.test.jsx` (`7` comprehensive tests covering initial render, absence of fabricated percentages, hard max-duration guarantee against hanging fetches/fonts, direct routes `/about`/`/speedtest`/`/history`, non-replay across internal navigation and `popstate` Back/Forward, reduced-motion + mobile cleanup, Canvas failure fallback + light theme preservation, and `Escape` dismissal).
- `npm test`: **15/15 test files passed** (`75` passed, `1` conditional live-MongoDB test skipped out of `76`).
- `npm run lint`: Passed (`0` errors, `0` warnings).
- `npm run build`: Passed cleanly.

---

## Global Multilingual Language System (Completed)

### Implementation Summary
- **Server-Side Translation Proxy & Worldwide Language Catalog (`server/` & `src/i18n/catalog.js`)**:
  - Added `src/i18n/catalog.js` with `WORLD_LANGUAGES` (133+ worldwide languages carrying ISO codes, English names, native scripts, and RTL metadata), `RTL_LANGUAGE_CODES`, `normalizeLanguageCode`, `isRtlLanguage`, and `findLanguageMeta`.
  - Built `server/services/translationCatalog.js`, `server/services/translationService.js`, `server/controllers/translationController.js`, and `server/routes/translationRoutes.js` mounted at `/api/i18n` in `server/app.js` with dedicated `createTranslationRateLimiter` (`server/middleware/security.js`), `express.json({ limit: '256kb' })`, and `env.translation` configuration (`server/config/env.js`, `.env.example`).
  - `GET /api/i18n/languages` returns the full catalog (enriched by Google Cloud Translation `/v2/languages` when `GOOGLE_TRANSLATE_API_KEY` is configured), and `POST /api/i18n/translate` batches and caches UI strings with `{var}` placeholder protection via `[[NP_i]]` tokens, supporting Google Cloud Translation v2 (when configured) and server-side `@google/genai` Interactions API (`gemini-3.5-flash-lite`) without exposing any API keys to the browser.
- **Global Context, Local Persistence, & Searchable Header Selector**:
  - Built `src/services/translationApi.js` and `src/i18n/I18nContext.jsx` (`I18nProvider`, `useI18n`) with provider-scoped batched translation queues (`useId()`), `localStorage` language (`netpulse-language`) and translation cache (`netpulse-i18n-cache-v1`) persistence, `<html lang>` + `<html dir="rtl|ltr">` synchronization, `{var}` interpolation, and graceful English fallback notice state (`translationNotice`).
  - Created `src/components/layout/LanguageSelector.jsx` and integrated it into both desktop and mobile navigation inside `src/components/layout/Header.jsx` (alongside a dismissible translation fallback banner), featuring 150ms debounced search across English name, native script, and ISO code, Framer Motion animation, keyboard navigation (`ArrowDown`/`ArrowUp`/`Home`/`End`/`Enter`/`Escape`), outside-click dismissal, active checkmark, and RTL-aware `end-0` anchoring.
- **Full Website Translation & RTL Layout Adaptation**:
  - Wired `useI18n()` across `src/App.jsx`, `Header.jsx`, `Footer.jsx`, `IntroLoader.jsx`, `ErrorBoundary.jsx`, `HomePage.jsx` + all Observatory showcase components, `AboutPage.jsx` + all architecture/methodology/FAQ components, `DashboardPage.jsx` + all speed test components, and `HistoryPage.jsx` + `HistoryAnalyticsPanel.jsx` / `HistoryChartsPanel.jsx` / `useTestHistory.js` / `analytics.js`.
  - Wrapped telemetry numbers, units (`Mbps`, `ms`, `%`), ISO codes, and mathematical formulas with `dir="ltr"` while adapting directional CSS utilities (`text-start`/`text-end`, `ps-*`/`pe-*`, `rtl:rotate-180`, `ltr:origin-left rtl:origin-right`) so RTL languages (Arabic, Hebrew, Persian, Urdu, etc.) remain cleanly readable.
  - Preserved all Phase 1–5 backend routes, `SpeedTestEngine.js`, speed calculations, MongoDB schemas, and `IntroLoader` timings untouched.

### Verification Results
- Added `tests/backend/translation.test.js` (`6` tests covering catalog endpoint, validation, placeholder protection, LRU caching, rate limiting, and fallback error handling) and `tests/frontend/Multilingual.test.jsx` (`5` tests covering language selector search & keyboard selection, full UI translation, RTL `dir="rtl"` switching, `localStorage` persistence across remounts, and fallback notice handling).
- `npm test`: **17/17 test files passed** (`86` passed, `1` conditional live-MongoDB test skipped out of `87`).
- `npm run lint`: Passed (`0` errors, `0` warnings).
- `npm run build`: Passed cleanly.

---

## Remaining Phases
- **Phase 6 — Production Optimization**: Cross-device testing, slow/unstable network testing, live MongoDB & real-world WAN verification, performance optimization, and deployment configuration.
