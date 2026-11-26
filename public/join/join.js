// Mobile Participant Controller: Canvas Downscaling & Atomic Upload (PL)
(() => {
  const STORAGE_KEY_TOKEN = 'lego_client_token';
  const STORAGE_KEY_NICKNAME = 'lego_nickname';

  let clientToken = localStorage.getItem(STORAGE_KEY_TOKEN);
  if (!clientToken) {
    clientToken = crypto.randomUUID ? crypto.randomUUID() : `token-${Date.now()}-${Math.random()}`;
    localStorage.setItem(STORAGE_KEY_TOKEN, clientToken);
  }

  let nickname = localStorage.getItem(STORAGE_KEY_NICKNAME) || '';
  let activeRoundState = 'LOBBY';

  // Staged photos (Blobs)
  const stagedPhotos = [null, null];

  // DOM
  const playerBadge = document.getElementById('player-badge');
  const stepJoin = document.getElementById('step-join');
  const stepBuild = document.getElementById('step-build');

  const nicknameInput = document.getElementById('nickname-input');
  const btnJoinGame = document.getElementById('btn-join-game');

  const currentChallengePrompt = document.getElementById('current-challenge-prompt');
  const btnSubmitBuild = document.getElementById('btn-submit-build');
  const compressionIndicator = document.getElementById('compression-indicator');
  const submittedBadgeBox = document.getElementById('submitted-badge-box');
  const lockedAlertBox = document.getElementById('locked-alert-box');

  const trigger1 = document.getElementById('trigger-1');
  const trigger2 = document.getElementById('trigger-2');
  const fileInput1 = document.getElementById('file-input-1');
  const fileInput2 = document.getElementById('file-input-2');
  const preview1 = document.getElementById('preview-1');
  const preview2 = document.getElementById('preview-2');
  const btnClear1 = document.getElementById('btn-clear-1');
  const btnClear2 = document.getElementById('btn-clear-2');

  function updatePlayerBadge() {
    if (nickname) {
      playerBadge.textContent = nickname;
      playerBadge.classList.add('badge-active');
    }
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

  async function handleFileSelect(file, slotIndex) {
    if (!file) return;

    compressionIndicator.classList.remove('hidden');
    try {
      const compressedBlob = await downscaleImage(file);
      stagedPhotos[slotIndex] = compressedBlob;

      const previewUrl = URL.createObjectURL(compressedBlob);
      if (slotIndex === 0) {
        preview1.src = previewUrl;
        preview1.classList.remove('hidden');
        trigger1.classList.add('hidden');
        btnClear1.classList.remove('hidden');
      } else {
        preview2.src = previewUrl;
        preview2.classList.remove('hidden');
        trigger2.classList.add('hidden');
        btnClear2.classList.remove('hidden');
      }

      checkSubmitReady();
    } catch (err) {
      alert('Nie udało się przetworzyć zdjęcia. Wybierz inne zdjęcie.');
      console.error(err);
    } finally {
      compressionIndicator.classList.add('hidden');
    }
  }

  function clearSlot(slotIndex) {
    stagedPhotos[slotIndex] = null;
    if (slotIndex === 0) {
      preview1.src = '';
      preview1.classList.add('hidden');
      trigger1.classList.remove('hidden');
      btnClear1.classList.add('hidden');
      fileInput1.value = '';
    } else {
      preview2.src = '';
      preview2.classList.add('hidden');
      trigger2.classList.remove('hidden');
      btnClear2.classList.add('hidden');
      fileInput2.value = '';
    }
    checkSubmitReady();
  }

  function checkSubmitReady() {
    const hasPhotos = stagedPhotos.some(b => b !== null);
    btnSubmitBuild.disabled = !hasPhotos || activeRoundState !== 'BUILDING';
  }

  async function joinLobby() {
    const entered = nicknameInput.value.trim();
    if (!entered) {
      alert('Wpisz swój pseudonim!');
      return;
    }

    try {
      const res = await fetch('/api/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientToken, nickname: entered })
      });
      const data = await res.json();
      nickname = data.nickname || entered;
      localStorage.setItem(STORAGE_KEY_NICKNAME, nickname);
      updatePlayerBadge();

      stepJoin.classList.remove('active');
      stepBuild.classList.add('active');
    } catch (err) {
      alert('Nie udało się dołączyć. Czy Twój telefon jest w tej samej sieci Wi-Fi?');
    }
  }

  async function submitBuild() {
    const photosToUpload = stagedPhotos.filter(b => b !== null);
    if (photosToUpload.length === 0) return;

    btnSubmitBuild.disabled = true;
    compressionIndicator.classList.remove('hidden');

    const formData = new FormData();
    formData.append('clientToken', clientToken);
    formData.append('nickname', nickname);

    photosToUpload.forEach((blob, i) => {
      formData.append(`photo_${i + 1}`, blob, `photo_${i + 1}.jpg`);
    });

    try {
      const res = await fetch('/api/submissions', {
        method: 'POST',
        body: formData
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Błąd przesyłania');
      }

      submittedBadgeBox.classList.remove('hidden');
      btnSubmitBuild.textContent = '🔄 Zaktualizuj / Prześlij ponownie';
      btnSubmitBuild.disabled = false;
    } catch (err) {
      alert(err.message || 'Wystąpił błąd przy przesyłaniu');
      btnSubmitBuild.disabled = false;
    } finally {
      compressionIndicator.classList.add('hidden');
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
            checkSubmitReady();
          } else if (activeRoundState === 'EVALUATING' || activeRoundState === 'SHOWCASE') {
            lockedAlertBox.classList.remove('hidden');
            btnSubmitBuild.disabled = true;
          } else if (activeRoundState === 'LOBBY') {
            submittedBadgeBox.classList.add('hidden');
            lockedAlertBox.classList.add('hidden');
            clearSlot(0);
            clearSlot(1);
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

      if (nickname) {
        updatePlayerBadge();
        stepJoin.classList.remove('active');
        stepBuild.classList.add('active');
        // Auto register presence
        fetch('/api/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientToken, nickname })
        });
      }
      checkSubmitReady();
    } catch {
      // ignore
    }
  }

  // Listeners
  btnJoinGame.addEventListener('click', joinLobby);
  nicknameInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') joinLobby();
  });

  trigger1.addEventListener('click', () => fileInput1.click());
  trigger2.addEventListener('click', () => fileInput2.click());

  fileInput1.addEventListener('change', e => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelect(e.target.files[0], 0);
    }
  });

  fileInput2.addEventListener('change', e => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelect(e.target.files[0], 1);
    }
  });

  btnClear1.addEventListener('click', () => clearSlot(0));
  btnClear2.addEventListener('click', () => clearSlot(1));

  btnSubmitBuild.addEventListener('click', submitBuild);

  checkInitialStatus();
  setupSSE();
})();
