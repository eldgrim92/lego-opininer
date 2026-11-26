// Mobile Participant Controller: Multi-submission & Canvas Downscaling (PL)
(() => {
  const STORAGE_KEY_SUBMISSIONS = 'lego_device_submissions';
  const STORAGE_KEY_ACTIVE_TOKEN = 'lego_active_token';
  const STORAGE_KEY_LAST_NICKNAME = 'lego_last_nickname';
  const MAX_PHOTOS = 5;

  let activeRoundState = 'LOBBY';

  // Load or initialize device submissions
  // Each entry: { token: string, nickname: string, submitted: boolean, photoCount: number, photoUrls?: string[] }
  let deviceSubmissions = [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SUBMISSIONS);
    if (raw) deviceSubmissions = JSON.parse(raw);
    if (!Array.isArray(deviceSubmissions)) deviceSubmissions = [];
  } catch {
    deviceSubmissions = [];
  }

  let activeToken = localStorage.getItem(STORAGE_KEY_ACTIVE_TOKEN) || '';
  let lastNickname = localStorage.getItem(STORAGE_KEY_LAST_NICKNAME) || '';

  // Staged photo items for the active submission
  // Each item: { blob?: Blob, url: string, isServer?: boolean }
  let stagedItems = [];

  // DOM Elements
  const playerBadge = document.getElementById('player-badge');
  const stepJoin = document.getElementById('step-join');
  const stepBuild = document.getElementById('step-build');

  const nicknameInput = document.getElementById('nickname-input');
  const btnJoinGame = document.getElementById('btn-join-game');

  const submissionsBar = document.getElementById('submissions-bar');
  const submissionsTabs = document.getElementById('submissions-tabs');
  const btnAddDifferentBuild = document.getElementById('btn-add-different-build');

  const currentChallengePrompt = document.getElementById('current-challenge-prompt');
  const buildNicknameInput = document.getElementById('build-nickname-input');

  const photoCountBadge = document.getElementById('photo-count-badge');
  const photosGrid = document.getElementById('photos-grid');
  const triggerAddPhoto = document.getElementById('trigger-add-photo');
  const fileInputMulti = document.getElementById('file-input-multi');

  const btnSubmitBuild = document.getElementById('btn-submit-build');
  const btnSubmitAsNew = document.getElementById('btn-submit-as-new');
  const btnDeleteSubmission = document.getElementById('btn-delete-submission');
  const compressionIndicator = document.getElementById('compression-indicator');

  const submittedBadgeBox = document.getElementById('submitted-badge-box');
  const submittedBadgeTitle = document.getElementById('submitted-badge-title');
  const submittedBadgeDesc = document.getElementById('submitted-badge-desc');
  const btnPromptNewBuild = document.getElementById('btn-prompt-new-build');
  const lockedAlertBox = document.getElementById('locked-alert-box');

  function saveDeviceSubmissions() {
    localStorage.setItem(STORAGE_KEY_SUBMISSIONS, JSON.stringify(deviceSubmissions));
    if (activeToken) {
      localStorage.setItem(STORAGE_KEY_ACTIVE_TOKEN, activeToken);
    }
    if (lastNickname) {
      localStorage.setItem(STORAGE_KEY_LAST_NICKNAME, lastNickname);
    }
  }

  function getActiveSubmission() {
    return deviceSubmissions.find(s => s.token === activeToken) || null;
  }

  function updatePlayerBadge() {
    const currentSub = getActiveSubmission();
    const name = currentSub?.nickname || lastNickname;
    if (name) {
      playerBadge.textContent = name;
      playerBadge.classList.add('badge-active');
    } else {
      playerBadge.textContent = 'Niedołączony';
      playerBadge.classList.remove('badge-active');
    }
  }

  function renderSubmissionsBar() {
    if (!submissionsTabs) return;
    submissionsTabs.innerHTML = '';

    if (deviceSubmissions.length <= 1) {
      submissionsBar.classList.remove('hidden');
    } else {
      submissionsBar.classList.remove('hidden');
    }

    deviceSubmissions.forEach((sub, idx) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = `submission-tab ${sub.token === activeToken ? 'active' : ''} ${sub.submitted ? 'submitted-tab' : ''}`;

      const icon = sub.submitted ? '✓' : '✏️';
      const count = sub.photoCount || 0;
      tab.textContent = `🧱 ${sub.nickname || `Budowla ${idx + 1}`} (${count}) ${icon}`;

      tab.addEventListener('click', () => {
        if (sub.token !== activeToken) {
          switchToSubmission(sub.token);
        }
      });

      submissionsTabs.appendChild(tab);
    });
  }

  async function switchToSubmission(token) {
    activeToken = token;
    saveDeviceSubmissions();

    const currentSub = getActiveSubmission();
    if (!currentSub) return;

    buildNicknameInput.value = currentSub.nickname || '';
    updatePlayerBadge();

    // Clear staged local photos
    stagedItems.forEach(item => {
      if (item.url && !item.isServer) URL.revokeObjectURL(item.url);
    });
    stagedItems = [];

    // If already submitted and server has photos, fetch them
    if (currentSub.submitted) {
      try {
        const res = await fetch(`/api/submissions/${currentSub.token}`);
        if (res.ok) {
          const data = await res.json();
          currentSub.nickname = data.nickname;
          currentSub.photoCount = data.photoCount;
          currentSub.photoUrls = data.photoUrls || [];
          buildNicknameInput.value = currentSub.nickname;

          stagedItems = (data.photoUrls || []).map(url => ({
            url,
            isServer: true
          }));
        }
      } catch {
        // fallback to locally saved photoUrls if any
        if (currentSub.photoUrls) {
          stagedItems = currentSub.photoUrls.map(url => ({ url, isServer: true }));
        }
      }
    }

    renderGallery();
    renderSubmissionsBar();
    updateButtonStates();
  }

  function startNewSubmission() {
    const newToken = crypto.randomUUID ? crypto.randomUUID() : `token-${Date.now()}-${Math.random()}`;
    const baseNick = lastNickname || 'Budowniczy';
    const newNickname = deviceSubmissions.length > 0 ? `${baseNick} (${deviceSubmissions.length + 1})` : baseNick;

    const newSub = {
      token: newToken,
      nickname: newNickname,
      submitted: false,
      photoCount: 0,
      photoUrls: []
    };

    deviceSubmissions.push(newSub);
    activeToken = newToken;
    saveDeviceSubmissions();

    // Clear staged items
    stagedItems.forEach(item => {
      if (item.url && !item.isServer) URL.revokeObjectURL(item.url);
    });
    stagedItems = [];

    buildNicknameInput.value = newNickname;
    updatePlayerBadge();
    renderGallery();
    renderSubmissionsBar();
    updateButtonStates();

    // Notify server of presence
    fetch('/api/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientToken: newToken, nickname: newNickname })
    }).catch(() => { });

    // Focus input to allow quick rename
    buildNicknameInput.focus();
    buildNicknameInput.select();
  }

  // Fast client-side downscaling via createImageBitmap and HTML5 Canvas
  async function downscaleImage(file) {
    const MAX_DIM = 1600;
    const JPEG_QUALITY = 0.78;

    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Fallback
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise((res, rej) => {
        img.onload = () => res();
        img.onerror = rej;
        img.src = url;
      });
      bitmap = img;
    }

    let width = bitmap.width;
    let height = bitmap.height;

    if (width > MAX_DIM || height > MAX_DIM) {
      if (width > height) {
        height = Math.round((height * MAX_DIM) / width);
        width = MAX_DIM;
      } else {
        width = Math.round((width * MAX_DIM) / height);
        height = MAX_DIM;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise(resolve => {
      canvas.toBlob(b => resolve(b), 'image/jpeg', JPEG_QUALITY);
    });

    return blob;
  }

  async function handleFilesSelected(fileList) {
    if (!fileList || fileList.length === 0) return;

    const availableSlots = MAX_PHOTOS - stagedItems.length;
    if (availableSlots <= 0) {
      alert(`Osiągnięto limit ${MAX_PHOTOS} zdjęć na tę budowlę.`);
      return;
    }

    const filesToProcess = Array.from(fileList).slice(0, availableSlots);
    compressionIndicator.classList.remove('hidden');

    try {
      for (const file of filesToProcess) {
        const compressedBlob = await downscaleImage(file);
        const previewUrl = URL.createObjectURL(compressedBlob);
        stagedItems.push({
          blob: compressedBlob,
          url: previewUrl,
          isServer: false
        });
      }
      renderGallery();
      updateButtonStates();
    } catch (err) {
      alert('Wystąpił błąd podczas optymalizacji zdjęć. Wybierz inne pliki.');
      console.error(err);
    } finally {
      compressionIndicator.classList.add('hidden');
      fileInputMulti.value = '';
    }
  }

  function removeStagedItem(index) {
    if (index >= 0 && index < stagedItems.length) {
      const item = stagedItems[index];
      if (item.url && !item.isServer) {
        URL.revokeObjectURL(item.url);
      }
      stagedItems.splice(index, 1);
      renderGallery();
      updateButtonStates();
    }
  }

  function renderGallery() {
    photoCountBadge.textContent = `${stagedItems.length} / ${MAX_PHOTOS}`;

    // Remove existing photo cards, keeping the trigger card
    const existingCards = photosGrid.querySelectorAll('.photo-card');
    existingCards.forEach(c => c.remove());

    stagedItems.forEach((item, index) => {
      const card = document.createElement('div');
      card.className = 'photo-card';

      const img = document.createElement('img');
      img.className = 'photo-thumb';
      img.src = item.url;
      img.alt = `Zdjęcie ${index + 1}`;

      const btnRemove = document.createElement('button');
      btnRemove.type = 'button';
      btnRemove.className = 'btn-remove-thumb';
      btnRemove.innerHTML = '✕';
      btnRemove.title = 'Usuń to zdjęcie';
      btnRemove.addEventListener('click', e => {
        e.stopPropagation();
        removeStagedItem(index);
      });

      card.appendChild(img);
      card.appendChild(btnRemove);
      photosGrid.insertBefore(card, triggerAddPhoto);
    });

    if (stagedItems.length >= MAX_PHOTOS) {
      triggerAddPhoto.classList.add('hidden');
    } else {
      triggerAddPhoto.classList.remove('hidden');
    }
  }

  function updateButtonStates() {
    const currentSub = getActiveSubmission();
    const hasPhotos = stagedItems.length > 0;
    const isBuilding = activeRoundState === 'BUILDING';

    btnSubmitBuild.disabled = !hasPhotos || !isBuilding;

    if (currentSub && currentSub.submitted) {
      btnSubmitBuild.textContent = '🔄 Zaktualizuj tę budowlę';
      btnDeleteSubmission.classList.remove('hidden');
      submittedBadgeBox.classList.remove('hidden');
      submittedBadgeTitle.textContent = `Budowla „${currentSub.nickname}” przesłana!`;
      submittedBadgeDesc.textContent = `Zapisano ${currentSub.photoCount || stagedItems.length} zdjęć u sędziego. Możesz je zaktualizować przed zamknięciem rundy.`;
    } else {
      btnSubmitBuild.textContent = '📤 Prześlij tę budowlę';
      btnDeleteSubmission.classList.add('hidden');
      submittedBadgeBox.classList.add('hidden');
    }

    // Allow adding new images as a DIFFERENT submission:
    // If the user has already submitted at least one build from this phone, show the secondary button
    const hasAnySubmittedBuild = deviceSubmissions.some(s => s.submitted);
    if (hasAnySubmittedBuild && hasPhotos && isBuilding) {
      btnSubmitAsNew.classList.remove('hidden');
    } else {
      btnSubmitAsNew.classList.add('hidden');
    }
  }

  async function joinLobby() {
    const entered = nicknameInput.value.trim();
    if (!entered) {
      alert('Wpisz swój pseudonim!');
      return;
    }

    lastNickname = entered;
    localStorage.setItem(STORAGE_KEY_LAST_NICKNAME, lastNickname);

    if (deviceSubmissions.length === 0) {
      const initialToken = crypto.randomUUID ? crypto.randomUUID() : `token-${Date.now()}-${Math.random()}`;
      deviceSubmissions.push({
        token: initialToken,
        nickname: entered,
        submitted: false,
        photoCount: 0,
        photoUrls: []
      });
      activeToken = initialToken;
    } else {
      const current = getActiveSubmission() || deviceSubmissions[0];
      current.nickname = entered;
      activeToken = current.token;
    }

    saveDeviceSubmissions();
    updatePlayerBadge();

    try {
      await fetch('/api/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientToken: activeToken, nickname: entered })
      });

      stepJoin.classList.remove('active');
      stepBuild.classList.add('active');
      buildNicknameInput.value = entered;
      switchToSubmission(activeToken);
    } catch {
      alert('Nie udało się połączyć. Upewnij się, że jesteś w tej samej sieci Wi-Fi co ekran główny.');
    }
  }

  async function submitBuild(asNewSubmission = false) {
    if (stagedItems.length === 0) {
      alert('Dodaj przynajmniej 1 zdjęcie budowli przed wysłaniem!');
      return;
    }

    btnSubmitBuild.disabled = true;
    btnSubmitAsNew.disabled = true;
    compressionIndicator.classList.remove('hidden');

    let tokenToUse = activeToken;
    let nickToUse = buildNicknameInput.value.trim() || lastNickname || 'Budowniczy';

    if (asNewSubmission) {
      tokenToUse = crypto.randomUUID ? crypto.randomUUID() : `token-${Date.now()}-${Math.random()}`;
      // Append suffix if same nickname to distinguish easily
      const countMatching = deviceSubmissions.filter(s => s.nickname.startsWith(nickToUse)).length;
      if (countMatching > 0 && !nickToUse.includes('(')) {
        nickToUse = `${nickToUse} (${countMatching + 1})`;
      }
    }

    const formData = new FormData();
    formData.append('clientToken', tokenToUse);
    formData.append('nickname', nickToUse);

    try {
      // Gather Blobs for upload (either existing Blobs or fetched from server URLs)
      for (let i = 0; i < stagedItems.length; i++) {
        const item = stagedItems[i];
        let blob = item.blob;
        if (!blob && item.url) {
          const fetched = await fetch(item.url);
          blob = await fetched.blob();
        }
        if (blob) {
          formData.append(`photo_${i + 1}`, blob, `photo_${i + 1}.jpg`);
        }
      }

      const res = await fetch('/api/submissions', {
        method: 'POST',
        body: formData
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Błąd przesyłania');
      }

      const resData = await res.json();

      let targetSub = deviceSubmissions.find(s => s.token === tokenToUse);
      if (!targetSub) {
        targetSub = {
          token: tokenToUse,
          nickname: resData.nickname || nickToUse,
          submitted: true,
          photoCount: resData.photoCount || stagedItems.length,
          photoUrls: []
        };
        deviceSubmissions.push(targetSub);
      } else {
        targetSub.nickname = resData.nickname || nickToUse;
        targetSub.submitted = true;
        targetSub.photoCount = resData.photoCount || stagedItems.length;
      }

      activeToken = tokenToUse;
      lastNickname = targetSub.nickname;
      saveDeviceSubmissions();

      await switchToSubmission(tokenToUse);
      alert(`🎉 Budowla „${targetSub.nickname}” została pomyślnie zgłoszona!`);
    } catch (err) {
      alert(err.message || 'Wystąpił błąd przy przesyłaniu zdjęć');
    } finally {
      compressionIndicator.classList.add('hidden');
      updateButtonStates();
    }
  }

  async function deleteCurrentSubmission() {
    const current = getActiveSubmission();
    if (!current) return;

    const confirmMsg = `Czy na pewno chcesz wycofać zgłoszenie „${current.nickname}” z konkursu?`;
    if (!confirm(confirmMsg)) return;

    try {
      await fetch('/api/submissions', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientToken: current.token })
      });

      deviceSubmissions = deviceSubmissions.filter(s => s.token !== current.token);
      if (deviceSubmissions.length === 0) {
        startNewSubmission();
      } else {
        switchToSubmission(deviceSubmissions[0].token);
      }
      saveDeviceSubmissions();
    } catch (err) {
      alert('Nie udało się usunąć zgłoszenia: ' + err.message);
    }
  }

  // SSE Real-Time Sync
  function setupSSE() {
    const ev = new EventSource('/api/events');
    ev.onmessage = e => {
      try {
        const event = JSON.parse(e.data);
        if (event.type === 'ROUND_STATE_CHANGED') {
          activeRoundState = event.payload.state;
          currentChallengePrompt.textContent = event.payload.prompt || 'Czekamy na wyzwanie...';

          if (activeRoundState === 'BUILDING') {
            lockedAlertBox.classList.add('hidden');
            updateButtonStates();
          } else if (activeRoundState === 'EVALUATING' || activeRoundState === 'SHOWCASE') {
            lockedAlertBox.classList.remove('hidden');
            btnSubmitBuild.disabled = true;
            btnSubmitAsNew.classList.add('hidden');
            btnDeleteSubmission.classList.add('hidden');
          } else if (activeRoundState === 'LOBBY') {
            // New round reset
            submittedBadgeBox.classList.add('hidden');
            lockedAlertBox.classList.add('hidden');
            deviceSubmissions = [];
            stagedItems = [];
            saveDeviceSubmissions();
            renderGallery();
            renderSubmissionsBar();
            updateButtonStates();
          }
        }
      } catch (err) {
        console.error('Błąd SSE', err);
      }
    };
  }

  async function checkInitialStatus() {
    try {
      const res = await fetch('/api/round');
      const data = await res.json();
      activeRoundState = data.state;
      currentChallengePrompt.textContent = data.prompt || 'Czekamy na rozpoczęcie przez prowadzącego...';

      if (lastNickname || deviceSubmissions.length > 0) {
        updatePlayerBadge();
        stepJoin.classList.remove('active');
        stepBuild.classList.add('active');

        if (deviceSubmissions.length === 0) {
          startNewSubmission();
        } else {
          const currentToken = activeToken && deviceSubmissions.some(s => s.token === activeToken)
            ? activeToken
            : deviceSubmissions[0].token;
          await switchToSubmission(currentToken);
        }
      }
    } catch {
      // offline / starting up
    }
  }

  // Event Listeners
  btnJoinGame.addEventListener('click', joinLobby);
  nicknameInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') joinLobby();
  });

  buildNicknameInput.addEventListener('input', () => {
    const current = getActiveSubmission();
    if (current) {
      current.nickname = buildNicknameInput.value.trim() || 'Budowniczy';
      saveDeviceSubmissions();
      updatePlayerBadge();
      renderSubmissionsBar();
    }
  });

  triggerAddPhoto.addEventListener('click', () => {
    fileInputMulti.click();
  });

  fileInputMulti.addEventListener('change', e => {
    if (e.target.files && e.target.files.length > 0) {
      handleFilesSelected(e.target.files);
    }
  });

  btnAddDifferentBuild.addEventListener('click', () => {
    startNewSubmission();
  });

  btnPromptNewBuild.addEventListener('click', () => {
    startNewSubmission();
  });

  btnSubmitBuild.addEventListener('click', () => {
    submitBuild(false);
  });

  btnSubmitAsNew.addEventListener('click', () => {
    submitBuild(true);
  });

  btnDeleteSubmission.addEventListener('click', () => {
    deleteCurrentSubmission();
  });

  checkInitialStatus();
  setupSSE();
})();
