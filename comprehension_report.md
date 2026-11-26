### What this proposes
Lego-Opininer proposes a zero-auth, hub-and-spoke party web application hosted locally on a computer to run casual LEGO building competitions. Participants join over local Wi-Fi by scanning an on-screen QR code on their smartphones, compress their build photos in-browser via HTML5 Canvas, and submit them before a host locks the round. The backend dispatches all images and the challenge prompt to Google Gemini 2.0 Flash in a single batched multimodal request, returning structured feedback and superlatives for each player alongside one grand winner. The host browser then presents the results sequentially using on-screen spotlight cards synchronized with spoken commentary through the native Web Speech API.

### How the existing system works, per this document
Per this document, existing casual LEGO competitions rely on informal human organization that suffers from subjective or awkward peer judging, high friction if native apps or user accounts are required, and local network saturation from uploading uncompressed smartphone photos over home Wi-Fi. In terms of software implementation, there is no pre-existing codebase; this greenfield design document specifies creating a new Node.js/TypeScript Fastify application managing state entirely in memory with temporary scratch storage and client-side web interfaces.

---

### Findings

#### Finding 1
* **Severity**: Major
* **Affected Scope**: Section 5 ("Gemini Multimodal Comparative Evaluation Contract", lines 201–231), Section 6 ("Web Speech Narration Engine & Pacing", lines 236–237), and Section 8 (`src/routes/round.ts`, lines 334–336)
* **Discrepancy Description & Rationale**: **Evaluation Language Mismatch Between Gemini and Web Speech API**.
Section 6 specifies a language and voice selection dropdown on `/host` allowing the emcee to select languages such as Polish, German, Spanish, or English (`window.speechSynthesis.getVoices()`). However, Section 5 defines an English-only Gemini prompt and JSON schema without specifying how the chosen language is communicated to Gemini or translated. Neither `POST /api/round/start` nor `POST /api/round/evaluate` accepts a language parameter, and `src/gemini.ts` does not include language instructions in the model prompt. If the host selects a non-English voice (e.g., Polish), the browser's TTS engine will attempt to pronounce English text using non-English phonetics (or fail), resulting in distorted audio. The document must define how the target language is passed from the host UI to the backend and instructed in the Gemini prompt.

#### Finding 2
* **Severity**: Major
* **Affected Scope**: Section 3 ("REST Endpoints", lines 181–183), Section 9 (`src/routes/submissions.ts`, lines 340–345), Section 14 (`public/join/join.js`, lines 372–375), and Section 416 (Line 416)
* **Discrepancy Description & Rationale**: **Undefined Submission Lifecycle and `photoId` Resolution for Deletions**.
There is ambiguity between batch submission and incremental photo uploads. CUJ 2 (lines 54–55) and `join.html`/`join.js` (lines 370, 374) describe a workflow where a user captures photos, selects/deletes them locally on canvas, and then taps a single "Submit Build" button sending 1–5 files via `POST /api/submissions`. However, Section 3 and Section 9 expose a `DELETE /api/submissions/:photoId` endpoint, and Verification Protocol #3 (line 416) tests deleting a single photo that decrements the server count in real-time. The document does not define the response payload of `POST /api/submissions` (i.e., whether/how `photoId`s are returned to the client), nor does it clarify whether photos are uploaded incrementally upon capture or in bulk upon clicking "Submit Build", leaving the mechanism for client photo deletion ambiguous.

#### Finding 3
* **Severity**: Major
* **Affected Scope**: Section 1 ("System Topology & Data Flow", lines 79–80), Section 8 (`src/routes/round.ts`, line 333), and Section 11 (`public/host/host.js`, line 357)
* **Discrepancy Description & Rationale**: **Undefined LAN IP Propagation to Host Screen QR Code Generator**.
Section 11 states that `host.js` renders the pairing QR code dynamically using the host server's LAN IP. If the host accesses the dashboard locally via `http://localhost:3000/host` or `http://127.0.0.1:3000/host`, client-side JavaScript has no access to the machine's local network IPv4 address (e.g. `192.168.1.50`). Section 4 (`src/server.ts`) resolves the LAN IP via Node.js `os.networkInterfaces()`, but only logs it to stdout. The document never defines how `host.js` retrieves this LAN IP or URL from the server (e.g., via `GET /api/round` or a dedicated config endpoint) to generate the mobile `/join` QR code.

#### Finding 4
* **Severity**: Major
* **Affected Scope**: Section 2 ("State Machine & Round Lifecycle", lines 118–127), Section 3 ("REST Endpoints", lines 178–179), Section 8 (`src/routes/round.ts`, lines 335–336), and Section 16 (`tests/state.test.ts`, line 383)
* **Discrepancy Description & Rationale**: **Inconsistent Round State Machine and Test Specification**.
In Section 2 (lines 121–124) and Section 8, the state machine requires transitioning through `BUILDING_ACTIVE` ➔ `ROUND_LOCKED` ➔ `AI_DELIBERATING` ➔ `SHOWCASE_RESULTS`. However, `tests/state.test.ts` (line 383) explicitly lists the verified transition sequence as `LOBBY ➔ BUILDING_ACTIVE ➔ ROUND_LOCKED ➔ SHOWCASE_RESULTS ➔ LOBBY`, completely omitting `AI_DELIBERATING`. Furthermore, Section 3 exposes separate endpoints `POST /api/round/lock` and `POST /api/round/evaluate`, but the UI specification (line 351) only provides a single "Start Evaluation" button. The document does not clarify whether clicking "Start Evaluation" calls `/api/round/lock` followed by `/api/round/evaluate`, or if `/api/round/evaluate` directly transitions from `BUILDING_ACTIVE` through `ROUND_LOCKED` to `AI_DELIBERATING`.

#### Finding 5
* **Severity**: Major
* **Affected Scope**: Section 2 ("State Machine & Round Lifecycle", line 129), CUJ 1 (line 50), Section 3 ("REST Endpoints", lines 175–183), Section 5 (`src/state.ts`, line 320), and Section 14 (`public/join/join.js`, lines 373–374)
* **Discrepancy Description & Rationale**: **Phantom Lobby Nickname Claiming / Missing Registration Endpoint**.
In Section 2 (`LOBBY`, line 129), the document asserts: "QR code is active on screen. Mobile users can join and claim a nickname." Similarly, CUJ 1 states players "enter their nicknames, and are greeted with a 5-slot photo upload interface". However, in Section 3 and Section 8, there is no endpoint for joining the session or registering a nickname (e.g., `POST /api/participants`). Nickname is only transmitted inside the multipart form of `POST /api/submissions` (line 181), and `src/state.ts` (line 320) explicitly "rejects photo uploads or deletions unless the state is strictly BUILDING_ACTIVE". As written, users cannot claim nicknames or join during the `LOBBY` phase because no API endpoint or SSE event exists for participant registration prior to photo submission in `BUILDING_ACTIVE`.

#### Finding 6
* **Severity**: Nit
* **Affected Scope**: Non-Functional Requirements ("Operational Resilience", line 294) and Section 14 (`public/join/join.js`, lines 373–375)
* **Discrepancy Description & Rationale**: **Unspecified Client State Recovery on Page Refresh**.
Line 294 notes that if a mobile device refreshes or sleeps, `sessionStorage` preserves `clientToken` and nickname to re-attach them. However, no endpoint provides a participant with their currently uploaded photos or submission status (`GET /api/round` only returns general counts). If a user refreshes the browser mid-round, the mobile client has no documented way to reconstruct which photo slots are filled or whether their build has already been marked as submitted.

#### Finding 7
* **Severity**: Nit
* **Affected Scope**: Section 5 ("Gemini Multimodal Comparative Evaluation Contract", lines 201–231) and Section 7 (`src/gemini.ts`, line 328)
* **Discrepancy Description & Rationale**: **Unspecified Multimodal Image-to-Nickname Demarcation Syntax**.
Section 7 states that photos are converted to base64 inline parts "grouped by builder nickname", but neither Section 5 nor Section 7 specifies the exact prompt syntax used to associate multiple images with a particular builder (e.g., prefixing parts with text markers like `"--- Photos for Builder: <nickname> ---"`). Without clear prompt framing, multimodal models can misattribute images across participants when evaluating 10–25 images in a single context window.
