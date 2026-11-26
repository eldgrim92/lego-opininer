# Consolidated Review Report: Lego-Opininer

**Target Document:** `docs/designs/lego_opininer.md`  
**Review Protocol:** EGM Uninterrupted Goldfish Review Protocol (Stages 5, 6, 7, 8, and 9)  
**Date:** 2026-11-20  
**Author:** Patryk Straś  

---

## 1. Executive Summary

A comprehensive multi-lens evaluation of `docs/designs/lego_opininer.md` was executed across all five specialized review stages:
* **Stage 5 (Initial Zoom Out)**: `egm-zoom-out`, `egm-inventive-catalyst`
* **Stage 6 (Comprehension Test)**: `egm-comprehension`
* **Stage 7 (Critic Review)**: `egm-design`, `egm-structural`, `egm-style`
* **Stage 8 (Intermediate Zoom Out)**: `egm-zoom-out`
* **Stage 9 (Implementation Readiness Test)**: `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`

The core concept—a zero-auth, local-network party game utilizing mobile web cameras, central host screen coordination, multimodal Gemini judging, and native browser speech narration—was affirmed as sound and compelling. The review panel identified critical failure modes and over-engineering risks that have been consolidated into actionable remediations below.

---

## 2. Traceability Matrix

| Raw Finding ID | Originating Stage & Lens | Priority | Consolidated Action Item |
| :--- | :--- | :--- | :--- |
| **Z5-1, C6-1** | Stage 5 & 6 (Catalyst / Comprehension) | 🔴 Blocker | **ACT-01**: Align Host TTS Voice Language with Gemini Evaluation Prompt |
| **C6-7, R7-1, Z8-7** | Stage 6, 7 & 8 (Comprehension / Design / Zoom-Out) | 🔴 Blocker | **ACT-02**: Define Deterministic Multimodal Image-to-Nickname Delimiters |
| **I9-1** | Stage 9 (Implementation Readiness / Details) | 🔴 Blocker | **ACT-03**: Mount Static Route for `/uploads` Directory on Fastify Server |
| **C6-2, R7-4, Z8-1, I9-2** | Stage 6, 7, 8 & 9 (All Stages) | 🔴 Blocker | **ACT-04**: Adopt Pure Client-Side Staging; Eliminate Remote Deletion Endpoints |
| **Z5-2, R7-3, Z8-6** | Stage 5, 7 & 8 (Catalyst / Design / Zoom-Out) | 🔴 Blocker | **ACT-05**: Implement Explicit "Begin Ceremony" User Gesture for Web Speech Autoplay |
| **Z5-3, C6-3** | Stage 5 & 6 (Zoom-Out / Comprehension) | 🟡 Major | **ACT-06**: Harden LAN IP Resolution & Provide Backend-Rendered QR Data URL |
| **C6-5, R7-2, Z8-2** | Stage 6, 7 & 8 (Comprehension / Structural / Zoom-Out) | 🟡 Major | **ACT-07**: Add Lightweight `POST /api/join` Endpoint for Lobby Presence |
| **Z5-6, C6-4, Z8-3** | Stage 5, 6 & 8 (Zoom-Out / Comprehension) | 🟡 Major | **ACT-08**: Simplify State Machine to 4 States; Consolidate Evaluation Trigger |
| **Z5-4, Z8-4** | Stage 5 & 8 (Zoom-Out Minimalism) | 🟡 Major | **ACT-09**: Cap Photo Submissions to 2 Photos Per Builder |
| **I9-3** | Stage 9 (Implementation Readiness / Details) | 🟡 Major | **ACT-10**: Decouple Browser QR Generation via Backend `toDataURL` Endpoint |
| **R7-5, I9-4** | Stage 7 & 9 (Structural / Implementation) | 🟡 Major | **ACT-11**: Define SSE `EVALUATION_FAILED` Schema and Host Retry Flow |
| **I9-5, I9-8** | Stage 9 (Implementation Readiness / Details) | 🟡 Major | **ACT-12**: Create Dedicated `src/types.ts` and `src/data/prompts.json` Files |
| **I9-6, I9-7** | Stage 9 (Codebase Details) | 🟡 Major | **ACT-13**: Configure `"type": "module"`, Add Missing Types & SSE Socket Teardown |
| **R7-6** | Stage 7 (Design Critic) | 🟡 Major | **ACT-14**: Resolve AP Isolation & Dual-Band Routing with In-App Guidance |
| **Z5-5, Z8-5** | Stage 5 & 8 (Zoom-Out Resolution) | 🟢 Nit | **ACT-15**: Reject Server Disk Persistence; Rely on In-Memory State & Reconnect |
| **Z5-7, Z5-8** | Stage 5 (Catalyst / Zoom-Out) | 🟢 Nit | **ACT-16**: Switch Mobile Storage to `localStorage` & Remove `capture="environment"` |
| **R7-8** | Stage 7 (Style / Pacing) | 🟢 Nit | **ACT-17**: Use `Intl.Segmenter` with 300ms Delay for Natural Emcee Speech Pacing |
| **I9-9, I9-10, I9-12** | Stage 9 (Details / Style) | 🟢 Nit | **ACT-18**: Modernize ESLint Command, Standardize Build Scripts, Auto-Create Dirs |

---

## 3. Consolidated Action Items & Technical Remediations

### 🔴 Blockers

#### ACT-01: Align Host TTS Voice Language with Gemini Evaluation Prompt
* **Problem**: The host selects a language/voice from `speechSynthesis.getVoices()`, but the Gemini prompt is hardcoded in English. English text spoken by non-English voices (e.g. Polish, German) produces unintelligible audio.
* **Remediation**:
  * Pass `language: string` (e.g., `"pl"`, `"en"`, `"de"`) inside the `POST /api/round/evaluate` request body.
  * In `src/gemini.ts`, dynamically append language instructions to the system prompt: *"Generate all critiques, positive highlights, creative superlatives, and the winner announcement entirely in {{language}}."*

#### ACT-02: Define Deterministic Multimodal Image-to-Nickname Delimiters
* **Problem**: All images are sent to Gemini in a single prompt. Without clear visual-textual attribution, Gemini cannot correlate which photos belong to which builder, risking misattribution of critiques.
* **Remediation**:
  * In `src/gemini.ts`, assemble the `contents` array by interleaving textual headers before each builder's images:
    ```ts
    contents.push({ text: `--- Builder: ${submission.nickname} (Photo ${i + 1} of ${total}) ---` });
    contents.push({ inlineData: { mimeType: 'image/jpeg', data: base64Data } });
    ```
  * Instruct the Gemini system prompt: *"Each builder's photos are prefaced with '--- Builder: <nickname> ---'. Group your evaluation strictly by these nicknames."*

#### ACT-03: Mount Static Route for `/uploads` Directory on Fastify Server
* **Problem**: Uploaded participant images are saved to `/uploads`, but `src/server.ts` only mounted `@fastify/static` for `/public`. The host screen cannot render participant photo thumbnails or spotlight carousels (HTTP 404).
* **Remediation**:
  * Register a second static instance in `src/server.ts` serving `root: path.join(__dirname, '../uploads')` with `prefix: '/uploads/'`.
  * Ensure `fs.mkdirSync(UPLOAD_DIR, { recursive: true })` runs at server startup.

#### ACT-04: Adopt Pure Client-Side Staging; Eliminate Remote Deletion Endpoints
* **Problem**: Managing individual photo IDs and remote deletions (`DELETE /api/submissions/:photoId`) adds unnecessary stateful complexity, socket traffic, and orphan file tracking.
* **Remediation**:
  * Adopt pure client-side staging on mobile devices. Photos are compressed and stored locally in browser memory/Canvas.
  * Mobile users can add, preview, swap, or delete photos locally with zero network traffic.
  * Tapping "Submit Build" sends the final batch of photos in a single atomic `POST /api/submissions` call.
  * If a user resubmits before evaluation, the backend idempotently replaces any existing photos associated with their `clientToken`.
  * Completely remove `DELETE /api/submissions/:photoId` from the specification.

#### ACT-05: Implement Explicit "Begin Ceremony" User Gesture for Web Speech Autoplay
* **Problem**: Modern browsers block `window.speechSynthesis.speak()` when triggered asynchronously from an SSE event message handler because the original click user gesture has expired.
* **Remediation**:
  * When Gemini completes evaluation, the host screen enters a "Results Ready" view displaying a prominent **"Begin Award Ceremony"** button.
  * When the host clicks the button, the click event synchronously triggers speech playback, satisfying the browser's autoplay security policies while granting the host emcee pacing control.

---

### 🟡 Majors

#### ACT-06 & ACT-10: Harden LAN IP Resolution & Backend-Rendered QR Code
* **Problem**: Naive `os.networkInterfaces()` grabs virtual adapter IPs (Docker, VPN), and vanilla browser `host.js` cannot import npm package `qrcode` without a bundler.
* **Remediation**:
  * In `src/server.ts`, filter interfaces: prioritize Wi-Fi names (`en0`, `wlan0`), match private subnets (`192.168.x.x`, `10.x.x.x`), ignore virtual adapters (`docker*`, `veth*`, `tailscale*`), and respect `process.env.HOST_IP`.
  * Compute `joinUrl = http://${lanIp}:${port}/join`.
  * Generate the pairing QR code server-side using `QRCode.toDataURL(joinUrl)`.
  * Return `joinUrl` and `qrDataUrl` in `GET /api/round`, allowing `host.js` to render `<img src="${qrDataUrl}">` with zero client-side dependencies.

#### ACT-07: Add Lightweight `POST /api/join` Endpoint for Lobby Presence
* **Problem**: The lobby UI expects real-time participant counts as players join, but nicknames were only submitted during photo upload in `BUILDING_ACTIVE`.
* **Remediation**:
  * Add `POST /api/join` accepting `{ clientToken: string, nickname: string }`.
  * The server registers the participant in memory and broadcasts an updated `participantCount` to the host screen via SSE.
  * If duplicate nicknames occur, the server transparently appends a numeric suffix (e.g., "Patryk (2)").

#### ACT-08: Simplify State Machine to 4 States; Consolidate Evaluation Trigger
* **Problem**: Separate `ROUND_LOCKED` and `AI_DELIBERATING` states and separate `POST /api/round/lock` and `POST /api/round/evaluate` endpoints add redundant boilerplate.
* **Remediation**:
  * Simplify the lifecycle to 4 states: `LOBBY` ➔ `BUILDING` ➔ `EVALUATING` ➔ `SHOWCASE` (➔ `LOBBY`).
  * Clicking "Start Evaluation" triggers `POST /api/round/evaluate`, which atomically closes submissions and dispatches the Gemini request.

#### ACT-09: Cap Photo Submissions to 2 Photos Per Builder
* **Problem**: Allowing 5 photos for 8 players sends up to 40 images (10 MB payload), increasing Gemini latency beyond 15–20s and diluting comparative focus.
* **Remediation**:
  * Set a strict limit of **2 photos** per participant (1 hero build overview + 1 detail close-up).
  * Reduces total party payload to ~3.5 MB and cuts Gemini deliberation turnaround to <8 seconds.

#### ACT-11: Define SSE `EVALUATION_FAILED` Schema and Host Retry Flow
* **Problem**: Transient Gemini timeouts or 429 errors strand the host screen on the deliberation animation with no error event or recovery path.
* **Remediation**:
  * Add SSE event `EVALUATION_FAILED` (`{ error: string, retryable: true }`).
  * On failure, backend reverts state to `BUILDING` (locked) and the host screen displays a "Retry Evaluation" button.

#### ACT-12: Create Dedicated `src/types.ts` and `src/data/prompts.json` Files
* **Problem**: Domain interfaces were fragmented across files, and 50+ prompt strings were inlined in route controllers.
* **Remediation**:
  * Add `src/types.ts` defining `RoundState`, `ParticipantSubmission`, `ServerEvent`, and `GeminiEvaluationResponse`.
  * Add `src/data/prompts.json` containing the curated list of 50+ party building prompts.

#### ACT-13: Configure `"type": "module"`, Add Missing Types & SSE Socket Teardown
* **Problem**: Missing `@types/node` and `@types/qrcode` broke strict compilation; missing `"type": "module"` caused NodeNext import errors; unpruned closed SSE sockets risked memory leaks.
* **Remediation**:
  * Add `"type": "module"` and required types to `package.json`.
  * In `src/sse.ts`, listen to `req.raw.on('close')` to immediately prune disconnected clients from the broadcast set.

#### ACT-14: Resolve AP Isolation & Dual-Band Routing with In-App Guidance
* **Problem**: Home guest networks enforce AP isolation, blocking phone-to-host traffic.
* **Remediation**:
  * Display an explicit advisory banner below the QR code on `/host`: *"Connect all phones to [Wi-Fi Network Name]. Do not use Guest Wi-Fi (AP Isolation blocks connection)."*

---

### 🟢 Nits

#### ACT-15: Reject Server Disk Persistence
* **Remediation**: Maintain state strictly in-memory. Node.js memory survives host browser tab reloads; `GET /api/round` provides full state rehydration upon page refresh.

#### ACT-16: Mobile Client Storage & Camera Flexibility
* **Remediation**:
  * Store `clientToken` and `nickname` in `localStorage` keyed by `roundId`.
  * Remove `capture="environment"` from file inputs so participants can choose between taking a live photo or picking an existing photo from their gallery.

#### ACT-17: Natural Emcee Speech Pacing
* **Remediation**: Split speech text using `Intl.Segmenter` and introduce a 300ms pause delay between utterance chunks to provide natural emcee breathing room.

#### ACT-18: Build & Lint Script Modernization
* **Remediation**:
  * Replace `npx eslint . --ext .ts,.js` with `npx eslint .`.
  * Standardize npm scripts: `"build": "tsc -p tsconfig.json"`, `"typecheck": "tsc --noEmit"`, `"dev": "tsx watch src/server.ts"`.

---

## 4. Final Document Status & Next Steps

All five Goldfish review stages are concluded, and individual report artifacts are saved in the project root:
* [zoom_out_report.md](file:///Users/patrykstras/Kodowanie/lego-opininer/zoom_out_report.md)
* [comprehension_report.md](file:///Users/patrykstras/Kodowanie/lego-opininer/comprehension_report.md)
* [critic_report.md](file:///Users/patrykstras/Kodowanie/lego-opininer/critic_report.md)
* [intermediate_zoom_out_report.md](file:///Users/patrykstras/Kodowanie/lego-opininer/intermediate_zoom_out_report.md)
* [implementation_readiness_report.md](file:///Users/patrykstras/Kodowanie/lego-opininer/implementation_readiness_report.md)
* [consolidated_review_report.md](file:///Users/patrykstras/Kodowanie/lego-opininer/consolidated_review_report.md)

The design document [lego_opininer.md](file:///Users/patrykstras/Kodowanie/lego-opininer/docs/designs/lego_opininer.md) is now ready to receive these consolidated remediations.
