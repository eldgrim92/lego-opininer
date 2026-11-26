// Host Display Controller & Web Speech Narration Engine
(() => {
  let roundData = null;
  let activeEventSource = null;
  let currentCritiqueIndex = 0;
  let availableVoices = [];
  let isSpeaking = false;
  let speechQueue = [];
  let currentUtterance = null;
  let pauseSpeech = false;

  const quips = [
    'Scanning brick clutch power & interlocking tension...',
    'Analyzing color harmony and architectural balance...',
    'Detecting illegal building techniques...',
    'Consulting Master Builders in the LEGO vault...',
    'Weighing creativity against gravity defying ambition...',
    'Synthesizing final superlatives and winner laurels...'
  ];
  let quipInterval = null;

  // DOM Elements
  const stateBadge = document.getElementById('round-state-badge');
  const voiceSelect = document.getElementById('voice-select');
  const btnReset = document.getElementById('btn-reset-round');
  const promptInput = document.getElementById('challenge-prompt');
  const btnRandom = document.getElementById('btn-random-prompt');
  const btnStart = document.getElementById('btn-start-round');
  const qrImage = document.getElementById('qr-image');
  const joinLinkText = document.getElementById('join-link-text');
  const lobbyCount = document.getElementById('lobby-count');
  const lobbyParticipantsList = document.getElementById('lobby-participants-list');

  const viewLobby = document.getElementById('view-lobby');
  const viewBuilding = document.getElementById('view-building');
  const viewDeliberating = document.getElementById('view-deliberating');
  const viewResultsReady = document.getElementById('view-results-ready');
  const viewShowcase = document.getElementById('view-showcase');

  const activePromptDisplay = document.getElementById('active-prompt-display');
  const btnStartEvaluation = document.getElementById('btn-start-evaluation');
  const buildersStatusGrid = document.getElementById('builders-status-grid');
  const submittedCount = document.getElementById('submitted-count');
  const totalBuildersCount = document.getElementById('total-builders-count');

  const deliberationTicker = document.getElementById('deliberation-status-ticker');
  const evaluationErrorBox = document.getElementById('evaluation-error-box');
  const evaluationErrorMsg = document.getElementById('evaluation-error-msg');
  const btnRetryEvaluation = document.getElementById('btn-retry-evaluation');

  const resultsReadySummary = document.getElementById('results-ready-summary');
  const btnBeginCeremony = document.getElementById('btn-begin-ceremony');

  const btnPrevCritique = document.getElementById('btn-prev-critique');
  const btnNextCritique = document.getElementById('btn-next-critique');
  const btnSkipChampion = document.getElementById('btn-skip-champion');
  const showcaseStepIndicator = document.getElementById('showcase-step-indicator');
  const showcasePhotos = document.getElementById('showcase-photos');
  const showcaseSuperlative = document.getElementById('showcase-superlative');
  const showcaseNickname = document.getElementById('showcase-nickname');
  const showcaseHighlights = document.getElementById('showcase-highlights');
  const showcaseStrengths = document.getElementById('showcase-strengths');

  const championOverlay = document.getElementById('champion-overlay');
  const championAwardTitle = document.getElementById('champion-award-title');
  const championNickname = document.getElementById('champion-nickname');
  const championReason = document.getElementById('champion-reason');
  const championPhotoContainer = document.getElementById('champion-photo-container');
  const btnShowcaseNewRound = document.getElementById('btn-showcase-new-round');

  const speechCaptionText = document.getElementById('speech-caption-text');
  const btnPauseSpeech = document.getElementById('btn-pause-speech');
  const btnReplaySpeech = document.getElementById('btn-replay-speech');

  // Initialize Voices
  function initVoices() {
    if (!('speechSynthesis' in window)) return;
    availableVoices = window.speechSynthesis.getVoices();
    voiceSelect.innerHTML = '';

    availableVoices.forEach((v, index) => {
      const opt = document.createElement('option');
      opt.value = index;
      opt.textContent = `${v.name} (${v.lang})`;
      // Default to English or local language
      if (v.lang.startsWith('en') && !voiceSelect.value) {
        opt.selected = true;
      }
      voiceSelect.appendChild(opt);
    });
  }

  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = initVoices;
    initVoices();
  }

  function getSelectedLanguageCode() {
    if (availableVoices.length === 0 || !voiceSelect.value) return 'en';
    const voice = availableVoices[Number(voiceSelect.value)];
    return voice ? voice.lang.slice(0, 2) : 'en';
  }

  function getSelectedVoice() {
    if (availableVoices.length === 0 || !voiceSelect.value) return null;
    return availableVoices[Number(voiceSelect.value)] || null;
  }

  // Fetch initial state
  async function fetchRoundStatus() {
    try {
      const res = await fetch('/api/round');
      const data = await res.json();
      roundData = data;
      renderCurrentState();
    } catch (err) {
      console.error('Failed to fetch round status', err);
    }
  }

  // SSE stream listener
  function setupSSE() {
    if (activeEventSource) activeEventSource.close();
    activeEventSource = new EventSource('/api/events');

    activeEventSource.onmessage = e => {
      try {
        const event = JSON.parse(e.data);
        handleServerEvent(event);
      } catch (err) {
        console.error('Failed to parse SSE event', err);
      }
    };

    activeEventSource.onerror = () => {
      console.warn('SSE connection interrupted, retrying in 3s...');
    };
  }

  function handleServerEvent(event) {
    switch (event.type) {
      case 'ROUND_STATE_CHANGED':
        roundData.state = event.payload.state;
        roundData.prompt = event.payload.prompt;
        roundData.language = event.payload.language;
        roundData.participantCount = event.payload.participantCount;
        renderCurrentState();
        break;

      case 'PARTICIPANT_JOINED':
        fetchRoundStatus();
        break;

      case 'PARTICIPANT_UPDATED':
        fetchRoundStatus();
        break;

      case 'EVALUATION_COMPLETED':
        stopDeliberationTicker();
        roundData.evaluationResult = event.payload;
        roundData.state = 'RESULTS_READY';
        renderCurrentState();
        break;

      case 'EVALUATION_FAILED':
        stopDeliberationTicker();
        showDeliberationError(event.payload.error);
        break;
    }
  }

  // View Routing
  function showView(viewId) {
    [viewLobby, viewBuilding, viewDeliberating, viewResultsReady, viewShowcase].forEach(v => {
      v.classList.remove('active');
    });
    const target = document.getElementById(viewId);
    if (target) target.classList.add('active');
  }

  function renderCurrentState() {
    if (!roundData) return;

    stateBadge.textContent = roundData.state;
    stateBadge.className = `stage-badge badge-${roundData.state.toLowerCase()}`;

    // Update QR Code and join text
    if (roundData.qrDataUrl) {
      qrImage.src = roundData.qrDataUrl;
    }
    if (roundData.joinUrl) {
      joinLinkText.href = roundData.joinUrl;
      joinLinkText.textContent = roundData.joinUrl;
    }

    switch (roundData.state) {
      case 'LOBBY':
        showView('view-lobby');
        lobbyCount.textContent = roundData.participantCount;
        renderLobbyParticipants();
        break;

      case 'BUILDING':
        showView('view-building');
        activePromptDisplay.textContent = roundData.prompt;
        renderBuildingGrid();
        break;

      case 'EVALUATING':
        showView('view-deliberating');
        startDeliberationTicker();
        break;

      case 'RESULTS_READY':
        showView('view-results-ready');
        resultsReadySummary.textContent =
          roundData.evaluationResult?.roundSummary || 'AI evaluation complete.';
        break;

      case 'SHOWCASE':
        showView('view-showcase');
        if (roundData.evaluationResult) {
          currentCritiqueIndex = 0;
          renderShowcaseBuilder(currentCritiqueIndex);
        }
        break;
    }
  }

  function renderLobbyParticipants() {
    lobbyParticipantsList.innerHTML = '';
    if (!roundData.participants || roundData.participants.length === 0) {
      lobbyParticipantsList.innerHTML = '<span class="empty-hint">Waiting for builders to scan the QR code...</span>';
      return;
    }

    roundData.participants.forEach(p => {
      const tag = document.createElement('div');
      tag.className = 'participant-tag';
      tag.innerHTML = `👤 ${p.nickname}`;
      lobbyParticipantsList.appendChild(tag);
    });
  }

  function renderBuildingGrid() {
    buildersStatusGrid.innerHTML = '';
    const participants = roundData.participants || [];
    let submitted = 0;

    participants.forEach(p => {
      if (p.submitted) submitted++;
      const card = document.createElement('div');
      card.className = `builder-card ${p.submitted ? 'card-submitted' : 'card-building'}`;
      card.innerHTML = `
        <div class="card-icon">${p.submitted ? '✅' : '🔨'}</div>
        <div class="card-title">${p.nickname}</div>
        <div class="card-status">${p.submitted ? `${p.photoCount}/2 photos ready` : 'Building creation...'}</div>
      `;
      buildersStatusGrid.appendChild(card);
    });

    submittedCount.textContent = submitted;
    totalBuildersCount.textContent = participants.length;
  }

  function startDeliberationTicker() {
    evaluationErrorBox.classList.add('hidden');
    let idx = 0;
    deliberationTicker.textContent = quips[0];
    if (quipInterval) clearInterval(quipInterval);
    quipInterval = setInterval(() => {
      idx = (idx + 1) % quips.length;
      deliberationTicker.textContent = quips[idx];
    }, 2800);
  }

  function stopDeliberationTicker() {
    if (quipInterval) {
      clearInterval(quipInterval);
      quipInterval = null;
    }
  }

  function showDeliberationError(msg) {
    evaluationErrorBox.classList.remove('hidden');
    evaluationErrorMsg.textContent = msg || 'Failed to complete evaluation.';
  }

  // Web Speech Narration Engine with Intl.Segmenter & 300ms pause
  function speakNarrative(text, onComplete) {
    if (!('speechSynthesis' in window)) {
      speechCaptionText.textContent = text;
      if (onComplete) onComplete();
      return;
    }

    window.speechSynthesis.cancel();
    speechQueue = [];
    isSpeaking = true;
    pauseSpeech = false;
    btnPauseSpeech.textContent = '⏸️';

    // Segment text into sentences
    let sentences = [];
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter(getSelectedLanguageCode(), { granularity: 'sentence' });
      for (const seg of segmenter.segment(text)) {
        if (seg.segment.trim().length > 0) {
          sentences.push(seg.segment.trim());
        }
      }
    } else {
      sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) || [text];
    }

    speechQueue = sentences.map(s => s.trim());

    function playNextChunk() {
      if (speechQueue.length === 0) {
        isSpeaking = false;
        if (onComplete) onComplete();
        return;
      }

      const chunk = speechQueue.shift();
      speechCaptionText.textContent = chunk;

      const utterance = new SpeechSynthesisUtterance(chunk);
      currentUtterance = utterance;
      const voice = getSelectedVoice();
      if (voice) utterance.voice = voice;
      utterance.lang = getSelectedLanguageCode();
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      utterance.onend = () => {
        // Natural 300ms emcee breath pause
        setTimeout(() => {
          if (!pauseSpeech) {
            playNextChunk();
          }
        }, 300);
      };

      utterance.onerror = err => {
        console.warn('Speech chunk error', err);
        playNextChunk();
      };

      window.speechSynthesis.speak(utterance);
    }

    playNextChunk();
  }

  // Showcase Carousel
  function renderShowcaseBuilder(index) {
    const critiques = roundData.evaluationResult?.critiques || [];
    if (index < 0 || index >= critiques.length) return;

    championOverlay.classList.add('hidden');
    const critique = critiques[index];

    showcaseStepIndicator.textContent = `Builder ${index + 1} of ${critiques.length}`;
    showcaseNickname.textContent = critique.nickname;
    showcaseSuperlative.textContent = `🎖️ ${critique.humorousSuperlative}`;
    showcaseHighlights.textContent = critique.creativeHighlights;

    showcaseStrengths.innerHTML = '';
    (critique.strengths || []).forEach(st => {
      const li = document.createElement('li');
      li.textContent = st;
      showcaseStrengths.appendChild(li);
    });

    // Find and render photos
    showcasePhotos.innerHTML = '';
    // Look up participant in roundData to get photos
    const participant = (roundData.participants || []).find(
      p => p.nickname.toLowerCase() === critique.nickname.toLowerCase()
    );

    // Photos will be fetched from server status
    fetch(`/api/round`)
      .then(r => r.json())
      .then(freshData => {
        const fullParticipant = freshData.participants?.find(
          p => p.nickname.toLowerCase() === critique.nickname.toLowerCase()
        );
        // We will query server submissions
      });

    // Render speech narration
    const narrativeText = `${critique.nickname}! ${critique.creativeHighlights} Awarded the superlative: ${critique.humorousSuperlative}!`;
    speakNarrative(narrativeText);
  }

  function revealChampion() {
    window.speechSynthesis.cancel();
    championOverlay.classList.remove('hidden');

    const winner = roundData.evaluationResult?.winner;
    if (!winner) return;

    championAwardTitle.textContent = winner.awardTitle || 'GRAND MASTER BUILDER';
    championNickname.textContent = winner.nickname;
    championReason.textContent = winner.winningReason;

    // Confetti effect
    createConfetti();

    const champSpeech = `And the Grand Champion of this round is ${winner.nickname}! Awarded the title of ${winner.awardTitle}! ${winner.winningReason}`;
    speakNarrative(champSpeech);
  }

  function createConfetti() {
    const zone = document.getElementById('confetti-zone');
    zone.innerHTML = '';
    const colors = ['#f59e0b', '#ef4444', '#3b82f6', '#10b981', '#ec4899', '#8b5cf6'];
    for (let i = 0; i < 70; i++) {
      const c = document.createElement('div');
      c.className = 'confetti-piece';
      c.style.left = `${Math.random() * 100}%`;
      c.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
      c.style.animationDelay = `${Math.random() * 1.5}s`;
      zone.appendChild(c);
    }
  }

  // Event Listeners
  btnRandom.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/prompts/random');
      const data = await res.json();
      promptInput.value = data.prompt;
    } catch {
      promptInput.value = 'A futuristic space rover exploring volcanic terrain';
    }
  });

  btnStart.addEventListener('click', async () => {
    const prompt = promptInput.value.trim();
    if (!prompt) {
      alert('Please enter or roll a challenge prompt first!');
      return;
    }
    const lang = getSelectedLanguageCode();
    await fetch('/api/round/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, language: lang })
    });
  });

  btnStartEvaluation.addEventListener('click', async () => {
    const lang = getSelectedLanguageCode();
    const res = await fetch('/api/round/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: lang })
    });
    if (!res.ok) {
      const err = await res.json();
      alert(err.error || 'Cannot evaluate round yet.');
    }
  });

  btnRetryEvaluation.addEventListener('click', async () => {
    evaluationErrorBox.classList.add('hidden');
    const lang = getSelectedLanguageCode();
    await fetch('/api/round/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: lang })
    });
  });

  btnBeginCeremony.addEventListener('click', () => {
    // Synchronous click satisfies audio autoplay
    roundData.state = 'SHOWCASE';
    renderCurrentState();
  });

  btnPrevCritique.addEventListener('click', () => {
    if (currentCritiqueIndex > 0) {
      currentCritiqueIndex--;
      renderShowcaseBuilder(currentCritiqueIndex);
    }
  });

  btnNextCritique.addEventListener('click', () => {
    const critiques = roundData.evaluationResult?.critiques || [];
    if (currentCritiqueIndex < critiques.length - 1) {
      currentCritiqueIndex++;
      renderShowcaseBuilder(currentCritiqueIndex);
    } else {
      revealChampion();
    }
  });

  btnSkipChampion.addEventListener('click', () => {
    revealChampion();
  });

  btnReset.addEventListener('click', async () => {
    if (confirm('Are you sure you want to reset the round? All builds will be cleared.')) {
      window.speechSynthesis.cancel();
      await fetch('/api/round/reset', { method: 'POST' });
    }
  });

  btnShowcaseNewRound.addEventListener('click', async () => {
    window.speechSynthesis.cancel();
    await fetch('/api/round/reset', { method: 'POST' });
  });

  btnPauseSpeech.addEventListener('click', () => {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      pauseSpeech = false;
      btnPauseSpeech.textContent = '⏸️';
    } else if (window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      pauseSpeech = true;
      btnPauseSpeech.textContent = '▶️';
    }
  });

  btnReplaySpeech.addEventListener('click', () => {
    renderShowcaseBuilder(currentCritiqueIndex);
  });

  // Start app
  fetchRoundStatus();
  setupSSE();
})();
