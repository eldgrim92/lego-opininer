# 🧱 Lego-Opininer

A zero-auth, local-network web application for hosting party-style LEGO building competitions with AI judging powered by Google Gemini multimodal models and browser Web Speech audio narration.

---

## 🌟 Highlights

* **Zero-Auth Instant Pairing**: Players scan a QR code on the central TV/laptop screen to immediately join via their smartphone browser (`/join`). No app installs, accounts, passwords, or cloud deployment required.
* **Hub-and-Spoke 10-Foot Display (`/host`)**: The central host machine displays the challenge prompt (with a built-in random challenge generator), auto-generated QR code, live participant submission counters, animated deliberation cards, and a dramatic stage-by-stage results reveal.
* **Client-Side Image Compression**: Smartphone cameras produce 5–15 MB raw images. The mobile client compresses photos directly in the browser via HTML5 Canvas (max 1600px bounding box, JPEG 0.78), reducing upload sizes by ~95% (~250 KB per photo) to protect home Wi-Fi and keep API payloads fast (<8s response).
* **Deterministic 4-Phase Lifecycle**: `LOBBY` ➔ `BUILDING` ➔ `EVALUATING` ➔ `SHOWCASE`. Late submissions attempted after evaluation starts are cleanly locked out (HTTP 423).
* **Multilingual Multimodal AI Judging (Gemini 3.8 Flash)**:
  * Compares all creations simultaneously in a single prompt with clear builder identifier tags (`=== Builder: <name> ===`).
  * Delivers energetic praise for every creation, highlighting creative techniques and part choices.
  * Awards every builder a unique, witty superlative title (e.g. *"The Master of Monochromatic Chaos"*, *"Mistrz Konstrukcyjnej Brawury"*).
  * Crowns exactly one grand champion with detailed justification.
  * Generates all responses in the language chosen by the host emcee (English, Polish, German, Spanish, etc.).
* **Browser-Native Web Speech Narration**:
  * Free, zero-cost text-to-speech using `window.speechSynthesis`.
  * Autoplay-compliant: The host clicks **"Begin Award Ceremony"** after evaluation, satisfying browser user gesture rules.
  * Sentence segmentation with `Intl.Segmenter` and 300ms pause delays to prevent Chromium utterance freezing and deliver natural emcee delivery.
  * Real-time synchronized on-screen caption cards and manual audio controls (Pause, Resume, Replay).

---

## 📋 Prerequisites

* **Node.js**: v20.0.0 or later (tested on Node v26)
* **npm**: v10.0.0 or later
* **Google Gemini API Key**: Obtain a free API key from [Google AI Studio](https://aistudio.google.com/).

---

## 🚀 Quickstart

1. **Clone & Install Dependencies**:
   ```bash
   git clone <repo-url>
   cd lego-opininer
   npm install
   ```

2. **Configure Environment Variables**:
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Open `.env` and set your `GEMINI_API_KEY`:
   ```env
   GEMINI_API_KEY=AIzaSy...your_gemini_api_key_here
   PORT=3000
   HOST=0.0.0.0
   ```

3. **Start Development Server**:
   ```bash
   npm run dev
   ```
   The server will detect your primary Wi-Fi LAN IP (e.g. `192.168.1.50`) and print:
   ```text
   ======================================================
   🚀 Lego-Opininer Host Server running!
   📺 Host Screen Display : http://localhost:3000/host
   📺 LAN Host Display    : http://192.168.1.50:3000/host
   📱 Mobile Players Link : http://192.168.1.50:3000/join
   ======================================================
   ```

4. **Production Build & Start**:
   ```bash
   npm run build
   npm run start
   ```

---

## 🎮 How to Play

1. **Host Setup**:
   * Open `http://localhost:3000/host` on a laptop connected to your living room TV or projector.
   * Pick your preferred narration voice/language from the top bar dropdown.
   * Enter a custom challenge or click **🎲 Roll Random Challenge** (e.g., *"A futuristic space exploration rover"*).

2. **Players Join**:
   * Attendees point their smartphone cameras at the on-screen QR code.
   * Enter a nickname and tap **🚀 Join Competition**.
   * The host TV screen displays joined players in real-time.

3. **Building & Uploading**:
   * Host clicks **▶️ Start Competition!**.
   * Players build their LEGO creations within the agreed time limit.
   * On mobile, players upload up to 2 photos (1 overview + 1 close-up). Photos are compressed and staged locally on the phone.
   * Tapping **📤 Submit My Creation** sends the batch to the host. Players can retake or update photos anytime before evaluation starts.

4. **AI Judging & Award Ceremony**:
   * Host clicks **✨ Start AI Evaluation**. Submissions lock instantly.
   * The TV shows animated deliberation cards while Gemini 2.0 Flash analyzes all builds.
   * Once evaluated, the host gathers the room and clicks **🎉 Begin Award Ceremony & Announcer**.
   * The TV cycles through builder spotlights, reads personalized accolades and superlatives out loud, and reveals the Grand Champion with confetti celebrations!
   * Click **🔄 Reset Round** to start a new competition.

---

## 📶 Network & Wi-Fi Troubleshooting

* **Same Wi-Fi Network Required**: All smartphones and the host computer must be connected to the exact same home Wi-Fi network.
* **Avoid Guest Wi-Fi (AP Isolation)**: Many home routers enable "AP Isolation" or "Client Isolation" on Guest networks, which blocks peer-to-peer communication between phones and your computer. Ensure all devices are on the primary network.
* **Manual IP Override**: If you are using VPNs, Docker, or virtual adapters and the auto-detected IP is incorrect, override it in `.env`:
  ```env
  HOST_IP=192.168.1.75
  ```

---

## 🧪 Testing & Verification

Run the test suite and TypeScript validation:

```bash
# Run unit tests (vitest)
npm run test

# Type check TypeScript
npm run typecheck

# Build TypeScript to dist/
npm run build

# Run ESLint
npm run lint
```

---

## 📁 Project Architecture

```text
lego-opininer/
├── src/
│   ├── data/
│   │   └── prompts.json          # 50+ curated party challenge prompts
│   ├── routes/
│   │   ├── round.ts              # Round lifecycle controllers (/api/round/*)
│   │   └── submissions.ts        # Participant presence & photo upload routes
│   ├── gemini.ts                 # Multimodal Gemini evaluation engine
│   ├── server.ts                 # Fastify entrypoint, LAN IP resolver & static servers
│   ├── sse.ts                    # Server-Sent Events broadcast manager
│   ├── state.ts                  # In-memory 4-phase round state machine
│   └── types.ts                  # Shared TypeScript domain models & schemas
├── public/
│   ├── host/                     # 10-foot TV host display application
│   │   ├── host.css
│   │   ├── host.js               # Web Speech engine & SSE synchronization
│   │   └── index.html
│   └── join/                     # Mobile participant controller application
│       ├── join.css
│       ├── join.js               # HTML5 Canvas compression worker
│       └── index.html
├── tests/
│   ├── gemini.test.ts            # Gemini service and error fallback tests
│   └── state.test.ts             # State machine, collision, and quota unit tests
├── docs/designs/
│   └── lego_opininer.md          # Formal technical specification
├── package.json
├── tsconfig.json
└── README.md
```

---

## 📄 License

MIT © [Patryk Straś](https://github.com/patrykstras)
