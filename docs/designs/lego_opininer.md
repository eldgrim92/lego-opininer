# LEGO Build Competition ("Lego-Opininer")

* **Author:** Patryk Straś
* **Status:** Approved
* **Date:** 2026-11-25

--------------------------------------------------------------------------------

## Overview

Lego-Opininer is a zero-auth, local-network web application for running party-style LEGO building competitions. In a casual gathering, a central host display (such as a laptop or television) acts as the game-show emcee: it generates build challenges, pairs players via a local QR code, visualizes real-time submission progress, locks the round, triggers multimodal Gemini evaluation, and reads aloud personalized critiques and the winner announcement through the browser's native Web Speech API. Participants interact exclusively through their smartphone web browsers without account registration or app installation, capturing and submitting up to 2 photos per round (1 hero overview + 1 close-up detail) with pure client-side image compression and local staging.

## The Problem

Hosting an in-person LEGO building competition among friends or family suffers from organizational friction and subjective judging:
1. **Friction of Entry**: Requiring participants to install dedicated native mobile apps, create user accounts, or exchange auth tokens creates immediate cognitive friction and kills party momentum.
2. **Subjective or Uncomfortable Judging**: Peer judging in casual competitions often feels biased, awkward, or contentious, especially in mixed-age groups. Conversely, having one dedicated human judge excludes that person from participating.
3. **Network Satiation & Device Fragmentation**: Modern smartphone cameras produce 5–15 MB images. In an ordinary home Wi-Fi environment, multiple concurrent multi-photo uploads will saturate the local network and cause request timeouts or exceed multimodal LLM payload thresholds.
4. **Passive Spectating**: Without a shared, paced public display, participants look down at their individual phones rather than engaging together with the builds and the results.

Lego-Opininer solves this by providing a unified, hub-and-spoke party application running locally on a host machine with zero user accounts, client-side photo downscaling, multimodal AI judging that awards specific strengths to every participant in the host's selected language, and a synchronized game-show announcement flow on the central screen.

## Goals

* **Zero-Auth Instant Pairing**: Allow smartphone users on the same Wi-Fi network to join the active round instantly via an on-screen QR code without passwords, usernames, or account creation.
* **Controlled Multi-Photo Capture with Client Staging**: Enable mobile participants to stage up to 2 photos per round (1 hero build overview + 1 detail close-up) locally in-browser with camera/gallery selection, thumbnail preview, and local retake capabilities before submitting in an atomic batch.
* **Client-Side Compression**: Downscale uploaded images in the mobile browser prior to transmission (target max dimension 1600px, JPEG quality ~0.75–0.80) to minimize LAN transfer times and keep total multimodal payload sizes within Gemini limits (~3.5 MB total for an 8-player party).
* **Deterministic 4-State Round Lifecycle**: Enforce a central host-controlled state machine (`LOBBY` ➔ `BUILDING` ➔ `EVALUATING` ➔ `SHOWCASE`). Late submissions attempted after evaluation begins are cleanly rejected with HTTP 423 (Locked).
* **Language-Aligned Multimodal AI Evaluation**: Batch all participant builds into a structured Gemini prompt that accepts a language parameter (`en`, `pl`, `de`, etc.), clearly attributes images to builders via deterministic text delimiters, and returns constructive praise, unique creative superlatives, and one grand winner in that language.
* **Zero-Cost Host Speech Narration with Autoplay Compliance**: Play the evaluation narrative aloud on the central host display using the browser's native Web Speech API (`window.speechSynthesis`). Narration is unlocked via an explicit "Begin Award Ceremony" emcee button, chunked via `Intl.Segmenter` with 300ms inter-sentence pauses to prevent Chromium stalling, and synchronized with on-screen visual spotlight cards.

## Non-Goals

* **User Authentication & Accounts**: No persistent user profiles, passwords, social logins, or session tokens across events.
* **Internet Exposure & Cloud Hosting**: The application will not be deployed to public cloud infrastructure or proxied through external tunnels; operation is strictly confined to the local area network.
* **Cloud/Paid Text-to-Speech Services**: No integration with external paid speech APIs (Google Cloud TTS, ElevenLabs). Audio generation relies strictly on the host browser's built-in speech engine.
* **Long-Term Database Persistence**: No relational database or cross-session leaderboard tracking. Round state is managed in-memory with optional ephemeral local file logging.
* **In-Round Live Chat or Social Feeds**: The mobile web view is strictly a controller for image capture and submission; it does not support chat, messaging, or reactions.

## Open Questions

* **Question 1: Wi-Fi AP Isolation & Dual-Band Routing** (Resolved): Many guest Wi-Fi networks block LAN peer-to-peer communication. Resolved by adding an on-screen advisory banner beneath the QR code on `/host` warning attendees to connect to the primary Wi-Fi network and avoid Guest networks with AP isolation enabled.
* **Question 2: Gemini Transient Failure Recovery** (Resolved): Resolved by implementing an `EVALUATION_FAILED` SSE event and reverting state back to locked `BUILDING`, surfacing an explicit "Retry Evaluation" button on the host display while preserving all uploaded photos in server memory.

## Critical User Journeys (CUJs)

### CUJ 1: Host Initiates Round & Players Join
* **Given**: The host server is running locally on a laptop connected to a local Wi-Fi network, displaying the `/host` view on a monitor/TV.
* **When**: The host selects or randomly generates a build challenge prompt (e.g., "Build a futuristic space rover") and starts the round.
* **Then**: The host screen renders a backend-generated QR code encoding `http://<LAN-IP>:<PORT>/join`. Players scan the QR code with smartphone cameras, enter their nicknames, and dispatch `POST /api/join`. The host screen updates its lobby participant counter in real-time via SSE.

### CUJ 2: Player Captures & Submits Photos
* **Given**: A player is on the `/join` page with the round in `BUILDING` state.
* **When**: The player taps photo slots to capture or select up to 2 photos of their LEGO creation, previews thumbnails, replaces 1 photo locally, and taps "Submit Build".
* **Then**: The mobile browser compresses the images via HTML5 Canvas, sends them as a single atomic batch via multipart `POST /api/submissions`, and displays a "Build Submitted! Watch the main screen" status. The host screen updates the player's status card in real-time ("Patryk: 2 photos ready"). If the player resubmits before evaluation starts, their existing photos are idempotently replaced.

### CUJ 3: Host Evaluates and Triggers Award Ceremony
* **Given**: All participants have finished building and submitted their photos.
* **When**: The host clicks "Start Evaluation" with their chosen language selected (e.g. Polish).
* **Then**: The server locks submissions and transitions to `EVALUATING`. The host screen displays animated deliberation cards while the backend dispatches a multimodal JSON request to Gemini with builder delimiters and language instructions. Upon response, the host screen enters "Results Ready" and displays a prominent "Begin Award Ceremony" button. When the host clicks the button, the browser unlocks Web Speech synthesis and steps through each builder's creation with synchronized visual cards and spoken commentary, concluding with the champion reveal.

### CUJ 4: Late Submission Attempt Rejected
* **Given**: The host has clicked "Start Evaluation" and the round state is `EVALUATING` or `SHOWCASE`.
* **When**: A late participant attempts to upload photos on `/join`.
* **Then**: The server rejects the upload with an HTTP 423 (Locked) status code, and the mobile client displays an alert: "Submissions are closed for this round. Please wait for the next competition!"

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. System Topology & Data Flow

The application operates as a local Hub-and-Spoke system with a single central Node.js/TypeScript server process serving both desktop and mobile web assets, managing in-memory round state, broadcasting real-time updates via Server-Sent Events (SSE), statically serving uploaded photos to the host display, and communicating upstream with the Google Gemini API for multimodal evaluation.

```mermaid
flowchart TD
    subgraph LAN ["Local Area Network (LAN)"]
        subgraph HostScreen ["Host Display (Laptop / TV Browser)"]
            H_UI["Host Dashboard (/host)"]
            H_QR["QR Display (<img src=qrDataUrl>)"]
            H_TTS["Web Speech API Engine (Intl.Segmenter)"]
            H_SSE["SSE Client EventSource"]
        end

        subgraph MobileClients ["Participant Smartphones"]
            M_CAM["HTML5 Camera / Gallery Picker"]
            M_CANVAS["Canvas Image Compressor"]
            M_UI["Mobile Controller (/join)"]
            M_SSE["SSE Client EventSource"]
        end

        subgraph LocalServer ["Local Host Server (0.0.0.0:3000)"]
            SRV_ROUTER["Fastify HTTP / REST Router"]
            SRV_STATE["In-Memory Round State Manager"]
            SRV_SSE["SSE Broadcast Manager (/api/events)"]
            SRV_UPLOADS["Static Uploads Server (/uploads)"]
        end
    end

    subgraph Cloud ["External Cloud API"]
        GEMINI["Google Gemini API (gemini-2.0-flash)"]
    end

    H_UI -->|Configure Prompt & Trigger Evaluation| SRV_ROUTER
    M_UI -->|POST /api/join & POST /api/submissions| SRV_ROUTER
    SRV_SSE -->|Push State Updates| H_SSE
    SRV_SSE -->|Push State Updates| M_SSE
    SRV_STATE -->|Extract Images & Format Multimodal Prompt| GEMINI
    GEMINI -->|Structured JSON Evaluation| SRV_STATE
    SRV_STATE -->|Push EVALUATION_COMPLETED| H_SSE
    H_UI -->|Fetch Uploaded Photos| SRV_UPLOADS
    H_UI -->|User Clicks 'Begin Ceremony'| H_TTS
```

### 2. State Machine & Round Lifecycle

The round lifecycle is managed as a strict in-memory state machine with 4 distinct phases:

```mermaid
stateDiagram-v2
    [*] --> LOBBY
    LOBBY --> BUILDING : Host sets prompt & clicks "Start Round"
    BUILDING --> EVALUATING : Host clicks "Start Evaluation" (Submissions Locked)
    EVALUATING --> SHOWCASE : Gemini returns structured evaluation
    EVALUATING --> BUILDING : Gemini API error (Host clicks "Retry Evaluation")
    SHOWCASE --> LOBBY : Host clicks "New Round" (Flushes photos)
```

* **`LOBBY`**: Host selects challenge prompt (manual input or random generator) and language. QR code is active on screen. Mobile users scan, join via `POST /api/join`, and claim nicknames.
* **`BUILDING`**: Submissions are open. Mobile users capture up to 2 photos, stage them locally in Canvas, and submit in an atomic batch. Real-time participant counters update on the host screen.
* **`EVALUATING`**: Submissions are locked. The backend packages the prompt and all participant images into a multimodal Gemini request. Host screen displays an animated deliberation screen.
* **`SHOWCASE`**: Evaluation results received. Host clicks "Begin Award Ceremony" to trigger sequential builder spotlights, synchronized Web Speech narration, and champion reveal.

### 3. Real-Time Communication Contract: SSE & REST APIs

#### Server-Sent Events (`GET /api/events`)
Both host and mobile clients maintain a persistent `EventSource` connection to receive live updates.

* **`ROUND_STATE_CHANGED`**: Broadcasts phase transitions and prompt.
  ```json
  {
    "type": "ROUND_STATE_CHANGED",
    "payload": {
      "roundId": "round-101",
      "state": "BUILDING",
      "prompt": "Build an alien botanical garden",
      "participantCount": 4
    }
  }
  ```
* **`PARTICIPANT_JOINED`**: Broadcasts new lobby player connection.
  ```json
  {
    "type": "PARTICIPANT_JOINED",
    "payload": {
      "nickname": "Patryk",
      "participantCount": 5
    }
  }
  ```
* **`PARTICIPANT_UPDATED`**: Broadcasts builder upload status.
  ```json
  {
    "type": "PARTICIPANT_UPDATED",
    "payload": {
      "nickname": "Patryk",
      "photoCount": 2,
      "submitted": true
    }
  }
  ```
* **`EVALUATION_COMPLETED`**: Broadcasts complete structured evaluation to the host screen (matching `GeminiEvaluationResponse`).
* **`EVALUATION_FAILED`**: Broadcasts evaluation failure to enable host retry.
  ```json
  {
    "type": "EVALUATION_FAILED",
    "payload": {
      "error": "Gemini API rate limit exceeded. Please retry.",
      "retryable": true
    }
  }
  ```

#### REST Endpoints
* `GET /api/round`: Retrieves current round state, prompt, builder summary, `joinUrl`, and server-rendered `qrDataUrl`.
* `POST /api/join`: Body `{ clientToken: string, nickname: string }`. Registers lobby presence, appends numeric suffix if nickname exists (e.g. "Alex (2)"), and broadcasts `PARTICIPANT_JOINED`.
* `POST /api/round/start`: Body `{ prompt: string }`. Sets state to `BUILDING`.
* `POST /api/round/evaluate`: Body `{ language: string }`. Atomically locks submissions, transitions state to `EVALUATING`, dispatches photos to Gemini API, transitions to `SHOWCASE`, and broadcasts `EVALUATION_COMPLETED`.
* `POST /api/round/reset`: Resets state to `LOBBY`, purges temporary photos, and broadcasts `ROUND_STATE_CHANGED`.
* `POST /api/submissions`: Multipart form upload containing `clientToken` (UUID), `nickname` (string), and 1–2 image files. Idempotently replaces any existing photos for that `clientToken`. Rejects with 423 Locked if state is not `BUILDING`.
* `GET /api/prompts/random`: Returns a randomly selected LEGO building challenge from `src/data/prompts.json`.

### 4. Client-Side Image Pre-Processing Pipeline

To ensure the local network remains responsive and payloads remain within LLM token limits, all camera uploads are processed client-side in the smartphone browser before upload:

```mermaid
flowchart LR
    A["Camera or Gallery (5-15MB)"] --> B["createImageBitmap (Auto-Orientation)"]
    B --> C["HTML5 Canvas Downscale (Max 1600x1600px)"]
    C --> D["Canvas toBlob (JPEG 0.75-0.80)"]
    D --> E["Local Staging (Up to 2 Blobs, ~250KB each)"]
    E --> F["Atomic Multipart POST /api/submissions"]
```

1. **Orientation Normalization**: `createImageBitmap(file, { imageOrientation: 'from-image' })` guarantees smartphone EXIF orientation is honored during rendering.
2. **Dimension Capping**: Aspect ratio is preserved while scaling dimensions to a maximum bounding box of 1600 x 1600 pixels.
3. **JPEG Compression**: Output is encoded to JPEG at 0.78 quality, reducing file size by ~95% (~250 KB per photo).
4. **Volume Capping**: Participants stage up to 2 photos in local browser memory. When satisfied, tapping "Submit Build" dispatches both photos in a single atomic multipart payload (~500 KB total per player).

### 5. Gemini Multimodal Comparative Evaluation Contract

All participant submissions are aggregated into a single comparative evaluation call to `gemini-2.0-flash` with strict JSON schema enforcement:

#### Multimodal Prompt Construction
In `src/gemini.ts`, the `contents` array interleaves textual demarcation headers with inline base64 image data:
```ts
const contents = [
  { text: `Build Challenge Prompt: "${roundPrompt}"\nTarget Language: "${language}"\n\nBuilder Submissions:` }
];

for (const sub of submissions) {
  for (let i = 0; i < sub.photoPaths.length; i++) {
    const base64Data = fs.readFileSync(sub.photoPaths[i]).toString('base64');
    contents.push({ text: `=== Builder: ${sub.nickname} (Photo ${i + 1} of ${sub.photoPaths.length}) ===` });
    contents.push({ inlineData: { mimeType: 'image/jpeg', data: base64Data } });
  }
}
```

#### System Prompt Instructions
* You are the charismatic, encouraging, and witty head judge of a casual LEGO building competition.
* The current build challenge prompt is: `{{prompt}}`.
* Write all builder critiques, praise, humorous superlatives, and the winner announcement entirely in the language corresponding to: `{{language}}`.
* Each builder's photos are prefaced with `=== Builder: <nickname> ===`. Group your evaluation strictly by these builder identifiers.
* Evaluate each participant's build based on creativity, adherence to the challenge prompt, structural cleverness, and color/part usage.
* For every participant, provide enthusiastic praise highlighting what is specifically commendable about their build.
* Award each participant a humorous, unique superlative award title (e.g., "The Zero-Gravity Defier", "Mistrz Monochromatycznego Minimalizmu").
* Select exactly one overall winner and justify the decision based on overall execution and storytelling.
* If an image appears to be a non-LEGO object or prank submission, critique it playfully within the LEGO context rather than refusing the task.

#### Gemini Response JSON Schema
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
* **Language & Voice Selection**: A dropdown on `/host` populates system voices (`window.speechSynthesis.getVoices()`), allowing the host to select English, Polish, German, Spanish, etc. The chosen language code is passed to Gemini during evaluation.
* **Autoplay Compliance via "Begin Award Ceremony"**: When evaluation completes, the host UI transitions to a "Results Ready" screen with a prominent "Begin Award Ceremony" button. Clicking this button directly unlocks speech playback within a synchronous user gesture stack.
* **Natural Pacing with `Intl.Segmenter`**: The announcer splits Gemini's narrative into sentence chunks using `Intl.Segmenter({ granularity: 'sentence' })` and inserts a 300ms pause delay before speaking subsequent chunks to provide natural emcee breathing room.
* **Stage-by-Stage Reveal Carousel**:
  1. **Spotlight Stage**: Each builder's photos are enlarged on screen one at a time from `/uploads/` while the speech synthesizer reads their specific strengths and superlative award.
  2. **Drumroll Stage**: A 3-second animated suspense screen.
  3. **Champion Reveal**: The winner's creation is spotlighted with celebration animations and the victory commentary is spoken.
* **Synchronized Captions**: Subtitles render on-screen in sync with speech playback so attendees can read along regardless of volume or background noise.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative 1: Cloud-Based Text-to-Speech (Google Cloud TTS / ElevenLabs)
* **Pros**: Highly natural voice timbre, emotive inflection, and reliable pronunciation across operating systems.
* **Cons**: Requires external Google Cloud or ElevenLabs service account credentials, network bandwidth to stream audio files, and introduces recurring API per-character costs.
* **Reason for Rejection**: Rejected by author in favor of native browser Web Speech API (`window.speechSynthesis`) to eliminate external account configuration, billing overhead, and operational complexity for a casual local gathering.

### Alternative 2: Dedicated Native Mobile Application (React Native / Flutter)
* **Pros**: Direct access to hardware camera APIs, background execution stability, and offline local caching.
* **Cons**: Requires every party participant to download and install an application from an app store or sideload an APK, introducing massive onboarding friction that halts casual party momentum.
* **Reason for Rejection**: Rejected by author in favor of mobile web (`/join`) to allow instant friction-free participation via camera QR code scan without app store downloads.

### Alternative 3: Server-Side Image Downscaling (Sharp / ImageMagick)
* **Pros**: Offloads image processing from low-powered mobile devices to the host machine.
* **Cons**: Requires uploading uncompressed raw 10–15 MB camera images across the local Wi-Fi. In an event with 5–8 players, 100–200 MB of uncompressed image data would flood the local router, creating latency spikes and upload timeouts.
* **Reason for Rejection**: Rejected by author in favor of client-side canvas compression (`createImageBitmap` + HTML5 canvas) to ensure uploaded payloads are reduced by ~95% (~250 KB per photo) before ever touching the local Wi-Fi.

### Alternative 4: Independent Gemini Evaluation Calls Per Participant
* **Pros**: Simpler prompt engineering and decoupled evaluation failures per player.
* **Cons**: Multiple sequential or concurrent LLM calls increase total token usage, multiply latency, and prevent the model from forming relative comparative judgments across builds or distributing unique, non-duplicative superlative awards.
* **Reason for Rejection**: Rejected by author in favor of a single batched multimodal comparison call, which provides direct comparative context, ensures cohesive superlative distribution, and minimizes API roundtrips.

### Alternative 5: Bi-Directional Full-Duplex WebSockets (`ws`)
* **Pros**: Low overhead, single persistent full-duplex socket for both state updates and photo uploads.
* **Cons**: When mobile phones turn off their displays or sleep, browsers frequently sever WebSocket connections without a graceful close handshake, requiring complex client-side reconnection, ping-pong heartbeats, and backoff queues.
* **Reason for Rejection**: Rejected by author in favor of Server-Sent Events (SSE) + REST POST, which provides native browser reconnection via `EventSource` and standard multipart HTTP upload semantics.

### Alternative 6: Server-Side Disk Persistence (`current_round.json`)
* **Pros**: Survives server process crashes during a round.
* **Cons**: Node.js in-memory state already survives host browser tab reloads and reconnects; introducing disk serialization, file locking, and schema migrations adds operational complexity for a 15-minute party game.
* **Reason for Rejection**: Rejected by author in favor of in-memory state management, adhering to Non-Goal 37.

--------------------------------------------------------------------------------

## Non-Functional Requirements

### Security & Privacy
* **Local LAN Boundary**: The service binds to `0.0.0.0` for local subnet access only. No external ports or public internet exposure is configured.
* **Zero Persistence of Personal Data**: Nicknames and photos are ephemeral, maintained in-memory and in temporary `/uploads`. They are purged upon initiating a new round.
* **Gemini API Key Protection**: The Google Gemini API key resides solely on the host machine as an environment variable (`GEMINI_API_KEY`) and is never leaked or exposed to mobile web clients.

### Performance & Latency
* **Client Compression Throughput**: Canvas downscaling and JPEG compression must complete in under 500ms per image on modern mobile hardware.
* **Host Evaluation Turnaround**: Total time from host clicking "Start Evaluation" to receiving the Gemini structured JSON response must target <8 seconds (achieved by capping submissions to 2 photos per player).
* **Lightweight Bundle Footprint**: Mobile client bundle size must remain under 100 KB (uncompressed) with zero external JavaScript frameworks to guarantee instant loads over local Wi-Fi.

### Operational Resilience
* **Transient API Retry**: The host screen provides an explicit "Retry Evaluation" button if Gemini times out or encounters a 429/500 error, preserving uploaded photos in server memory without requiring players to resubmit.
* **Browser Sleep Resilience**: If a mobile device sleeps or is refreshed, `localStorage` preserves the participant's `clientToken` and nickname keyed by `roundId`, automatically re-attaching them to their submission slot upon reconnection.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `package.json` (Create)
* **Type / Scope**: Project Configuration & Dependency Manifest
* **Proposed Changes**: Configures `"type": "module"`, defines project metadata, npm scripts (`dev`, `build`, `typecheck`, `start`, `test`, `lint`), and runtime dependencies: `fastify` (HTTP framework), `@fastify/static` (frontend and photo serving), `@fastify/multipart` (image upload streaming), `@google/genai` (official Google Gen AI SDK for Gemini 2.0 Flash), `qrcode` (backend QR generation), and `dotenv` (environment configuration). Development dependencies include `typescript`, `@types/node`, `@types/qrcode`, `tsx` (TypeScript execution runtime), `vitest` (unit testing), and `eslint`.

#### 2. `tsconfig.json` (Create)
* **Type / Scope**: TypeScript Compiler Configuration
* **Proposed Changes**: Configures modern strict TypeScript settings targeting `ES2022` with `NodeNext` module resolution, strict null checks, and clean server module imports.

#### 3. `.env.example` (Create)
* **Type / Scope**: Environment Configuration Template
* **Proposed Changes**: Documents runtime environment variables: `GEMINI_API_KEY` (required Google GenAI key), `PORT` (defaults to 3000), `HOST` (defaults to `0.0.0.0`), and optional `HOST_IP` override.

#### 4. `src/types.ts` (Create)
* **Type / Scope**: Shared TypeScript Domain Models
* **Proposed Changes**: Defines common domain models and contracts:
  * `RoundState = 'LOBBY' | 'BUILDING' | 'EVALUATING' | 'SHOWCASE'`.
  * `ParticipantSubmission`: `{ clientToken: string; nickname: string; photoPaths: string[] }`.
  * `ServerEvent`: Union of typed SSE payloads (`ROUND_STATE_CHANGED`, `PARTICIPANT_JOINED`, `PARTICIPANT_UPDATED`, `EVALUATION_COMPLETED`, `EVALUATION_FAILED`).
  * `GeminiEvaluationResponse`: Structured schema interface for Gemini evaluation responses.

#### 5. `src/data/prompts.json` (Create)
* **Type / Scope**: Challenge Prompts Dataset
* **Proposed Changes**: JSON array containing 50+ curated party-style LEGO building prompts (e.g., "Build a futuristic space rover", "Construct an impenetrable medieval castle gate", "Design a whimsical monster that loves ice cream").

#### 6. `src/server.ts` (Create)
* **Type / Scope**: Backend Server Entry Point
* **Proposed Changes**: Initializes Fastify, auto-creates `/uploads` via `fs.mkdirSync(UPLOAD_DIR, { recursive: true })`, registers `@fastify/multipart` (2 MB limit per file), registers `@fastify/static` for `/public` (frontend assets) and a second instance for `/uploads` (prefix `/uploads/`), resolves active Wi-Fi LAN IPv4 address (filtering out virtual Docker/VPN adapters and respecting `HOST_IP`), logs the access URL, mounts route controllers, and binds to `0.0.0.0:3000`.

#### 7. `src/state.ts` (Create)
* **Type / Scope**: In-Memory Round State Manager
* **Proposed Changes**: Implements the 4-phase state machine (`LOBBY`, `BUILDING`, `EVALUATING`, `SHOWCASE`). Manages active participants mapping `clientToken` to `nickname` and uploaded photo paths. Rejects photo uploads unless state is strictly `BUILDING`. Idempotently replaces photos if a participant resubmits. Provides atomic `resetRound()` that cleans up `/uploads` files and resets participant state.

#### 8. `src/sse.ts` (Create)
* **Type / Scope**: Server-Sent Events Broadcast Engine
* **Proposed Changes**: Maintains the set of active `FastifyReply` event streams for `/api/events`. Exposes a strongly-typed `broadcast(event: ServerEvent)` method. Attaches `req.raw.on('close')` listeners to cleanly prune disconnected clients and avoid memory leaks. Includes 15-second keep-alive comments (`:ping\n\n`).

#### 9. `src/gemini.ts` (Create)
* **Type / Scope**: Multimodal Gemini Service Integration
* **Proposed Changes**: Initializes `GoogleGenAI` client using `process.env.GEMINI_API_KEY`. Provides `evaluateRound(prompt: string, language: string, submissions: ParticipantSubmission[]): Promise<GeminiEvaluationResponse>`. Reads uploaded photos from `/uploads`, converts them to base64 inline parts interleaved with builder delimiters (`=== Builder: <nickname> ===`), and calls `ai.models.generateContent` on `gemini-2.0-flash` with structured JSON schema enforcement and language instructions. Includes an automatic single-retry wrapper with a 15-second timeout.

#### 10. `src/routes/round.ts` (Create)
* **Type / Scope**: Fastify Route Controller (Host Operations)
* **Proposed Changes**: Implements host-facing REST endpoints:
  * `GET /api/round`: Returns current phase, prompt, builder summary, `joinUrl`, and server-rendered `qrDataUrl` (generated via `QRCode.toDataURL(joinUrl)`).
  * `POST /api/round/start`: Accepts `{ prompt: string }`, transitions state to `BUILDING`, and broadcasts `ROUND_STATE_CHANGED`.
  * `POST /api/round/evaluate`: Accepts `{ language: string }`, atomically transitions state to `EVALUATING`, invokes `gemini.evaluateRound()`, transitions to `SHOWCASE`, and broadcasts `EVALUATION_COMPLETED`. If evaluation fails, reverts state to `BUILDING` and broadcasts `EVALUATION_FAILED`.
  * `POST /api/round/reset`: Purges temporary photos, resets state to `LOBBY`, and broadcasts `ROUND_STATE_CHANGED`.
  * `GET /api/prompts/random`: Returns a random prompt from `src/data/prompts.json`.

#### 11. `src/routes/submissions.ts` (Create)
* **Type / Scope**: Fastify Route Controller (Participant Operations)
* **Proposed Changes**: Implements mobile-facing REST endpoints:
  * `POST /api/join`: Accepts `{ clientToken, nickname }`. Registers lobby presence, assigns unique nickname with suffix if necessary, and broadcasts `PARTICIPANT_JOINED`.
  * `POST /api/submissions`: Validates round state (returns 423 Locked if not `BUILDING`), processes multipart stream with 1–2 images, writes files to `/uploads`, replaces any previous photos for that `clientToken`, updates state, and broadcasts `PARTICIPANT_UPDATED`. Returns `{ success: true, photoCount: number }`.

#### 12. `public/host/index.html` (Create)
* **Type / Scope**: Central Host Display View
* **Proposed Changes**: Markup for the 10-foot party display:
  * **Header**: Challenge banner and round status pill.
  * **Lobby Mode**: Challenge prompt input, "Roll Random Challenge" button, language/voice select dropdown, QR code image (`<img id="qr-image">`), and router AP isolation advisory banner.
  * **Building Mode**: Real-time builder grid with photo readiness badges and "Start Evaluation" button.
  * **Deliberation Mode**: Animated status cards ("Consulting Master Builders...").
  * **Results Ready / Showcase Mode**: Prominent "Begin Award Ceremony" button, full-screen builder spotlight carousel rendering photos from `/uploads/`, synchronized caption card, and confetti celebration for the winner.

#### 13. `public/host/host.js` (Create)
* **Type / Scope**: Central Host Client Application Logic
* **Proposed Changes**: Connects to `/api/events` via `EventSource`. Populates voices from `speechSynthesis.getVoices()`. On clicking "Begin Award Ceremony", triggers sequential Web Speech playback chunked with `Intl.Segmenter` (with 300ms inter-sentence delays) synchronized with spotlight slide transitions. Handles `EVALUATION_FAILED` by displaying an error card with a "Retry Evaluation" button.

#### 14. `public/host/host.css` (Create)
* **Type / Scope**: Host Presentation Styling
* **Proposed Changes**: High-contrast, vibrant, TV-optimized CSS featuring large typography legible from 10 feet away, card layouts, and CSS keyframe animations for deliberation and celebration.

#### 15. `public/join/index.html` (Create)
* **Type / Scope**: Mobile Participant Controller View
* **Proposed Changes**: Touch-friendly mobile HTML interface containing:
  * Nickname input field and "Join Game" button.
  * Active challenge prompt banner.
  * 2-slot photo upload grid with file input (`<input type="file" accept="image/*">` without forcing `capture="environment"` to allow gallery access).
  * Canvas-rendered thumbnail cards with retake icons.
  * "Submit Build" button and submission status badge.

#### 16. `public/join/join.js` (Create)
* **Type / Scope**: Mobile Participant Client Application Logic
* **Proposed Changes**: Retrieves or generates `clientToken` in `localStorage` keyed by `roundId`. Compresses images via Canvas downscaling (max 1600px, JPEG 0.78). Dispatches `POST /api/join` on entering nickname and `POST /api/submissions` on clicking "Submit Build". Listens to SSE `/api/events` to disable inputs when round transitions to `EVALUATING`.

#### 17. `public/join/join.css` (Create)
* **Type / Scope**: Mobile Interface Styling
* **Proposed Changes**: Clean, responsive, mobile-first CSS optimized for iOS Safari and Android Chrome, featuring large touch targets (minimum 48px), visual upload progress bars, and mobile viewport units (`100dvh`).

#### 18. `tests/state.test.ts` (Create)
* **Type / Scope**: Unit Test Suite
* **Proposed Changes**: Unit tests covering `src/state.ts`:
  * Verifies state transitions (`LOBBY` ➔ `BUILDING` ➔ `EVALUATING` ➔ `SHOWCASE` ➔ `LOBBY`).
  * Asserts that photo uploads are rejected when state is not `BUILDING`.
  * Asserts that participants cannot upload more than 2 photos.
  * Asserts that resubmission idempotently overwrites existing photos for that `clientToken`.
  * Asserts that `resetRound()` purges temporary files and participant records.

#### 19. `tests/gemini.test.ts` (Create)
* **Type / Scope**: Unit Test Suite
* **Proposed Changes**: Unit tests covering `src/gemini.ts`:
  * Validates prompt structure and image bundling with builder delimiters (`=== Builder: <name> ===`).
  * Validates dynamic inclusion of language parameter in system instructions.
  * Tests mock JSON response schema validation against `GeminiEvaluationResponse`.
  * Verifies retry handling on simulated network timeout.

#### 20. `README.md` (Modify)
* **Type / Scope**: Project Documentation
* **Proposed Changes**: Comprehensive documentation covering:
  * Prerequisites: Node.js 20+, Google Gemini API key.
  * Quickstart: `npm install`, `cp .env.example .env`, `npm run dev`.
  * Network configuration: Ensuring host and phones share the same Wi-Fi subnet; troubleshooting router AP isolation.
  * How to play: Host screen setup on TV, phone QR scan, building, and automated speech judging.

---

### Verification Plan

* **Compilation/Build**:
  * Execute `npm run build` (`tsc -p tsconfig.json`) and `npm run typecheck` (`tsc --noEmit`) to verify strict TypeScript type checking without errors.
* **Unit Tests**:
  * Execute `npx vitest run` to run `tests/state.test.ts` and `tests/gemini.test.ts`, targeting 100% pass rate.
* **Static Analysis & Linting**:
  * Run `npx eslint .` to verify zero syntax, type, or formatting violations.
* **End-to-End Manual Verification Protocol**:
  1. **LAN Pairing Test**: Launch server via `npm run dev`, verify LAN IP is printed (e.g., `http://192.168.1.50:3000/host`), scan on-screen QR code from a mobile phone on the same Wi-Fi, enter nickname, and confirm host screen updates participant count.
  2. **Client Compression & Upload Test**: On the mobile device, select/capture 2 photos. Verify network inspector shows payload sizes under 300 KB per photo, and verify the host screen updates to "2/2 photos ready" via SSE without page refresh.
  3. **Idempotent Overwrite Test**: Re-take 1 photo and submit again before evaluation. Verify the server replaces the previous photo and the count remains 2.
  4. **Session Locking Test**: Host clicks "Start Evaluation". On mobile client, attempt to upload another photo; verify the server rejects with HTTP 423 and the phone displays "Submissions closed".
  5. **Multimodal Evaluation & Narration Test**: Verify the Gemini API returns structured JSON in the selected language, the host screen enters "Results Ready", and clicking "Begin Award Ceremony" triggers spotlight slides with photos from `/uploads/` and synchronized Web Speech narration, concluding with the champion reveal.
  6. **Round Reset Test**: Host clicks "New Round". Verify state returns to `LOBBY`, participant cards reset, and temporary photos in `/uploads` are purged.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
