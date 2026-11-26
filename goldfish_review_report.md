# Goldfish Annotated Review Report

* **Status:** Resolved
* **Target:** `docs/designs/lego_opininer.md` (`Lines 1-425`)

## Prioritized Findings & AI Suggestions

### ACT-01: Align Host TTS Voice Language with Gemini Evaluation Prompt [`egm-inventive-catalyst` / `egm-comprehension`] - Severity: Blocker
* **Affected Scope:** [Lines 205-236](docs/designs/lego_opininer.md#L205-L236) (Section 5: Gemini Multimodal Comparative Evaluation Contract & Section 6: Web Speech Narration Engine)
* **Discrepancy Description:** The host selects a language/voice from `speechSynthesis.getVoices()`, but the Gemini prompt is hardcoded in English. English text spoken by non-English voices (e.g., Polish, German) produces unintelligible audio during live party reveals.
* **Rationale:** A system-level contradiction between multi-language speech ambition and single-language prompt generation.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Passing the selected language from the host UI to the backend and instructing Gemini to generate all output in that language completely eliminates phonetic pronunciation distortion.
* ***Proposed Edit:***
  * Location: Section 3 (REST Endpoints), Section 5 (Gemini Evaluation Contract), and Section 7 (`src/gemini.ts`)
  * Change: Add `language: string` (default `'en'`) to `POST /api/round/evaluate`. In `src/gemini.ts`, append dynamic instruction to the system prompt: `"Generate all critiques, positive highlights, creative superlatives, and the winner announcement entirely in the language corresponding to code: ${language}."`

---

### ACT-02: Define Deterministic Multimodal Image-to-Nickname Delimiters [`egm-design` / `egm-comprehension` / `egm-zoom-out`] - Severity: Blocker
* **Affected Scope:** [Lines 201-231](docs/designs/lego_opininer.md#L201-L231) (Section 5: Gemini Multimodal Comparative Evaluation Contract)
* **Discrepancy Description:** All participant images are passed in a single Gemini request without deterministic textual framing in the `contents` array, causing vision models to misattribute photos across builders.
* **Rationale:** Multimodal LLMs need explicit textual tags to correlate multiple images with their respective participant identifiers.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Interleaving plain-text boundary markers before each builder's images guarantees accurate builder attribution without complex data schemas.
* ***Proposed Edit:***
  * Location: Section 5 (Gemini Multimodal Contract) & Section 7 (`src/gemini.ts`)
  * Change: Explicitly document the prompt part layout in `contents`:
    `{ text: "=== Builder: Patryk (Photo 1 of 2) ===" }, { inlineData: { mimeType: "image/jpeg", data: "..." } }`.
    Add system instruction: `"Each builder's photos are prefaced with '=== Builder: <nickname> ==='. Group your evaluations strictly by these builder tags."`

---

### ACT-03: Mount Static Route for `/uploads` Directory on Fastify Server [`egm-implementation-readiness` / `egm-codebase-details`] - Severity: Blocker
* **Affected Scope:** [Lines 314-318, 355-358](docs/designs/lego_opininer.md#L314-L318) (`src/server.ts` & `public/host/host.js`)
* **Discrepancy Description:** Uploaded participant photos are saved to `/uploads`, but `@fastify/static` only serves `/public`. When the host display attempts to render builder photo spotlights during the results presentation, all image requests return HTTP 404.
* **Rationale:** The central display cannot spotlight builds if the image upload directory is not statically mounted.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Registering a second `@fastify/static` plugin instance rooted at `/uploads` with route prefix `/uploads/` cleanly resolves photo rendering.
* ***Proposed Edit:***
  * Location: Section 4 (`src/server.ts`)
  * Change: Mount a second `@fastify/static` instance serving `/uploads` at prefix `/uploads/` with `decorateReply: false`, and add `fs.mkdirSync(UPLOAD_DIR, { recursive: true })` during server initialization.

---

### ACT-04: Adopt Pure Client-Side Staging; Eliminate Remote Deletion Endpoints [`egm-zoom-out` / `egm-structural`] - Severity: Blocker
* **Affected Scope:** [Lines 54-56, 181-183, 340-345](docs/designs/lego_opininer.md#L54-L56) (CUJ 2, Section 3 REST Endpoints, & Section 9 `src/routes/submissions.ts`)
* **Discrepancy Description:** The specification mixes client-side canvas staging with stateful remote photo deletion (`DELETE /api/submissions/:photoId`), creating ambiguity in `photoId` generation, intermediate upload state tracking, and network cleanup.
* **Rationale:** In a casual local game, managing individual photo IDs and remote deletions over local Wi-Fi is massive over-engineering.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Pure client-side staging stores compressed photos in mobile browser memory. The user uploads their final selection in a single atomic multipart POST. If they resubmit before evaluation, the backend idempotently replaces their files.
* ***Proposed Edit:***
  * Location: CUJ 2, Section 3, Section 8, and Section 9
  * Change: Remove `DELETE /api/submissions/:photoId`. Specify that `POST /api/submissions` receives the complete batch of 1–2 photos and idempotently overwrites any previous photos for that `clientToken`.

---

### ACT-05: Implement Explicit "Begin Ceremony" User Gesture for Web Speech Autoplay [`egm-inventive-catalyst` / `egm-design`] - Severity: Blocker
* **Affected Scope:** [Lines 232-243, 355-358](docs/designs/lego_opininer.md#L232-L243) (Section 6: Web Speech Narration Engine & `public/host/host.js`)
* **Discrepancy Description:** Modern desktop browsers block `speechSynthesis.speak()` when invoked asynchronously from an SSE event handler because the original click user gesture has expired.
* **Rationale:** Browser security policies prevent unprompted audio autoplay without an immediate user gesture.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Displaying a prominent "Begin Award Ceremony" button on the host screen when evaluation completes provides the required direct user gesture while giving the emcee control over when the commentary starts.
* ***Proposed Edit:***
  * Location: Section 6 (Web Speech Narration Engine), CUJ 3, and Section 10 (`public/host/index.html`)
  * Change: When `EVALUATION_COMPLETED` is received, transition the host screen to a "Results Ready" view with a prominent "Begin Award Ceremony" button. Clicking this button triggers the spotlight carousel and starts Web Speech audio playback.

---

### ACT-06 & ACT-10: Harden LAN IP Resolution & Backend-Rendered QR Code [`egm-zoom-out` / `egm-implementation-readiness`] - Severity: Major
* **Affected Scope:** [Lines 79-80, 314-318, 355-358](docs/designs/lego_opininer.md#L79-L80) (System Topology, `src/server.ts`, and `public/host/host.js`)
* **Discrepancy Description:** Naive `os.networkInterfaces()` selects virtual interfaces (Docker, WSL, VPNs), and vanilla browser `host.js` cannot import the npm `qrcode` package without a frontend bundler.
* **Rationale:** Phones fail to connect if virtual IPs are encoded, and client-side module imports fail in unbundled browser scripts.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Server-side IP filtering coupled with server-side QR data URL generation makes pairing robust and removes client bundling dependencies.
* ***Proposed Edit:***
  * Location: Section 1, Section 3, Section 4 (`src/server.ts`), and Section 11 (`public/host/host.js`)
  * Change: Update `src/server.ts` to filter for active Wi-Fi adapters and respect `HOST_IP`. Include `joinUrl` and backend-generated `qrDataUrl` (via `QRCode.toDataURL(joinUrl)`) in `GET /api/round`. `host.js` simply renders `<img src="${data.qrDataUrl}">`.

---

### ACT-07: Add Lightweight `POST /api/join` Endpoint for Lobby Presence [`egm-structural` / `egm-comprehension`] - Severity: Major
* **Affected Scope:** [Lines 129, 140-150, 175-183](docs/designs/lego_opininer.md#L129) (Section 2: State Machine & Section 3: REST Endpoints)
* **Discrepancy Description:** The lobby screen asserts that players join and claim nicknames before building, but no registration endpoint exists prior to photo submission.
* **Rationale:** The host screen cannot display joined player counts in the lobby without a join endpoint.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** A lightweight `POST /api/join` registers presence in memory and broadcasts `PARTICIPANT_JOINED` / `participantCount` to the host screen via SSE.
* ***Proposed Edit:***
  * Location: Section 3 (REST Endpoints), Section 8 (`src/routes/round.ts`), and Section 14 (`public/join/join.js`)
  * Change: Add `POST /api/join` accepting `{ clientToken: string, nickname: string }`. If nickname is a duplicate, server appends ` (2)`. Broadcasts updated `participantCount` to `/host`.

---

### ACT-08: Simplify State Machine to 4 States; Consolidate Evaluation Trigger [`egm-zoom-out` / `egm-comprehension`] - Severity: Major
* **Affected Scope:** [Lines 118-127, 178-179, 335-336](docs/designs/lego_opininer.md#L118-L127) (Section 2: State Machine & Section 8: `src/routes/round.ts`)
* **Discrepancy Description:** Having separate `ROUND_LOCKED` and `AI_DELIBERATING` states and separate `POST /api/round/lock` and `POST /api/round/evaluate` endpoints adds redundant boilerplate with no gameplay justification.
* **Rationale:** In party gameplay, the host clicks a single "Start Evaluation" button that simultaneously freezes uploads and initiates Gemini evaluation.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Collapsing into 4 states (`LOBBY` ➔ `BUILDING` ➔ `EVALUATING` ➔ `SHOWCASE`) eliminates redundant endpoints and simplifies state guards.
* ***Proposed Edit:***
  * Location: Section 2, Section 3, Section 5, and Section 8
  * Change: Replace `BUILDING_ACTIVE` with `BUILDING`, merge `ROUND_LOCKED` and `AI_DELIBERATING` into `EVALUATING`. Remove `POST /api/round/lock`. `POST /api/round/evaluate` atomically locks uploads and triggers evaluation.

---

### ACT-09: Cap Photo Submissions to 2 Photos Per Builder [`egm-zoom-out`] - Severity: Major
* **Affected Scope:** [Lines 11, 26, 184-200, 201-231](docs/designs/lego_opininer.md#L11) (Overview, Goals, Section 4 & Section 5)
* **Discrepancy Description:** 5 photos across 8 participants sends up to 40 images in a single Gemini prompt, ballooning payload size to 10 MB and increasing latency beyond 15–20s.
* **Rationale:** Capping uploads to 2 photos per builder (1 hero overview + 1 detail close-up) keeps party turnaround under 8 seconds.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Two photos are optimal for evaluating LEGO builds while maintaining rapid party pacing.
* ***Proposed Edit:***
  * Location: Overview, Goals, Section 3, Section 4, Section 5, and Section 13
  * Change: Update photo limit from 5 to 2 photos per builder.

---

### ACT-11: Define SSE `EVALUATION_FAILED` Schema and Host Retry Flow [`egm-structural` / `egm-implementation-readiness`] - Severity: Major
* **Affected Scope:** [Lines 137-174, 336-337](docs/designs/lego_opininer.md#L137-L174) (Section 3: Real-Time Contract & Section 8: `src/routes/round.ts`)
* **Discrepancy Description:** If the Gemini API call times out or fails, clients remain frozen in deliberation with no failure SSE event or retry mechanism.
* **Rationale:** Transient API timeouts require graceful error events and a host retry flow.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Broadcasting `EVALUATION_FAILED` allows the host UI to display a clear error card with a "Retry Evaluation" button.
* ***Proposed Edit:***
  * Location: Section 3, Section 8, and Section 10
  * Change: Add SSE event `EVALUATION_FAILED` (`{ type: "EVALUATION_FAILED", payload: { error: string, retryable: boolean } }`). On failure, backend reverts state to `BUILDING` (with uploads locked) and host screen shows a Retry button.

---

### ACT-12: Create Dedicated `src/types.ts` and `src/data/prompts.json` Files [`egm-implementation-readiness`] - Severity: Major
* **Affected Scope:** [Lines 300-403](docs/designs/lego_opininer.md#L300-L403) (Detailed Implementation Plan)
* **Discrepancy Description:** Core data interfaces were scattered across prose descriptions, and 50+ challenge prompt strings were inlined in route controllers.
* **Rationale:** Centralizing shared TypeScript interfaces and extracting prompt data ensures clean modular separation.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Adding `src/types.ts` and `src/data/prompts.json` directly unblocks implementation without design ambiguity.
* ***Proposed Edit:***
  * Location: Section Target Files to Create/Modify
  * Change: Add `src/types.ts` (defining `RoundState`, `ParticipantSubmission`, `ServerEvent`, `GeminiEvaluationResponse`) and `src/data/prompts.json` (50+ curated challenge prompts).

---

### ACT-13: Configure `"type": "module"`, Add Missing Types & SSE Socket Teardown [`egm-codebase-details`] - Severity: Major
* **Affected Scope:** [Lines 302-309, 322-325](docs/designs/lego_opininer.md#L302-L309) (`package.json`, `tsconfig.json`, `src/sse.ts`)
* **Discrepancy Description:** Missing `@types/node` and `@types/qrcode` causes compiler errors; missing `"type": "module"` causes ESM runtime errors; unpruned closed SSE sockets cause memory leaks.
* **Rationale:** TypeScript NodeNext projects require `"type": "module"` and type definitions for Node builtins.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Standard Node.js ESM configuration and clean socket event listener teardown ensure compilation and stability.
* ***Proposed Edit:***
  * Location: Section 1 (`package.json`) and Section 6 (`src/sse.ts`)
  * Change: Add `"type": "module"`, `@types/node`, `@types/qrcode` to `package.json`. Add `req.raw.on('close')` stream pruning in `src/sse.ts`.

---

### ACT-14: Resolve AP Isolation & Dual-Band Routing with In-App Guidance [`egm-design`] - Severity: Major
* **Affected Scope:** [Lines 42-43, 75-98](docs/designs/lego_opininer.md#L42-L43) (Open Questions & System Topology)
* **Discrepancy Description:** Guest Wi-Fi AP isolation blocks peer-to-peer traffic, which was noted in Open Questions but left unresolved in the architecture.
* **Rationale:** Clear in-app guidance prevents user frustration on networks where AP isolation is active.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Adding prominent instructions below the QR code directly addresses the risk and resolves Open Question 1.
* ***Proposed Edit:***
  * Location: Open Questions & Section 10 (`public/host/index.html`)
  * Change: Mark Open Question 1 as resolved. Add an on-screen advisory banner beneath the QR code: *"Ensure all phones are connected to [Wi-Fi Network Name], not Guest Wi-Fi. If connection times out, disable AP Isolation on your router."*

---

### ACT-15: Reject Server Disk Persistence [`egm-zoom-out`] - Severity: Nit
* **Affected Scope:** [Lines 37, 284](docs/designs/lego_opininer.md#L37) (Non-Goal 4 & Non-Functional Requirements)
* **Discrepancy Description:** Initial Zoom Out Finding 5 proposed adding disk serialization (`current_round.json`) for round state.
* **Rationale:** The Node.js server process runs independently of the browser tab. Refreshing the host browser does not wipe server memory.
* ***AI Suggestion:*** CONTEST
* ***Justification:** The finding was based on a false premise that closing or refreshing the host browser kills server memory. The Node.js process retains in-memory state, and the host UI rehydrates via `GET /api/round`. Adding disk persistence violates Non-Goal 37 and adds unnecessary complexity for a casual party game.
* ***Proposed Edit:***
  * None. Maintain strictly in-memory state.

---

### ACT-16: Mobile Client Storage & Camera Flexibility [`egm-inventive-catalyst` / `egm-zoom-out`] - Severity: Nit
* **Affected Scope:** [Lines 294-295, 368](docs/designs/lego_opininer.md#L294-L295) (Non-Functional Requirements & `public/join/index.html`)
* **Discrepancy Description:** `sessionStorage` is lost if a user re-scans the QR code into a new browser tab, and `capture="environment"` forces camera viewfinder mode, blocking gallery selection.
* **Rationale:** `localStorage` keyed by `roundId` survives tab switches, and removing `capture="environment"` allows choosing existing photos.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Standard mobile web usability enhancement with zero architectural complexity.
* ***Proposed Edit:***
  * Location: Section 13 (`public/join/index.html`) and Section 14 (`public/join/join.js`)
  * Change: Store `clientToken` and `nickname` in `localStorage` keyed by `roundId`. Remove `capture="environment"` from the file input to permit both live capture and gallery selection.

---

### ACT-17: Natural Emcee Speech Pacing [`egm-style`] - Severity: Nit
* **Affected Scope:** [Lines 236-238](docs/designs/lego_opininer.md#L236-L238) (Section 6: Web Speech Narration Engine)
* **Discrepancy Description:** Firing sentence chunks without inter-sentence pauses produces machine-gun robotic speech.
* **Rationale:** Natural emcee delivery requires short pauses between sentences.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Splitting via `Intl.Segmenter` and adding a 300ms pause delay before speaking subsequent chunks gives natural breathing room.
* ***Proposed Edit:***
  * Location: Section 6 & Section 11 (`public/host/host.js`)
  * Change: Specify `Intl.Segmenter` for sentence chunking with a 300ms `setTimeout` delay between queued utterances.

---

### ACT-18: Build & Lint Script Modernization [`egm-codebase-details` / `egm-style`] - Severity: Nit
* **Affected Scope:** [Lines 302-305, 407-415](docs/designs/lego_opininer.md#L302-L405) (`package.json` & Verification Plan)
* **Discrepancy Description:** Deprecated `npx eslint . --ext .ts,.js` fails in ESLint 9+, and `npm run build` was ambiguous about emit vs typecheck.
* **Rationale:** Clean npm scripts and modern CLI syntax ensure automated verification passes without errors.
* ***AI Suggestion:*** PROPOSE FIX
* ***Justification:** Standardizing `"build": "tsc -p tsconfig.json"` and `"typecheck": "tsc --noEmit"` conforms to standard TypeScript conventions.
* ***Proposed Edit:***
  * Location: Section 1 (`package.json`) and Verification Plan
  * Change: Standardize npm scripts and update lint command to `npx eslint .`.
