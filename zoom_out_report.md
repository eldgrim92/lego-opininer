# Initial Zoom Out Review Report (Step 5)

**Target Document:** `docs/designs/lego_opininer.md` (`Lines 1-425`)
**Reviewers:** `egm-zoom-out`, `egm-inventive-catalyst`
**Standard Applied:** `resources/document_standards/zoom-out-standard.md`

---

## Prioritized Findings (Blockers -> Major -> Nits)

### 1. TTS Voice & Gemini Response Language Decoupling - Severity: 🔴 Blocker
* **Reviewer Lens:** `egm-inventive-catalyst` / `egm-zoom-out`
* **Affected Scope:** Section 5 (Lines 205–212) & Section 6 (Lines 235–236)
* **Discrepancy Description**: The host interface provides a language/voice selection dropdown (`speechSynthesis.getVoices()`) allowing English, Polish, German, Spanish, etc., but the Gemini multimodal system prompt is hardcoded in English with no language parameter. If a host selects a Polish or German voice, Gemini returns English critique text, and the browser's native TTS engine reads English words using non-English phonetic rules, resulting in garbled, unintelligible audio output during the live party reveal.
* **Rationale & Recommendation**: System-level contradiction between multi-language speech ambition and single-language prompt generation. Add `language: string` (e.g., `en`, `pl`, `de`) to `POST /api/round/evaluate` and inject it dynamically into the Gemini system prompt: *"Write all builder critiques, praise, humorous superlatives, and the winner announcement in {{language}}."*

---

### 2. Browser Audio Autoplay Policy Blocks Async SSE Speech Playback - Severity: 🔴 Blocker
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** Section 6 (Lines 232–243) & Section 11 (`public/host/host.js`, Lines 355–358)
* **Discrepancy Description**: Modern desktop browsers (Chromium, Safari, Firefox) enforce strict Audio Autoplay policies: audio playback and `window.speechSynthesis.speak()` are blocked if not initiated within a direct, synchronous user gesture stack. In the proposed design, speech synthesis is triggered asynchronously inside the `EventSource` (`H_SSE`) message handler when the `EVALUATION_COMPLETED` event arrives 10–15 seconds after the user clicked "Start Evaluation". Because the user gesture token has long expired, browsers will silently block speech playback.
* **Rationale & Recommendation**: 
  1. Synchronously prime and unlock the Web Speech context on the host machine immediately when the host clicks "Start Evaluation" (e.g., speak a 1-character silent utterance or play a UI chime within the click event handler).
  2. Implement an explicit "Begin Ceremony" / "Play Announcer" button on the host Showcase screen as an audio fallback in case the browser throttles unprompted synthetic speech.

---

### 3. Fragile LAN IP Auto-Detection via `os.networkInterfaces()` - Severity: 🔴 Blocker
* **Reviewer Lens:** `egm-zoom-out` / `egm-inventive-catalyst`
* **Affected Scope:** Section 4 (`src/server.ts`, Lines 316) & CUJ 1 (Lines 48–50)
* **Discrepancy Description**: Naively iterating `os.networkInterfaces()` for the first non-internal IPv4 address consistently selects virtual interfaces created by Docker (`docker0`), VM bridges, WSL, VPNs (Tailscale, WireGuard), or secondary interfaces rather than the active Wi-Fi adapter. If an invalid or virtual subnet IP is encoded into the on-screen QR code, mobile participants scanning the code will face dead connection timeouts.
* **Rationale & Recommendation**: Filter interface candidates by prioritizing known Wi-Fi prefixes (`en0`, `wlan0`, `wl*`) and standard private IP subnets (`192.168.x.x`, `10.x.x.x`), while explicitly ignoring virtual bridge patterns (`docker*`, `veth*`, `tailscale*`, `utun*`). Support an environment variable override (`HOST_IP=192.168.1.X`), and display the detected network adapter name alongside a dropdown IP selector in the host lobby so the host can re-point the QR code if needed.

---

### 4. Excessive Multimodal Token & Latency Overhead (40-Image Batch) - Severity: 🟡 Major
* **Reviewer Lens:** `egm-zoom-out` (YAGNI & Minimalism)
* **Affected Scope:** Section 3 (Lines 181), Section 4 (Lines 184–200), Section 5 (Lines 201–230)
* **Discrepancy Description**: Allowing 1 to 5 photos per participant with 8 party players results in up to 40 images bundled into a single synchronous Gemini multimodal prompt. At ~250 KB per compressed image, this creates a ~10 MB base64 JSON payload. This exceeds necessity for a casual party game, drastically increases Gemini inference latency (pushing response times past 15–20s), increases cost/token usage, and dilutes the vision model's comparative focus across builds.
* **Rationale & Recommendation**: Apply YAGNI. Cap uploads to a maximum of **2 photos** (or 3 maximum) per player (e.g., 1 primary hero angle + 1 detail close-up). For 8 players, 16 images keeps the total payload under 4 MB, cuts Gemini processing time in half (<6–8 seconds), and maintains rapid party pacing without sacrificing judging fidelity.

---

### 5. In-Memory State Vulnerability to Host Browser Reload - Severity: 🟡 Major
* **Reviewer Lens:** `egm-inventive-catalyst` / `egm-zoom-out`
* **Affected Scope:** Section 2 (Lines 114–134) & Section 5 (`src/state.ts`, Lines 319–321)
* **Discrepancy Description**: The round lifecycle and participant registry are maintained strictly in memory on the server, but the host UI lifecycle is coupled to a single browser tab. If the host accidentally refreshes or closes the tab during a 15-minute building session or during deliberation, or if the server crashes, all participant photos and round state are permanently lost.
* **Rationale & Recommendation**: While avoiding a full database adheres to Non-Goal 37, total fragility violates party resilience. Add lightweight ephemeral round persistence: serialize `RoundState` to a scratch JSON file (`.tmp/current_round.json`) on state transitions. On host page reload or server restart, rehydrate active round state so participants do not have to rebuild or re-upload.

---

### 6. Redundant State & REST Route Fragmentation - Severity: 🟡 Major
* **Reviewer Lens:** `egm-zoom-out` (High-Altitude Simplicity)
* **Affected Scope:** Section 2 (Lines 118–127) & Section 8 (`src/routes/round.ts`, Lines 330–339)
* **Discrepancy Description**: The state machine introduces an intermediate `ROUND_LOCKED` phase and separate endpoints: `POST /api/round/lock` and `POST /api/round/evaluate`. However, in actual gameplay (CUJ 3), the host clicks "Start Evaluation", which immediately locks submissions and sends photos to Gemini. Having a separate `ROUND_LOCKED` intermediate step adds boilerplate state management, extra UI transitions, and redundant network roundtrips with no real-world user journey justification.
* **Rationale & Recommendation**: Simplify the state machine by merging `ROUND_LOCKED` into `AI_DELIBERATING` (or treating locking as an automatic atomic precondition of evaluation). Collapse `POST /api/round/lock` and `POST /api/round/evaluate` into a single operation.

---

### 7. Mobile Session Loss on QR Re-scan (`sessionStorage` vs `localStorage`) - Severity: 🟡 Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** Section Non-Functional Requirements (Lines 294–295) & Section 14 (`public/join/join.js`, Lines 373–375)
* **Discrepancy Description**: The design relies on `sessionStorage` for storing `clientToken` and `nickname`. On mobile OSes (particularly iOS Safari), scanning a QR code from the camera app often opens an in-app browser sheet or a brand-new browser tab where `sessionStorage` is empty. If a participant accidentally closes the tab and re-scans the QR code, they receive a fresh UUID and lose access to their existing submission slot, cluttering the host screen with orphaned builders.
* **Rationale & Recommendation**: Switch from `sessionStorage` to `localStorage` keyed by round ID (e.g., `lego_client_token_${roundId}`). If a player re-scans the QR code or opens a new tab on the same device, the client seamlessly resumes their active submission session.

---

### 8. Mobile Camera Input Attribute Disables Photo Library Selection - Severity: 🟢 Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** Section 13 (`public/join/index.html`, Lines 368)
* **Discrepancy Description**: `<input type="file" accept="image/*" capture="environment">` forces the mobile OS directly into camera viewfinder mode on iOS Safari and many Android builds, completely preventing users from selecting existing photos from their camera roll. If a participant already took photos using their phone's native camera app (for better lighting/zoom), they are blocked from uploading them.
* **Rationale & Recommendation**: Remove `capture="environment"` or provide standard dual actions: allow both direct capture and camera roll photo picking.

---

### 9. Host Deliberation Dead Air During Gemini API Latency - Severity: 🟢 Nit
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** Section 6 (Lines 232–243) & Section 10 (`public/host/index.html`, Lines 352)
* **Discrepancy Description**: Waiting 8–15 seconds for Gemini multimodal batch evaluation in silence with only a spinning card disrupts high-energy party momentum.
* **Rationale & Recommendation**: Have the host browser play randomized, humorous intermediate TTS lines during the deliberation phase (e.g., *"Consulting the Master Builders..."*, *"Analyzing brick clutch power..."*) or dynamic sound effects while the request completes in the background.

---

## Summary Severity Breakdown

* 🔴 **Blocker**: 3
* 🟡 **Major**: 4
* 🟢 **Nit**: 2
