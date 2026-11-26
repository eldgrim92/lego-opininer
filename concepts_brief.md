# LEGO Build Competition ("Lego-Opininer")

* **Author:** Patryk Straś
* **Date:** 2026-11-18

## Overview

A lightweight, zero-auth local-network web application for hosting party-style LEGO building competitions. A central host screen (laptop or TV) drives the competition flow, displays target build prompts (with random generation), presents a QR code for mobile connection, and displays live participant submission statuses. Connected mobile players take and upload up to 5 photos of their creation under their chosen nickname, with options to delete or replace photos before the round closes. Once the host triggers evaluation, the session locks and dispatches all photos to a multimodal Gemini model. The model critiques each submission, awards personalized positive highlights and witty superlatives to every builder, and announces a grand winner. The commentary and results are read aloud on the host screen using the browser's native Web Speech API in the host's selected language, synchronized with on-screen visual cards.

## Analysis

### 1. Dual-View Party Architecture (Host Screen vs. Mobile Peripheral)
* **Central Host Display (`/host`)**: Acts as the game-show emcee and spectator screen. Designed for a 10-foot TV/monitor interface with high-contrast typography, live participant cards (e.g., "Patryk: 3/5 photos ready"), an auto-generated QR code for LAN pairing, and stage-by-stage result reveals.
* **Mobile Controller (`/join`)**: Minimalist mobile-first interface optimized for camera capture (`capture="environment"`). Features a 5-slot grid for multi-angle uploads, preview thumbnails, deletion controls, and an ephemeral session token (`sessionStorage`) allowing reconnects upon page refresh.
* **LAN Discovery & Constraints**: The backend server binds to `0.0.0.0` and queries local network interfaces to broadcast its LAN IPv4 address (e.g., `http://192.168.1.50:3000/join`) inside the QR code. The UI surfaces an advisory regarding Wi-Fi AP isolation (phones must be on the same primary local network).

### 2. Client-Side Image Pre-Processing & Payload Optimization
* **Bandwidth & Latency Protection**: Raw mobile camera uploads (5–15 MB each) across multiple players would saturate local Wi-Fi and exceed Gemini request payload limits. The mobile client downscales images via HTML5 Canvas (max 1600px width/height, JPEG 0.75–0.80) to ~200–350 KB per photo before transmission.
* **EXIF Tag Normalization**: Canvas processing normalizes orientation tags (via `createImageBitmap` options) to ensure photos taken vertically on smartphones do not render sideways on the host display.

### 3. Gemini Multimodal Evaluation Mechanics
* **Comparative Multi-Builder Prompting**: All player photos are batched into a single multimodal prompt paired with the target build prompt and participant nicknames.
* **Structured JSON Contract**: Responses are constrained via `response_mime_type: "application/json"` and strict schema:
  * `roundSummary`: Brief atmospheric summary of the round.
  * `critiques`: Array per builder containing `nickname`, `creativeHighlights`, `strengths` list, and a unique `humorousSuperlative` (ensuring every participant receives positive recognition).
  * `winner`: Object containing `nickname`, `winningReason`, and custom `awardTitle`.
* **Edge Case Handling**: The system prompt instructs Gemini to handle non-LEGO or humorous submissions playfully rather than crashing or rejecting evaluations. A manual "Retry Evaluation" button guards against transient API timeouts.

### 4. Zero-Cost Audio Announcer & Browser Quirks
* **Browser Web Speech API (`window.speechSynthesis`)**: Eliminates third-party cloud TTS billing and service accounts. Host selects language and system voice from a dropdown.
* **Activation Gesture & Chrome Utterance Freezing Workarounds**: Web Speech requires an explicit user gesture (satisfied when the host clicks "Announce Results"). Because long continuous speech strings (>200 characters) frequently freeze silently in Chromium, the announcer splits the Gemini critique into sentence chunks dispatched sequentially via `speechSynthesisUtterance.onend`.
* **Synchronized Subtitles**: Captions are rendered on-screen alongside audio playback so participants can follow along even if host audio is muted.

### 5. Inventive Trade-Off Resolutions
* **AI Evaluation Latency vs. Party Momentum**: During the 5–8 second Gemini inference window, the host screen enters an animated "Deliberation Mode" with playful procedural status banners ("Scanning interlocking clutch power...", "Consulting Master Builders...") to sustain entertainment value.
* **Competitive Tension vs. Casual Inclusivity**: While 1 overall winner is crowned, the prompt contract guarantees a specific positive critique and custom superlative for every single participant.

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * Local Node.js/Bun server serving desktop `/host` and mobile `/join` routes on `0.0.0.0`.
  * LAN IP detection and QR code generation for seamless mobile pairing without typing URLs.
  * Mobile client with direct camera capture, 5-photo capacity, preview/delete, and client-side canvas compression.
  * Host dashboard with build prompt generation, live participant status, submission locking, and multi-round state management.
  * Multimodal Gemini structured evaluation comparing all submissions, generating positive critiques, superlatives, and 1 winner.
  * Sequential Web Speech API announcement with chunked utterance queueing, language selection, and synchronized on-screen caption cards.
  * Ephemeral token reconnection via `sessionStorage` to handle mobile browser refreshes.

* **Out-of-Scope Non-Goals:**
  * User authentication, login credentials, or account management.
  * Public cloud deployment or external internet tunneling (strictly local LAN operation).
  * External paid TTS services (strictly client-side browser Web Speech API).
  * Persistent database migrations or cross-session user history (in-memory state with optional ephemeral JSON round logging).

## Alternatives Weighed

* **Cloud-based TTS (Google Cloud TTS / ElevenLabs)**: Rejected by author in favor of native browser Web Speech API to eliminate API billing, authentication keys, and network overhead.
* **Native Mobile Apps (React Native / Flutter)**: Rejected in favor of mobile web (`/join`) to enable instant friction-free participation via camera QR scan.
* **Server-side Image Resizing**: Rejected in favor of client-side canvas compression to prevent multiple 10MB raw image uploads from choking local Wi-Fi.
* **Independent Gemini Calls Per Builder**: Rejected in favor of a single batched multimodal comparison call, which provides direct comparative context, ensures cohesive superlative distribution, and minimizes API roundtrips.

## Key Decisions & Staging for Next Steps

* **Stack Recommendation**: Fastify or Express with WebSockets (or Server-Sent Events) for real-time submission count updates and state transitions (`LOBBY` ➔ `BUILDING` ➔ `LOCKED` ➔ `EVALUATING` ➔ `RESULTS`).
* **Handoff Target**: Ready for transition to `/egm-draft` for formal component design and endpoint specification.
