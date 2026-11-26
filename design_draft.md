# LEGO Build Competition ("Lego-Opininer")

* **Author:** Patryk Straś
* **Status:** Draft
* **Date:** 2026-11-20

--------------------------------------------------------------------------------

## Overview

Lego-Opininer is a zero-auth, local-network web application for running party-style LEGO building competitions. In a casual gathering, a central host display (such as a laptop or television) acts as the game-show emcee: it generates build challenges, pairs players via a local QR code, visualizes real-time submission progress, locks the round, triggers multimodal Gemini evaluation, and reads aloud personalized critiques and the winner announcement through the browser's native Web Speech API. Participants interact exclusively through their smartphone web browsers without account registration or app installation, capturing and submitting up to 5 photos per round with client-side image compression.

## The Problem

Hosting an in-person LEGO building competition among friends or family suffers from organizational friction and subjective judging:
1. **Friction of Entry**: Requiring participants to install dedicated native mobile apps, create user accounts, or exchange auth tokens creates immediate cognitive friction and kills party momentum.
2. **Subjective or Uncomfortable Judging**: Peer judging in casual competitions often feels biased, awkward, or contentious, especially in mixed-age groups. Conversely, having one dedicated human judge excludes that person from participating.
3. **Network Satiation & Device Fragmentation**: Modern smartphone cameras produce 5–15 MB images. In an ordinary home Wi-Fi environment, multiple concurrent multi-photo uploads will saturate the local network and cause request timeouts or exceed multimodal LLM payload thresholds.
4. **Passive Spectating**: Without a shared, paced public display, participants look down at their individual phones rather than engaging together with the builds and the results.

Lego-Opininer solves this by providing a unified, hub-and-spoke party application running locally on a host machine with zero user accounts, client-side photo downscaling, multimodal AI judging that awards specific strengths to every participant, and a synchronized game-show announcement flow on the central screen.

## Goals

* **Zero-Auth Instant Pairing**: Allow smartphone users on the same Wi-Fi network to join the active round instantly via an on-screen QR code without passwords, usernames, or account creation.
* **Controlled Multi-Photo Capture**: Enable mobile participants to upload between 1 and 5 photos per round with direct camera capture, client-side thumbnail preview, and individual deletion/retake capabilities before round lock.
* **Client-Side Compression**: Downscale uploaded images in the mobile browser prior to transmission (target max dimension 1600px, JPEG quality ~0.75–0.80) to minimize LAN transfer times and keep total multimodal payload sizes within Gemini limits.
* **Deterministic Round Lifecycle**: Enforce a central host-controlled state machine (`LOBBY` ➔ `BUILDING_ACTIVE` ➔ `ROUND_LOCKED` ➔ `AI_DELIBERATING` ➔ `SHOWCASE_RESULTS`). Late submissions attempted after round lock must be cleanly rejected.
* **Inclusive Multimodal AI Evaluation**: Batch all participant builds into a structured Gemini prompt that returns constructive praise and a creative superlative for every builder alongside one grand winner.
* **Zero-Cost Host Speech Narration**: Play the evaluation narrative and winner announcement aloud on the central host display using the browser's native Web Speech API (`window.speechSynthesis`), complete with language selection, sentence-chunked playback to prevent Chromium speech freezing, and synchronized on-screen caption cards.

## Non-Goals

* **User Authentication & Accounts**: No persistent user profiles, passwords, social logins, or session tokens across events.
* **Internet Exposure & Cloud Hosting**: The application will not be deployed to public cloud infrastructure or proxied through external tunnels; operation is strictly confined to the local area network.
* **Cloud/Paid Text-to-Speech Services**: No integration with external paid speech APIs (Google Cloud TTS, ElevenLabs). Audio generation relies strictly on the host browser's built-in speech engine.
* **Long-Term Database Persistence**: No relational database or cross-session leaderboard tracking. Round state is managed in-memory with optional ephemeral local file logging.
* **In-Round Live Chat or Social Feeds**: The mobile web view is strictly a controller for image capture and submission; it does not support chat, messaging, or reactions.

## Open Questions

* **Question 1**: How should the system handle homes with dual-band Wi-Fi routers where the host machine is on 5 GHz and phones are on 2.4 GHz, or where Access Point (AP) Isolation is enabled?
* **Question 2**: What fallback behavior should execute on the host display if the Gemini API request encounters a transient network timeout or rate limit?

## Critical User Journeys (CUJs)

### CUJ 1: Host Initiates Round & Players Join
* **Given**: The host server is running locally on a laptop connected to a local Wi-Fi network, displaying the `/host` view on a monitor/TV.
* **When**: The host selects or randomly generates a build challenge prompt (e.g., "Build a futuristic space rover") and starts the round.
* **Then**: The host screen renders a QR code encoding `http://<LAN-IP>:<PORT>/join`. Players scan the QR code with smartphone cameras, enter their nicknames, and are greeted with a 5-slot photo upload interface showing the active challenge prompt.

### CUJ 2: Player Captures & Submits Photos
* **Given**: A player is on the `/join` page with the round in `BUILDING_ACTIVE` state.
* **When**: The player taps a photo slot, triggers their phone camera, captures 3 angles of their LEGO creation, removes 1 blurry shot, and taps "Submit Build".
* **Then**: The mobile browser compresses the 2 selected images via HTML5 Canvas, sends them to the local server, and displays a "Build Submitted! Watch the main screen" status. The host screen updates the player's status card in real-time ("Patryk: 2 photos ready").

### CUJ 3: Host Locks Round, Gemini Evaluates, and Host Announces Results
* **Given**: All participants have finished building and submitted their photos.
* **When**: The host clicks "Start Evaluation".
* **Then**: The server locks the session (rejecting any subsequent uploads). The host screen displays animated deliberation cards while the backend dispatches a multimodal JSON request to Gemini. Upon receiving the structured response, the host screen steps through each builder's creation with synchronized visual cards and Web Speech API narration highlighting positive features, culminating in a winner reveal.

### CUJ 4: Late Submission Attempt Rejected
* **Given**: The host has clicked "Start Evaluation" and the round state is `ROUND_LOCKED` or `AI_DELIBERATING`.
* **When**: A late participant attempts to upload a photo on `/join`.
* **Then**: The server rejects the upload with an HTTP 423 (Locked) status code, and the mobile client displays an alert: "Submissions are closed for this round. Please wait for the next competition!"

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. System Topology & Data Flow

The application operates as a local Hub-and-Spoke system with a single central Node.js/TypeScript server process serving both desktop and mobile web assets, managing in-memory round state, broadcasting real-time updates via Server-Sent Events (SSE), and communicating upstream with the Google Gemini API for multimodal evaluation.

```mermaid
flowchart TD
    subgraph LAN ["Local Area Network (LAN)"]
        subgraph HostScreen ["Host Display (Laptop / TV Browser)"]
            H_UI["Host Dashboard (/host)"]
            H_QR["QR Code Generator"]
            H_TTS["Web Speech API Engine"]
            H_SSE["SSE Client EventSource"]
        end

        subgraph MobileClients ["Participant Smartphones"]
            M_CAM["HTML5 Camera Capture"]
            M_CANVAS["Canvas Image Compressor"]
            M_UI["Mobile Controller (/join)"]
            M_SSE["SSE Client EventSource"]
        end

        subgraph LocalServer ["Local Host Server (0.0.0.0:3000)"]
            SRV_ROUTER["HTTP / REST API Router"]
            SRV_STATE["In-Memory Round State Manager"]
            SRV_SSE["SSE Broadcast Manager (/api/events)"]
            SRV_IMG["Ephemeral Image Storage (/uploads)"]
        end
    end

    subgraph Cloud ["External Cloud API"]
        GEMINI["Google Gemini API (gemini-2.0-flash)"]
    end

    H_UI -->|Configure Prompt & Control Lifecycle| SRV_ROUTER
    M_UI -->|Upload Compressed Photos| SRV_ROUTER
    SRV_SSE -->|Push State Updates| H_SSE
    SRV_SSE -->|Push State Updates| M_SSE
    SRV_STATE -->|Extract Images & Prompt| GEMINI
    GEMINI -->|Structured JSON Evaluation| SRV_STATE
    SRV_STATE -->|Push Results Event| H_SSE
    H_SSE -->|Trigger Narration| H_TTS
```

### 2. State Machine & Round Lifecycle

The round lifecycle is managed as a strict in-memory state machine. Only the central host has authorization to transition states.

```mermaid
stateDiagram-v2
    [*] --> LOBBY
    LOBBY --> BUILDING_ACTIVE : Host sets prompt & clicks "Start Round"
    BUILDING_ACTIVE --> ROUND_LOCKED : Host clicks "Start Evaluation"
    ROUND_LOCKED --> AI_DELIBERATING : Backend dispatches images to Gemini
    AI_DELIBERATING --> SHOWCASE_RESULTS : Gemini returns structured evaluation
    AI_DELIBERATING --> ROUND_LOCKED : Gemini API error (Host clicks "Retry")
    SHOWCASE_RESULTS --> LOBBY : Host clicks "New Round" (Flushes photos)
```

* **`LOBBY`**: Host selects challenge prompt (manual input or random generator). QR code is active on screen. Mobile users can join and claim a nickname.
* **`BUILDING_ACTIVE`**: Submissions are open. Mobile users capture up to 5 photos, preview thumbnails, delete unwanted photos, and submit. Real-time participant counts update on the host screen.
* **`ROUND_LOCKED`**: Submissions are frozen. Any POST to `/api/submissions` returns HTTP 423 (Locked).
* **`AI_DELIBERATING`**: Backend packages challenge prompt and all participant images into a multimodal Gemini request. Host screen displays an animated deliberation screen.
* **`SHOWCASE_RESULTS`**: Evaluation results received. Host steps through builder critiques sequentially with synchronized Web Speech narration and on-screen cards, concluding with the champion reveal.

### 3. Real-Time Communication Contract: SSE & REST APIs

#### Server-Sent Events (`GET /api/events`)
Both host and mobile clients maintain a persistent `EventSource` connection to receive live updates.

* **`ROUND_STATE_CHANGED`**: Broadcasts phase transitions and prompt.
  ```json
  {
    "type": "ROUND_STATE_CHANGED",
    "payload": {
      "roundId": "round-101",
      "state": "BUILDING_ACTIVE",
      "prompt": "Build an alien botanical garden",
      "participantCount": 4
    }
  }
  ```
* **`PARTICIPANT_UPDATED`**: Broadcasts builder upload progress (emitted to host screen).
  ```json
  {
    "type": "PARTICIPANT_UPDATED",
    "payload": {
      "nickname": "Patryk",
      "photoCount": 3,
      "submitted": true
    }
  }
  ```
* **`EVALUATION_COMPLETED`**: Broadcasts complete structured evaluation to the host screen.
  ```json
  {
    "type": "EVALUATION_COMPLETED",
    "payload": {
      "roundSummary": "string",
      "critiques": [...],
      "winner": {...}
    }
  }
  ```

#### REST Endpoints
* `GET /api/round`: Retrieves current round state, prompt, and builder summary.
* `POST /api/round/start`: Body `{ prompt: string }`. Sets state to `BUILDING_ACTIVE`.
* `POST /api/round/lock`: Locks round, transition to `ROUND_LOCKED`.
* `POST /api/round/evaluate`: Dispatches photos to Gemini API, transitions to `AI_DELIBERATING`.
* `POST /api/round/reset`: Resets state to `LOBBY`, archives/clears photos for next round.
* `POST /api/submissions`: Multipart form upload containing `clientToken` (UUID), `nickname` (string), and `images` (1–5 compressed JPEG files). Rejects if state is not `BUILDING_ACTIVE`.
* `DELETE /api/submissions/:photoId`: Deletes a specific photo for the matching `clientToken`.

### 4. Client-Side Image Pre-Processing Pipeline

To ensure the local network remains responsive and payloads remain within LLM token limits, all camera uploads are processed client-side in the smartphone browser before upload:

```mermaid
flowchart LR
    A["Raw Camera Shot (5-15MB)"] --> B["createImageBitmap (Auto-Orientation)"]
    B --> C["HTML5 Canvas Downscale (Max 1600x1600px)"]
    C --> D["Canvas toBlob (JPEG 0.75-0.80)"]
    D --> E["Compressed Blob (~250KB)"]
    E --> F["Multipart POST /api/submissions"]
```

1. **Orientation Normalization**: `createImageBitmap(file, { imageOrientation: 'from-image' })` guarantees smartphone EXIF orientation is honored during rendering.
2. **Dimension Capping**: Aspect ratio is preserved while scaling dimensions to a maximum bounding box of 1600 x 1600 pixels.
3. **JPEG Compression**: Output is encoded to JPEG at 0.78 quality, reducing file size by ~95% with zero perceptible loss in LEGO structural clarity for Gemini analysis.

### 5. Gemini Multimodal Comparative Evaluation Contract

All participant submissions are aggregated into a single comparative evaluation call to `gemini-2.0-flash` with strict JSON schema enforcement:

#### System Prompt Instructions:
* You are the charismatic, encouraging, and witty head judge of a casual LEGO building competition.
* The current build challenge prompt is: `{{prompt}}`.
* Evaluate each participant's build based on creativity, adherence to the challenge prompt, structural cleverness, and color/part usage.
* For every participant, provide enthusiastic praise highlighting what is specifically commendable about their build.
* Award each participant a humorous, unique superlative award title (e.g., "The Zero-Gravity Defier", "Master of Monochromatic Minimalism").
* Select exactly one overall winner and justify the decision based on overall execution and storytelling.
* If an image appears to be a non-LEGO object or prank submission, critique it playfully within the LEGO context rather than refusing the task.

#### Gemini Response JSON Schema:
```typescript
interface GeminiEvaluationResponse {
  roundSummary: string;
  critiques: Array<{
    nickname: string;
    creativeHighlights: string;
    strengths: string[];
    humorousSuperlative: string;
  }>;
  winner: {
    nickname: string;
    winningReason: string;
    awardTitle: string;
  };
}
```

### 6. Web Speech Narration Engine & Pacing

To deliver a compelling party experience without external speech API costs:
* **Host Emcee Flow**: The host browser uses `window.speechSynthesis`.
* **Language & Voice Selection**: A dropdown on `/host` populates system voices (`window.speechSynthesis.getVoices()`), allowing the host to select English, Polish, German, Spanish, etc.
* **Chromium Stalling Mitigation**: Long continuous utterances (>200 characters) frequently freeze silently in Chromium. The announcer utility splits Gemini's narrative into sentence-sized chunks and dispatches them sequentially using the `onend` callback.
* **Stage-by-Stage Reveal Carousel**: Rather than dumping all results at once, the host screen presents:
  1. **Spotlight Stage**: Each builder's photos are enlarged on screen one at a time while the speech synthesizer reads their specific strengths and superlative award.
  2. **Drumroll Stage**: A 3-second animated suspense screen.
  3. **Champion Reveal**: The winner's creation is spotlighted with celebration animations and the victory commentary is spoken.
* **Synchronized Captions**: Subtitles render on-screen in sync with speech playback so attendees can read along regardless of volume or background noise.


--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative 1: Cloud-Based Text-to-Speech (Google Cloud TTS / ElevenLabs)

* **Pros**: Highly natural voice timbre, emotive inflection, and reliable pronunciation of specialized terminology across all operating systems.
* **Cons**: Requires external Google Cloud or ElevenLabs service account credentials, network bandwidth to stream audio files, and introduces recurring API per-character costs.
* **Reason for Rejection**: Rejected by author in favor of native browser Web Speech API (`window.speechSynthesis`) to eliminate external account configuration, billing overhead, and operational complexity for a casual local gathering.

### Alternative 2: Dedicated Native Mobile Application (React Native / Flutter)

* **Pros**: Direct access to hardware camera APIs, background execution stability, and offline local caching.
* **Cons**: Requires every party participant to download and install an application from an app store or sideload an APK, introducing massive onboarding friction that halts casual party momentum.
* **Reason for Rejection**: Rejected by author in favor of mobile web (`/join`) to allow instant friction-free participation via camera QR code scan without app store downloads.

### Alternative 3: Server-Side Image Downscaling (Sharp / ImageMagick)

* **Pros**: Offloads image processing from low-powered mobile devices to the host machine.
* **Cons**: Requires uploading uncompressed raw 10–15 MB camera images across the local Wi-Fi. In an event with 5–8 players uploading up to 5 photos each, 250–400 MB of uncompressed image data would flood the local router, creating latency spikes and upload timeouts.
* **Reason for Rejection**: Rejected by author in favor of client-side canvas compression (`createImageBitmap` + HTML5 canvas) to ensure uploaded payloads are reduced by ~95% (~250 KB per photo) before ever touching the local Wi-Fi.

### Alternative 4: Independent Gemini Evaluation Calls Per Participant

* **Pros**: Simpler prompt engineering and decoupled evaluation failures per player.
* **Cons**: Multiple sequential or concurrent LLM calls increase total token usage, multiply latency, and prevent the model from forming relative comparative judgments across builds or distributing unique, non-duplicative superlative awards.
* **Reason for Rejection**: Rejected by author in favor of a single batched multimodal comparison call, which provides direct comparative context, ensures cohesive superlative distribution, and minimizes API roundtrips.

### Alternative 5: Bi-Directional Full-Duplex WebSockets (`ws`)

* **Pros**: Low overhead, single persistent full-duplex socket for both state updates and photo uploads.
* **Cons**: When mobile phones turn off their displays or sleep, browsers frequently sever WebSocket connections without a graceful close handshake, requiring complex client-side reconnection, ping-pong heartbeats, and backoff queues.
* **Reason for Rejection**: Rejected by author in favor of Server-Sent Events (SSE) + REST POST, which provides native browser reconnection via `EventSource` and standard multipart HTTP upload semantics.

--------------------------------------------------------------------------------

## Non-Functional Requirements

### Security & Privacy
* **Local LAN Boundary**: The service binds to `0.0.0.0` for local subnet access only. No external ports or public internet exposure is configured.
* **Zero Persistence of Personal Data**: Nicknames and photos are ephemeral, maintained in-memory and in temporary round scratch folders. They are flushed upon initiating a new round.
* **Gemini API Key Protection**: The Google Gemini API key resides solely on the host machine as an environment variable (`GEMINI_API_KEY`) and is never leaked or exposed to mobile web clients.

### Performance & Latency
* **Client Compression Throughput**: Canvas downscaling and JPEG compression must complete in under 500ms per image on modern mobile hardware.
* **Host Evaluation Turnaround**: Total time from host clicking "Start Evaluation" to receiving the Gemini structured JSON response must target <10 seconds.
* **Lightweight Bundle Footprint**: Mobile client bundle size must remain under 150 KB (uncompressed) to guarantee sub-second load times over 2.4 GHz Wi-Fi.

### Operational Resilience
* **Transient API Retry**: The host screen provides an explicit "Retry Evaluation" button if Gemini times out or encounters a 429/500 error, preserving uploaded photos without requiring players to resubmit.
* **Browser Sleep Resilience**: If a mobile device sleeps or is refreshed, `sessionStorage` preserves the participant's `clientToken` and nickname, automatically re-attaching them to their submission slot upon reconnection.


--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `package.json` (Create)
* **Type / Scope**: Project Configuration & Dependency Manifest
* **Proposed Changes**: Defines project metadata, npm scripts (`dev`, `build`, `start`, `test`, `lint`), and runtime dependencies: `fastify` (HTTP framework), `@fastify/static` (frontend asset serving), `@fastify/multipart` (image upload streaming), `@google/genai` (official Google Gen AI SDK for Gemini 2.0 Flash), `qrcode` (LAN pairing QR generation), and `dotenv` (environment configuration). Development dependencies include `typescript`, `tsx` (TypeScript execution runtime), `vitest` (unit testing), and `eslint`.

#### 2. `tsconfig.json` (Create)
* **Type / Scope**: TypeScript Compiler Configuration
* **Proposed Changes**: Configures modern strict TypeScript settings targeting `ES2022` with `NodeNext` module resolution, strict null checks, and path aliases for clean server imports.

#### 3. `.env.example` (Create)
* **Type / Scope**: Environment Configuration Template
* **Proposed Changes**: Documents necessary runtime environment variables: `GEMINI_API_KEY` (required Google GenAI key), `PORT` (defaults to 3000), and `HOST` (defaults to `0.0.0.0`).

#### 4. `src/server.ts` (Create)
* **Type / Scope**: Backend Server Entry Point
* **Proposed Changes**: Initializes the Fastify server, registers `@fastify/multipart` (with a 2 MB per-file limit) and `@fastify/static` (serving `/public`), resolves the host machine's primary non-internal IPv4 address using Node.js `os.networkInterfaces()`, logs the local access URL (e.g. `http://192.168.1.50:3000/host`), mounts API route plugins, and binds the server to `0.0.0.0:3000`.

#### 5. `src/state.ts` (Create)
* **Type / Scope**: In-Memory Round State Manager
* **Proposed Changes**: Implements the round state machine (`LOBBY`, `BUILDING_ACTIVE`, `ROUND_LOCKED`, `AI_DELIBERATING`, `SHOWCASE_RESULTS`). Manages an in-memory registry of active participants, mapping `clientToken` to `nickname` and arrays of uploaded `photoId` references. Implements transition guards: rejects photo uploads or deletions unless the state is strictly `BUILDING_ACTIVE`, and provides an atomic `resetRound()` function that purges temporary image files and clears participant data.

#### 6. `src/sse.ts` (Create)
* **Type / Scope**: Server-Sent Events Broadcast Engine
* **Proposed Changes**: Maintains the set of active `FastifyReply` event streams connected to `GET /api/events`. Exposes a strongly-typed `broadcast(event: ServerEvent)` method that formats and flushes SSE frames (`type`, `payload`, `timestamp`) to all connected host displays and mobile clients. Includes periodic keep-alive comments (`:ping\n\n`) every 15 seconds to prevent home Wi-Fi routers from dropping idle TCP connections.

#### 7. `src/gemini.ts` (Create)
* **Type / Scope**: Multimodal Gemini Service Integration
* **Proposed Changes**: Initializes `GoogleGenAI` client using `process.env.GEMINI_API_KEY`. Provides `evaluateRound(prompt: string, submissions: ParticipantSubmission[]): Promise<GeminiEvaluationResponse>`. Reads uploaded participant photos from disk/memory, converts them to base64 inline parts grouped by builder nickname, and calls `ai.models.generateContent` on `gemini-2.0-flash` with structured JSON schema enforcement (`responseMimeType: "application/json"`, `responseSchema`). Implements an automatic single-retry wrapper with a 15-second timeout.

#### 8. `src/routes/round.ts` (Create)
* **Type / Scope**: Fastify Route Controller (Host Operations)
* **Proposed Changes**: Implements host-facing REST endpoints:
  * `GET /api/round`: Returns current round phase, prompt, and participant upload counts.
  * `POST /api/round/start`: Accepts `{ prompt: string }`, transitions state to `BUILDING_ACTIVE`, and broadcasts `ROUND_STATE_CHANGED`.
  * `POST /api/round/lock`: Transitions state to `ROUND_LOCKED` and broadcasts state update.
  * `POST /api/round/evaluate`: Transitions state to `AI_DELIBERATING`, invokes `gemini.evaluateRound()`, transitions state to `SHOWCASE_RESULTS`, and broadcasts `EVALUATION_COMPLETED`.
  * `POST /api/round/reset`: Flushes round data and transitions back to `LOBBY`.
  * `GET /api/prompts/random`: Returns a randomly selected LEGO building challenge from a curated list of 50+ playful party prompts.

#### 9. `src/routes/submissions.ts` (Create)
* **Type / Scope**: Fastify Route Controller (Participant Operations)
* **Proposed Changes**: Implements mobile-facing REST endpoints:
  * `POST /api/submissions`: Validates round state (returns 423 Locked if not `BUILDING_ACTIVE`), extracts `clientToken`, `nickname`, and 1–5 image streams from multipart data, stores files in ephemeral `/uploads`, updates `state.ts`, and broadcasts `PARTICIPANT_UPDATED`.
  * `DELETE /api/submissions/:photoId`: Validates `clientToken` ownership and round state, deletes the file from disk, updates participant state, and broadcasts progress update.

#### 10. `public/host/index.html` (Create)
* **Type / Scope**: Central Host Display View
* **Proposed Changes**: Markup for the 10-foot party display:
  * **Header**: Active challenge banner and round status indicator.
  * **Lobby Mode**: Challenge prompt input field, "Roll Random Challenge" button, language/voice select dropdown, auto-generated QR code canvas pointing to `/join`, and network AP isolation troubleshooting tooltip.
  * **Building Mode**: Real-time participant grid showing builder cards with submitted photo counters and "Start Evaluation" button.
  * **Deliberation Mode**: High-energy animated status cards ("Scanning brick clutch power...", "Consulting Master Builders...").
  * **Showcase Mode**: Full-screen builder spotlight carousel, synchronized speech captions card, and confetti celebration effects for the champion reveal.

#### 11. `public/host/host.js` (Create)
* **Type / Scope**: Central Host Client Application Logic
* **Proposed Changes**: Connects to `/api/events` via `EventSource`. Renders the QR code dynamically using the host server's LAN IP. Manages the Web Speech API engine: populates available system voices (`speechSynthesis.getVoices()`), splits incoming Gemini critique text into short sentence chunks, and triggers sequential audio playback via `speechSynthesisUtterance.onend` synchronized with UI card transitions.

#### 12. `public/host/host.css` (Create)
* **Type / Scope**: Host Presentation Styling
* **Proposed Changes**: High-contrast, vibrant, TV-optimized CSS featuring large legible typography (accessible from across a living room), card layouts, and CSS keyframe animations for the evaluation deliberation and winner reveal.

#### 13. `public/join/index.html` (Create)
* **Type / Scope**: Mobile Participant Controller View
* **Proposed Changes**: Touch-friendly mobile HTML interface containing:
  * Nickname input field (locked once photos are attached).
  * Current challenge prompt card.
  * 5-slot photo upload grid with direct camera trigger (`<input type="file" accept="image/*" capture="environment">`).
  * Thumbnail preview cards with delete/retake icons.
  * "Submit Build" button and submission status badge ("Submitted! Look at the main TV").

#### 14. `public/join/join.js` (Create)
* **Type / Scope**: Mobile Participant Client Application Logic
* **Proposed Changes**: Manages ephemeral identity via `sessionStorage.getItem('clientToken')` (generates `crypto.randomUUID()` on first load). Implements the client-side image compression pipeline using `createImageBitmap` and HTML5 Canvas (max dimension 1600px, JPEG quality 0.78). Submits photos via `FormData` to `POST /api/submissions` and listens to SSE `/api/events` to disable controls when the round is locked.

#### 15. `public/join/join.css` (Create)
* **Type / Scope**: Mobile Interface Styling
* **Proposed Changes**: Clean, responsive, mobile-first CSS optimized for iOS Safari and Android Chrome, featuring large touch targets (minimum 48px), visual upload progress bars, and mobile-safe viewport units (`100dvh`).

#### 16. `tests/state.test.ts` (Create)
* **Type / Scope**: Unit Test Suite
* **Proposed Changes**: Unit tests covering `src/state.ts`:
  * Verifies state transitions (`LOBBY` ➔ `BUILDING_ACTIVE` ➔ `ROUND_LOCKED` ➔ `SHOWCASE_RESULTS` ➔ `LOBBY`).
  * Asserts that `POST /api/submissions` throws or rejects with 423 when state is not `BUILDING_ACTIVE`.
  * Asserts that participants cannot upload more than 5 photos.
  * Asserts that `resetRound()` purges all participant records and photo references.

#### 17. `tests/gemini.test.ts` (Create)
* **Type / Scope**: Unit Test Suite
* **Proposed Changes**: Unit tests covering `src/gemini.ts`:
  * Validates prompt structure and image bundling mapping builder nicknames to base64 images.
  * Tests mock JSON response schema validation against `GeminiEvaluationResponse`.
  * Verifies retry handling on simulated network timeout.

#### 18. `README.md` (Modify)
* **Type / Scope**: Project Documentation
* **Proposed Changes**: Replaces the initial placeholder with comprehensive documentation:
  * Prerequisites: Node.js 20+, Google Gemini API key.
  * Quickstart guide: `npm install`, `cp .env.example .env`, `npm run dev`.
  * Network configuration: Ensuring host and phones share the same Wi-Fi subnet; troubleshooting router AP isolation.
  * How to play: Host screen setup on TV, phone QR scan, building, and automated speech judging.

---

### Verification Plan

* **Compilation/Build**:
  * Execute `npm run build` (`tsc --noEmit`) to verify strict TypeScript type checking across all server modules without compilation errors.
* **Unit Tests**:
  * Execute `npx vitest run` to run `tests/state.test.ts` and `tests/gemini.test.ts`, targeting 100% pass rate on round state transitions, upload restrictions, and schema parsing.
* **Static Analysis & Linting**:
  * Run `npx eslint . --ext .ts,.js` to verify zero syntax, type, or formatting violations.
* **End-to-End Manual Verification Protocol**:
  1. **LAN Pairing Test**: Launch server on laptop via `npm run dev`, verify LAN IP is printed (e.g., `http://192.168.1.50:3000/host`), scan on-screen QR code from a mobile phone on the same Wi-Fi, and confirm `/join` loads within 1 second.
  2. **Client Compression & Upload Test**: On the mobile device, take 3 high-resolution photos using the camera input. Verify network inspector shows payload sizes under 350 KB per photo, and verify the host screen updates to "3/5 photos ready" via SSE without page refresh.
  3. **Photo Deletion Test**: Delete 1 photo on the mobile client. Verify the slot frees up and the host screen count decrements to 2 in real-time.
  4. **Session Locking Test**: Host clicks "Start Evaluation". On mobile client, attempt to upload another photo; verify the server rejects with HTTP 423 and the phone displays "Submissions closed".
  5. **Multimodal Evaluation & Narration Test**: Verify the Gemini API returns structured JSON, the host screen enters animated deliberation, and then proceeds through the spotlight carousel with synchronized on-screen caption cards and Web Speech API audio in the selected language, finishing with the winner reveal.
  6. **Round Reset Test**: Host clicks "New Round". Verify state returns to `LOBBY`, participant cards reset, and temporary photos are purged.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
