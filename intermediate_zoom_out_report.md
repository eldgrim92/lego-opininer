# Intermediate Zoom Out Review Report (Step 8)

**Target Document:** `docs/designs/lego_opininer.md` (lines 1–425)  
**Standard Applied:** Zoom-Out Standard (`Simplicity, YAGNI, Ergonomics, Anti-Weeds, Code Minimization`)  
**Context:** Cross-evaluation of `zoom_out_report.md`, `comprehension_report.md`, and `critic_report.md`.

---

## Executive Summary & High-Altitude Assessment

Across Steps 5–7, the reviews surfaced critical technical vulnerabilities (TTS language desynchronization, browser speech autoplay blocking, LAN IP detection, and ambiguous upload contracts). However, several proposed mitigations risk introducing **accidental complexity, over-engineering, and YAGNI violations** into what is fundamentally an ephemeral, casual 6-to-8-person living-room party game.

The system's core strength is its zero-install, zero-auth, hub-and-spoke simplicity (vanilla HTML/JS/CSS served by Fastify, native Web Speech, and single-batch Gemini 2.0 Flash judging). At this intermediate milestone, we must vigorously defend this minimalism:
1. **Eliminate remote photo deletion endpoints** in favor of 100% client-side staging and idempotent batch submission.
2. **Collapse redundant intermediate states** (`ROUND_LOCKED` vs `AI_DELIBERATING`) and endpoints into a single atomic action.
3. **Reject premature server-side disk persistence**; the Node.js server's in-memory state already survives host browser refreshes.
4. **Prevent heavy authentication/conflict handshakes** for nickname selection.
5. **Enforce photo limits (2–3 max)** to avoid token bloat and latency spikes.

---

## Prioritized Simplicity & Ergonomics Findings

### 1. Over-Engineered Remote Photo Deletion API vs. Pure Client-Side Staging
* **Severity:** 🔴 Blocker
* **Affected Scope:** Section 3 (lines 181–183), Section 9 (`src/routes/submissions.ts`, lines 343–345), and Critic Report Finding 4
* **Simplicity Rationale:**  
  The current design and Critic Finding 4 wrestle with `DELETE /api/submissions/:photoId` and remote photo IDs. Having the backend manage individual photo slot IDs, intermediate photo states, remote deletion endpoints, and orphan image cleanup over home Wi-Fi is massive over-engineering for a casual game.  
  * **Contrarian Recommendation:** Adopt **100% Client-Side Staging**. In the mobile browser, photos live in memory/Canvas. The user snaps photos, previews thumbnails, and swaps or deletes them locally on their phone. When satisfied, they tap "Submit Build", dispatching a single atomic multipart `POST /api/submissions`. If a player wants to change their submission before evaluation begins, re-submitting simply overwrites their existing photos idempotently using their `clientToken`.  
  * **Code Reduction:** Completely eliminates `DELETE /api/submissions/:photoId`, photo ID generation, and deletion test suites.

---

### 2. Over-Engineered Lobby Registration & 409 Conflict Handshake
* **Severity:** 🟡 Major
* **Affected Scope:** Section 2 (`LOBBY`, line 129), Section 3 (lines 175–183), Critic Finding 2, and Comprehension Finding 5
* **Simplicity Rationale:**  
  Critic Finding 2 recommends a stateful registration endpoint (`POST /api/participants`) with HTTP 409 Conflict detection and token issuance to handle duplicate nicknames (e.g., two guests named "Alex"). In a casual living room gathering of 4–8 friends, treating nicknames like unique database primary keys with 409 conflict negotiation violates Non-Goal 34 (No Accounts/Auth) and adds unnecessary protocol ceremony.  
  * **Contrarian Recommendation:** Keep registration dead simple. When a user opens `/join`, their browser generates a random `clientToken` (UUID stored in `localStorage`). They enter their nickname and tap "Join" or directly proceed to the build screen. The mobile client sends a lightweight `POST /api/join` `{ clientToken, nickname }` which simply registers presence and increments the host's lobby counter. If two friends pick "Alex", the server simply appends a suffix (e.g., "Alex (2)") or displays both. Social coordination solves nickname collision at a party without cryptographic or transaction-level validation.

---

### 3. Redundant Intermediate State (`ROUND_LOCKED`) & Endpoint Fragmentation
* **Severity:** 🟡 Major
* **Affected Scope:** Section 2 (lines 118–127), Section 3 (lines 178–179), Section 8 (lines 335–336), and Comprehension Finding 4
* **Simplicity Rationale:**  
  The design specifies two separate states (`ROUND_LOCKED` and `AI_DELIBERATING`) and two separate endpoints (`POST /api/round/lock` and `POST /api/round/evaluate`). In actual party gameplay (CUJ 3 and UI line 351), the host has a single button: "Start Evaluation". There is no gameplay journey where the game sits in a frozen, non-evaluating locked state. Having separate states and endpoints introduces boilerplate guards, extra SSE events, and test inconsistencies (as spotted in Comprehension Finding 4 where `tests/state.test.ts` omitted `AI_DELIBERATING`).  
  * **Contrarian Recommendation:** Collapse the lifecycle into 4 clean states:  
    `LOBBY` ➔ `BUILDING` ➔ `EVALUATING` ➔ `SHOWCASE` (➔ `LOBBY`).  
    Clicking "Start Evaluation" atomically locks new submissions and triggers the Gemini request via a single `POST /api/round/evaluate` endpoint.

---

### 4. Excessive Multimodal Image Batching (Unpruned 5-Photo Limit)
* **Severity:** 🟡 Major
* **Affected Scope:** Overview (line 11), Goal 2 (line 26), Section 4 (lines 184–200), Section 5 (lines 201–231)
* **Simplicity Rationale:**  
  Despite Initial Zoom Out Finding 4, the specification still specifies up to 5 photos per participant. For 8 players, bundling 40 high-resolution images into a single synchronous Gemini prompt produces a ~10 MB payload, pushes API deliberation times beyond 15–25 seconds, increases token cost, and overwhelms the vision model's comparative focus.  
  * **Contrarian Recommendation:** Strictly cap uploads to **2 photos per builder** (1 hero build overview + 1 close-up detail). For an 8-player party, 16 images total ~3.5 MB, drops Gemini inference latency down to 6–8 seconds, speeds up client canvas processing, and keeps the party flow fast and punchy without compromising judging depth.

---

### 5. False Premise: Premature Server Disk Persistence (`current_round.json`)
* **Severity:** 🟡 Major
* **Affected Scope:** Initial Zoom Out Report Finding 5 vs. Non-Goal 37 (lines 37, 284)
* **Simplicity Rationale:**  
  Initial Zoom Out Finding 5 recommended adding file-based round persistence (`.tmp/current_round.json`) on the premise that "if the host accidentally refreshes or closes the tab... all participant photos and round state are permanently lost."  
  This is an architectural false alarm. The Node.js server process (`src/server.ts`, `src/state.ts`) runs independently of the host browser tab. If the host refreshes their browser, the in-memory state on the server remains completely intact! The host page simply reconnects to `/api/events` and re-fetches `GET /api/round`. Adding disk serialization, file locks, and crash rehydration violates Non-Goal 37 (strictly in-memory state) and adds unnecessary operational surface area for a 15-minute party game.  
  * **Contrarian Recommendation:** Explicitly reject disk persistence. Maintain round state strictly in Node.js memory. If the host browser tab refreshes, it seamlessly resynchronizes from `GET /api/round`.

---

### 6. Audio Autoplay Compliance as Party Dramaturgy ("Reveal Results" Button)
* **Severity:** 🟢 Nit
* **Affected Scope:** Section 6 (lines 232–243), Critic Finding 3, and Initial Zoom Out Finding 2
* **Simplicity Rationale:**  
  To bypass browser autoplay restrictions that block asynchronous `speechSynthesis.speak()`, engineers often resort to synthetic hacks (hidden silent audio pings, complex unlock listeners).  
  * **Contrarian Recommendation:** Solve the technical hurdle with game-show ergonomics. When Gemini finishes evaluation, the host screen enters a "Results Ready" state with a prominent **"Begin Award Ceremony"** button. The host gathers everyone's attention around the TV and clicks the button. This direct user gesture natively satisfies the browser's autoplay security model while providing the emcee with essential dramatic control over when the commentary starts.

---

### 7. Minimalist Multimodal Image Framing in Prompt
* **Severity:** 🟢 Nit
* **Affected Scope:** Section 5 (lines 201–230), Critic Finding 1, and Comprehension Finding 7
* **Simplicity Rationale:**  
  Critic Finding 1 and Comprehension Finding 7 rightly noted the need to correlate images with builder nicknames in the Gemini request. However, this must not devolve into complex multipart framing protocols or separate metadata schemas.  
  * **Contrarian Recommendation:** Keep the prompt packaging dead simple. In the Gemini `contents` array, interleave each builder's images with a plain text marker:  
    `{ text: "Builder: Patryk (Photo 1 of 2)" }, { inlineData: { mimeType: "image/jpeg", data: "..." } }`.  
    Instruct Gemini in the system prompt: *"Each builder's photos are labeled with 'Builder: <name>'. Group your analysis by builder."* This requires zero custom parsing logic.

---

## Architectural Verdict & Next Steps

The design is structurally sound and avoids heavy frontend/backend frameworks. By adopting the simplifications above:
1. Two redundant API endpoints (`POST /api/round/lock`, `DELETE /api/submissions/:photoId`) are eliminated.
2. The state machine drops from 5 states to 4 clean states.
3. Network and Gemini payload volumes decrease by 60% (capping at 2 photos/player).
4. No database or disk persistence machinery is needed.

The document is ready for consolidation into its final revised state.
