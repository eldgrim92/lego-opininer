# Critic Review Report (Step 7)

**Target Document:** `docs/designs/lego_opininer.md` (`FeatureRange`, lines 1..297)
**Reviewers:** `egm-design`, `egm-structural`, `egm-style`
**Standards Applied:** `feature-spec-standard`

---

## Executive Summary
* **Total Findings**: 9
* **Severity Breakdown**:
  * 🔴 **Blocker**: 2
  * 🟡 **Major**: 4
  * 🟢 **Nit**: 3

---

## Prioritized Findings (Blockers -> Major -> Nits)

### 1. Unspecified Multimodal Image-to-Participant Association in Gemini Evaluation Request - Severity: 🔴 Blocker
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `Lines 201–230` (Section 5: Gemini Multimodal Comparative Evaluation Contract)
* **Discrepancy Description:** The design aggregates all participant builds into a single batched multimodal request to `gemini-2.0-flash`. With 1–5 photos per participant across 4–8 builders, 4 to 40 image parts will be passed in the API call. While Section 5 details the high-level system prompt and JSON schema, it completely omits the protocol for labeling, ordering, and attributing individual image parts to nicknames within the Gemini `contents` array. Without deterministic textual framing preceding each image part (e.g., `Builder: Patryk, Photo 1 of 3`), the multimodal model cannot reliably bind multiple perspectives to a specific builder, leading to identity confusion, hallucinated builders, or misattributed critiques.
* **Rationale & Recommendation:** Explicitly define the multimodal payload assembly structure in Section 5. Specify that each participant's set of compressed image blobs is sequentially prefaced with a clear textual delimiter (e.g., `{ text: "=== Builder: Patryk (Photo 1 of 2) ===" }, { inlineData: { mimeType: "image/jpeg", data: "..." } }`), and instruct the Gemini system prompt to evaluate builds using these explicit builder identifier tags.

---

### 2. Missing Participant Registration / Join Endpoint & Nickname Collision Handling - Severity: 🔴 Blocker
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `Lines 129, 140–150, 175–183` (Section 2: State Machine & Section 3: REST Endpoints)
* **Discrepancy Description:** CUJ 1 and the `LOBBY` state definition specify that mobile participants scan the QR code, claim a nickname, and increment the host's real-time `participantCount` before building starts. However, Section 3's REST API endpoint list contains zero registration endpoints (e.g., `POST /api/join` or `POST /api/participants`). Nicknames and client tokens only appear inside `POST /api/submissions`. As a result, the server has no way to track lobby participants or broadcast updated counts prior to photo submission. Additionally, the spec contains no validation or conflict resolution if two guests choose the same nickname (e.g., two guests named "Alex").
* **Rationale & Recommendation:** Add a dedicated registration endpoint to Section 3: `POST /api/participants` (Request: `{ nickname: string }`, Response: `{ clientToken: string }` or HTTP 409 Conflict if nickname is already claimed in the active session). Document that successful calls trigger an immediate SSE broadcast of `participantCount` to update the host lobby screen before any photos are uploaded.

---

### 3. Browser Autoplay & Speech Synthesis Lifecycle Blocking on Host Display - Severity: 🟡 Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `Lines 30, 232–243` (Goal 6 & Section 6: Web Speech Narration Engine & Pacing)
* **Discrepancy Description:** Section 6 assumes the host browser will automatically trigger spoken emcee audio via `window.speechSynthesis` when the Gemini structured evaluation arrives. Modern desktop browsers (Chromium, Safari) enforce strict Autoplay and audio lifecycle policies that block or silently suspend `speechSynthesis.speak()` unless directly preceded by an explicit user gesture (click/tap) within the page context. If the host initiates evaluation and leaves the laptop untouched, the browser may fail to vocalize the results. In addition, `speechSynthesis.getVoices()` is asynchronous in Chromium (`onvoiceschanged`), which risks speaking with an uninitialized or default robotic fallback voice if not pre-cached during the lobby stage.
* **Rationale & Recommendation:** Add an explicit user gesture requirement to the host workflow: the host UI should present a prominent "Start Showcase Presentation" or "Reveal Results" button upon evaluation receipt to satisfy browser user activation rules before audio playback begins. Pre-populate and cache `getVoices()` during host lobby mount, and add manual playback controls (Pause, Resume, Replay Builder, Skip to Champion) on the host UI to handle social party interruptions and background noise.

---

### 4. Submission API Contract Conflict Between Batch Upload and Individual Deletion - Severity: 🟡 Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `Lines 54–56, 181–182` (CUJ 2 & Section 3: REST Endpoints)
* **Discrepancy Description:** CUJ 2 specifies client-side staging: mobile participants capture 3 photos, delete 1 locally in the browser canvas/preview, and click "Submit Build", dispatching a single multipart `POST /api/submissions` with the final 2 images. Conversely, Section 3 includes `DELETE /api/submissions/:photoId` (requiring `clientToken`), which implies individual photo slots are uploaded incrementally and assigned remote server IDs prior to final submission. The document is conflicted on whether images are staged locally on mobile or remotely on the server, and whether participants can add/replace photos after initial submission while `BUILDING_ACTIVE` remains open.
* **Rationale & Recommendation:** Reconcile the upload model: adopt full client-side staging where images are held in browser memory/Canvas until the user taps "Submit Build" in a single atomic multipart POST. If client-side staging is adopted, remove `DELETE /api/submissions/:photoId` and replace it with `DELETE /api/submissions` (allowing a participant to retract their entire submission and re-upload before round lock).

---

### 5. SSE Event Protocol Incompleteness: Missing Error Handling & Round Reset Schemas - Severity: 🟡 Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `Lines 137–174` (Section 3: Real-Time Communication Contract)
* **Discrepancy Description:** The SSE specification defines only three events: `ROUND_STATE_CHANGED`, `PARTICIPANT_UPDATED`, and `EVALUATION_COMPLETED`. It lacks specifications for evaluation failure (e.g., `EVALUATION_FAILED`), API timeout/quota exceeded, or round reset. If Gemini returns an error or times out, the server transitions state back to `ROUND_LOCKED` (as shown in the state diagram), but there is no SSE payload format to inform the host display or mobile clients of the failure reason or retry status, leaving clients indefinitely stranded on the deliberation screen.
* **Rationale & Recommendation:** Add a formal SSE schema for `EVALUATION_FAILED` (`{ type: "EVALUATION_FAILED", payload: { error: string, retryable: boolean } }`) and document how `ROUND_STATE_CHANGED` signals the transition back to `ROUND_LOCKED` or `LOBBY` to trigger appropriate client reset actions.

---

### 6. Unaddressed Local Network Dual-Band and AP Isolation Mitigations - Severity: 🟡 Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `Lines 42–43` (Open Questions) & `Lines 75–98` (System Topology)
* **Discrepancy Description:** Open Question 1 highlights dual-band Wi-Fi routers (5 GHz vs 2.4 GHz) and router Access Point (AP) Isolation as critical risks for party discovery. In home Wi-Fi networks, AP isolation (frequently enabled on Guest Wi-Fi networks) completely blocks peer-to-peer traffic between wireless devices, causing mobile devices to fail to connect to the host server with zero feedback. This risk is acknowledged in Open Questions but left unmitigated in the architecture and non-functional requirements.
* **Rationale & Recommendation:** Resolve Open Question 1 within the technical specification:
  1. Specify host server network detection at startup that logs all available network interfaces and displays a diagnostic warning on the host lobby screen if bound to an isolated or loopback interface.
  2. Add on-screen onboarding guidance beneath the QR code on the host display: e.g., *"Make sure all phones are connected to [SSID], not Guest Wi-Fi. If connection fails, disable AP Isolation on your router."*
  3. Note that standard home dual-band routers bridge 2.4 GHz and 5 GHz subnets by default under the same SSID unless AP isolation is configured.

---

### 7. Loose Typing in SSE `EVALUATION_COMPLETED` Schema vs TypeScript Interface - Severity: 🟢 Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `Lines 163–173` vs `Lines 215–230`
* **Discrepancy Description:** In Section 3, the `EVALUATION_COMPLETED` SSE payload uses untyped stub placeholders (`"critiques": [...]`, `"winner": {...}`), whereas Section 5 provides a formal `GeminiEvaluationResponse` TypeScript interface. This creates minor fragmentation in document contracts.
* **Rationale & Recommendation:** Update Section 3's SSE payload schema to explicitly reference the `GeminiEvaluationResponse` interface defined in Section 5.

---

### 8. Ambiguity in Sentence Chunking Delimiters & Timing for Speech Synthesis - Severity: 🟢 Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `Lines 236–238` (Section 6: Chromium Stalling Mitigation)
* **Discrepancy Description:** Section 6 specifies splitting Gemini narratives into "sentence-sized chunks" to prevent Chromium utterance stalls, but omits specific delimiter rules (handling ellipses, abbreviations, trailing quotes) and pause timing between chunks. Without an inter-sentence pause, sequential `onend` triggers produce robotic, continuous machine-gun speech without natural party emcee pauses.
* **Rationale & Recommendation:** Recommend using JavaScript's native `Intl.Segmenter` (`granularity: 'sentence'`) or a refined regex delimiter, accompanied by a configurable 250–400ms pause delay before speaking subsequent chunks to enhance natural pacing and clarity.

---

### 9. Heading Punctuation Inconsistencies & Project Naming Clarification - Severity: 🟢 Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `Lines 1, 205, 214` (Title & Section 5 Headings)
* **Discrepancy Description:** Section 5 subheadings include trailing colons (`#### System Prompt Instructions:`, `#### Gemini Response JSON Schema:`), while Section 3 subheadings do not (`#### Server-Sent Events (GET /api/events)`, `#### REST Endpoints`). Additionally, the document title reads `"Lego-Opininer"` (three 'n's); if this is an intentional portmanteau or pun, a brief note clarifies it; if a typo for "Opinier" or "Opinioner", it should be harmonized.
* **Rationale & Recommendation:** Remove trailing colons from all H4 subheadings to adhere to standard markdown style guidelines, and verify intentionality of the project title spelling.
