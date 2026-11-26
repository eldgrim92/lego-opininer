# Implementation Readiness Review Report (Step 9)

**Target Document:** `docs/designs/lego_opininer.md` (`DetailedRange`, lines 298..425)
**Reviewers:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
**Standards Applied:** `implementation-readiness-standard`

---

## Prioritized Findings (Blockers ➔ Major ➔ Nits)

### 1. Missing Uploads Serving Route for Host Display - Severity: 🔴 Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** `src/server.ts` (lines 314–317), `src/routes/submissions.ts` (lines 340–345), `public/host/host.js` (lines 355–358)
* **Discrepancy Description:** `src/server.ts` specifies registering `@fastify/static` exclusively serving `/public`. Meanwhile, uploaded participant photos are saved to ephemeral `/uploads` on disk. In the Showcase and Deliberation stages, the host display (`public/host/index.html` & `host.js`) must enlarge and spotlight each builder's photos. Because no static route or image retrieval endpoint serves `/uploads`, all image requests from the host TV/monitor will return HTTP 404.
* **Rationale & Recommendation:** Update `src/server.ts` to mount a second `@fastify/static` plugin instance:
  ```ts
  await fastify.register(fastifyStatic, {
    root: path.join(__dirname, '../uploads'),
    prefix: '/uploads/',
    decorateReply: false
  });
  ```
  Or define an explicit REST streaming endpoint: `GET /api/photos/:photoId` in `src/routes/submissions.ts`.

---

### 2. Underspecified `POST /api/submissions` Response Contract & `photoId` Resolution - Severity: 🔴 Blocker
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `src/routes/submissions.ts` (lines 340–345), `public/join/join.js` (lines 372–375)
* **Discrepancy Description:** `src/routes/submissions.ts` documents `POST /api/submissions` (handling multipart image streams) and `DELETE /api/submissions/:photoId` (deleting a single photo). However, the specification does not define the response payload of `POST /api/submissions`. Without knowing the generated `photoId`(s) returned by the backend, `public/join/join.js` cannot correlate thumbnail slots with server-side `photoId`s when a participant clicks delete/retake.
* **Rationale & Recommendation:** Define the exact JSON response contract for `POST /api/submissions`:
  ```json
  {
    "success": true,
    "photos": [
      { "photoId": "uuid-1234", "url": "/uploads/uuid-1234.jpg" }
    ],
    "totalCount": 2
  }
  ```
  Or, adhering to the Step 8 Intermediate Zoom Out recommendation, adopt pure client-side staging where photos are managed in memory/canvas on mobile and uploaded in an idempotent batch.

---

### 3. Client-Side QR Generation Conflict with Backend Dependency - Severity: 🟡 Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** `package.json` (lines 302–305), `public/host/host.js` (lines 355–358)
* **Discrepancy Description:** `qrcode` is listed as a Node.js runtime dependency in `package.json`. However, `public/host/host.js` is described as a vanilla client-side script running in the browser without a frontend bundler (no Vite/webpack/esbuild in `package.json`), yet it is tasked with: *"Renders the QR code dynamically using the host server's LAN IP"*. In standard browser ESM without module resolution, `import QRCode from 'qrcode'` will fail with a browser module resolution error.
* **Rationale & Recommendation:** Choose one unambiguous execution path:
  * **Option A (Backend-rendered)**: Add `GET /api/qr` (or include `qrDataUrl: string` in `GET /api/round`), where `src/routes/round.ts` invokes `QRCode.toDataURL(joinUrl)` and returns it to `host.js`.
  * **Option B (Vendored client script)**: Add `public/vendor/qrcode.min.js` to target files and load it via a `<script src="/vendor/qrcode.min.js">` tag in `public/host/index.html`.

---

### 4. Undefined Error Handling & State Rollback in `POST /api/round/evaluate` - Severity: 🟡 Major
* **Reviewer Lens:** `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** `src/routes/round.ts` (lines 336–337), `src/gemini.ts` (lines 326–329)
* **Discrepancy Description:** `src/routes/round.ts` details only the happy path: *"Transitions state to `AI_DELIBERATING`, invokes `gemini.evaluateRound()`, transitions state to `SHOWCASE_RESULTS`, and broadcasts `EVALUATION_COMPLETED`"*. In the state machine diagram (line 125) and Section 8 (Operational Resilience), a transition `AI_DELIBERATING --> ROUND_LOCKED` exists if Gemini times out or returns 429/500, enabling a "Retry Evaluation" button. The route specification fails to instruct the implementer how to catch evaluation errors, transition the state back to `ROUND_LOCKED`, and broadcast an error event.
* **Rationale & Recommendation:** Update `src/routes/round.ts` with explicit failure handling:
  * In `try/catch` around `gemini.evaluateRound()`: on failure, revert `state.setRoundState('ROUND_LOCKED')`, broadcast SSE event `EVALUATION_FAILED` with `{ error: string }`, and return HTTP 502/504 to the caller so the host screen can display the retry action.

---

### 5. Missing Shared Domain Types Specification (`src/types.ts`) - Severity: 🟡 Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Target Files List (lines 300–403)
* **Discrepancy Description:** Core data types—such as `ParticipantSubmission` (referenced in `src/gemini.ts`), `ServerEvent` (referenced in `src/sse.ts`), `RoundPhase` enum, and `ParticipantRecord`—are referenced across at least 6 files (`state.ts`, `sse.ts`, `gemini.ts`, `round.ts`, `submissions.ts`, and test files), but there is no dedicated `src/types.ts` in the target file manifest.
* **Rationale & Recommendation:** Add `src/types.ts` as a target file defining shared interfaces:
  ```ts
  export type RoundState = 'LOBBY' | 'BUILDING_ACTIVE' | 'ROUND_LOCKED' | 'AI_DELIBERATING' | 'SHOWCASE_RESULTS';
  export interface ParticipantSubmission {
    clientToken: string;
    nickname: string;
    photoPaths: string[];
  }
  export type ServerEvent =
    | { type: 'ROUND_STATE_CHANGED'; payload: { roundId: string; state: RoundState; prompt: string; participantCount: number } }
    | { type: 'PARTICIPANT_UPDATED'; payload: { nickname: string; photoCount: number; submitted: boolean } }
    | { type: 'EVALUATION_COMPLETED'; payload: GeminiEvaluationResponse }
    | { type: 'EVALUATION_FAILED'; payload: { error: string } };
  ```

---

### 6. Missing Dependencies & Module Resolution Config in `package.json` - Severity: 🟡 Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `package.json` (lines 302–305), `tsconfig.json` (lines 306–309)
* **Discrepancy Description:**
  1. `devDependencies` lacks `@types/node`. Under strict TypeScript, importing `os`, `path`, `fs`, and referencing `process.env` will fail compilation.
  2. `devDependencies` lacks `@types/qrcode`.
  3. `package.json` does not specify `"type": "module"`. With `tsconfig.json` configured for `NodeNext` module resolution, Node will treat compiled files as CommonJS unless `"type": "module"` is declared, causing ES module import errors at runtime.
* **Rationale & Recommendation:** Update `package.json` proposed changes to specify `"type": "module"` and explicitly include `@types/node` and `@types/qrcode` in `devDependencies`.

---

### 7. Missing SSE Socket Disconnect Cleanup in `src/sse.ts` - Severity: 🟡 Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `src/sse.ts` (lines 322–325)
* **Discrepancy Description:** `src/sse.ts` describes maintaining active `FastifyReply` event streams and broadcasting to them, but omits instructions for handling client disconnections. In a party setting where mobile phones routinely sleep or drop Wi-Fi, retaining disconnected `FastifyReply` handles in memory causes socket memory leaks and `ERR_STREAM_DESTROYED` crashes on subsequent broadcasts.
* **Rationale & Recommendation:** Specify connection teardown logic:
  ```ts
  req.raw.on('close', () => {
    clients.delete(reply);
  });
  ```
  Ensure broadcast iterations silently catch and prune any closed stream handles.

---

### 8. Challenge Prompts Dataset Missing Dedicated File - Severity: 🟡 Major
* **Reviewer Lens:** `egm-style`, `egm-implementation-readiness`
* **Affected Scope:** `src/routes/round.ts` (lines 338–339)
* **Discrepancy Description:** `src/routes/round.ts` describes `GET /api/prompts/random` returning a challenge from a *"curated list of 50+ playful party prompts"*. Inlining 50+ strings directly inside the Fastify controller creates code bloat and couples content data to route handling.
* **Rationale & Recommendation:** Add `src/data/prompts.json` (or `src/prompts.ts`) to the Target Files list and import it cleanly into `src/routes/round.ts`.

---

### 9. Deprecated CLI Flag in Verification Protocol - Severity: 🟢 Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `Verification Plan` (lines 411–412)
* **Discrepancy Description:** The verification plan states: `npx eslint . --ext .ts,.js`. In ESLint 9+ (Flat Config), the `--ext` flag is removed; running this command results in a fatal CLI error (`ESLint: Invalid argument '--ext'`).
* **Rationale & Recommendation:** Update the command in the Verification Plan to `npx eslint .` (which automatically checks extensions defined in `eslint.config.js`).

---

### 10. Conflated Unit vs. Integration Scope in `tests/state.test.ts` - Severity: 🟢 Nit
* **Reviewer Lens:** `egm-codebase-details`, `egm-style`
* **Affected Scope:** `tests/state.test.ts` (lines 380–386)
* **Discrepancy Description:** `tests/state.test.ts` is described as a unit test for `src/state.ts`, but item 2 specifies: *"Asserts that `POST /api/submissions` throws or rejects with 423 when state is not `BUILDING_ACTIVE`"*. `src/state.ts` is an in-memory state manager without Fastify routing logic.
* **Rationale & Recommendation:** Clarify that `tests/state.test.ts` tests state guard methods (e.g. `state.canAcceptUploads() === false`), or split HTTP route assertions into an integration test (`tests/routes.test.ts`) utilizing `fastify.inject()`.

---

### 11. Ephemeral Upload Directory Auto-Creation - Severity: 🟢 Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `src/server.ts` (lines 314–317), `src/routes/submissions.ts` (lines 340–345)
* **Discrepancy Description:** File uploads stream to ephemeral `/uploads`. On a freshly cloned repository, the `uploads/` directory does not exist, causing `fs.createWriteStream` to throw `ENOENT`.
* **Rationale & Recommendation:** Instruct `src/server.ts` or `src/routes/submissions.ts` to execute `fs.mkdirSync(UPLOAD_DIR, { recursive: true })` during server initialization.

---

### 12. Build vs. Execution Script Ambiguity in `package.json` - Severity: 🟢 Nit
* **Reviewer Lens:** `egm-style`, `egm-implementation-readiness`
* **Affected Scope:** `package.json` (lines 302–305), `Verification Plan` (lines 407–409)
* **Discrepancy Description:** The verification plan states `npm run build` runs `tsc --noEmit`, whereas `package.json` describes a `start` script. If `build` does not emit artifacts to `dist/`, `npm run start` cannot run compiled JavaScript via `node dist/server.js`.
* **Rationale & Recommendation:** Standardize script definitions:
  * `"build": "tsc -p tsconfig.json"`
  * `"typecheck": "tsc --noEmit"`
  * `"start": "node dist/server.js"`
  * `"dev": "tsx watch src/server.ts"`

---

## Review Summary

* **Total Findings:** 12
* **Breakdown:** 2 Blockers, 6 Majors, 4 Nits
* **Verdict:** The implementation plan is logically solid and thorough, but requires clarifying static file serving for `/uploads`, standardizing the `POST /api/submissions` response payload, extracting shared types and prompt data, and resolving the client-side QR code module dependency before implementation begins.
