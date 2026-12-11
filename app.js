/* AURA Web Player — Mobile-Matched UI & Audio Engine */
(() => {
  'use strict';

  const API_BASES = [
    'https://saavn.dev/api',
    'https://jiosaavn-api-privatecvc2.vercel.app/api'
  ];

  const STORAGE_KEYS = {
    LIKED: 'aura_web_liked_v2',
    HISTORY: 'aura_web_history_v2',
    CACHED: 'aura_web_cached_v2',
    EQ: 'aura_web_eq_v2'
  };

  const EQ_BANDS = [
    { freq: 60, label: '60Hz', type: 'lowshelf' },
    { freq: 230, label: '230Hz', type: 'peaking' },
    { freq: 910, label: '910Hz', type: 'peaking' },
    { freq: 3600, label: '3.6k', type: 'peaking' },
    { freq: 14000, label: '14k', type: 'highshelf' }
  ];

  const EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0],
    bass: [6.5, 4.5, 0.5, 0, 1],
    atmos: [4, 2, -1, 3.5, 5.5],
    vocal: [-2, 0.5, 4.5, 4, 1.5],
    electronic: [5.5, 3, -1, 3, 5],
    acoustic: [2.5, 1.5, 2, 3, 2]
  };

  const CATEGORIES = [
    { id: 'trending', label: 'Trending Now', query: 'Arijit Singh Trending', color: 'linear-gradient(135deg, #6366f1, #8b5cf6)' },
    { id: 'hindi', label: 'Bollywood Hits', query: 'Hindi Hit Songs', color: 'linear-gradient(135deg, #ec4899, #f43f5e)' },
    { id: 'punjabi', label: 'Punjabi Vibes', query: 'Diljit Dosanjh Karan Aujla', color: 'linear-gradient(135deg, #f59e0b, #ea580c)' },
    { id: 'english', label: 'Global Pop', query: 'The Weeknd Dua Lipa', color: 'linear-gradient(135deg, #06b6d4, #3b82f6)' },
    { id: 'lofi', label: 'Chill & Lo-Fi', query: 'Lo-fi Chill Hindi', color: 'linear-gradient(135deg, #10b981, #059669)' },
    { id: 'workout', label: 'Workout Energy', query: 'Workout Gym Phonk', color: 'linear-gradient(135deg, #ef4444, #b91c1c)' }
  ];

  const FALLBACK_TRACKS = [
    {
      id: 'fb-1',
      title: 'Kesariya',
      artist: 'Arijit Singh, Pritam',
      album: 'Brahmastra',
      duration: 268,
      artwork: 'https://c.saavncdn.com/191/Kesariya-From-Brahmastra-Hindi-2022-20220717092820-500x500.jpg',
      url: ''
    },
    {
      id: 'fb-2',
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      album: 'After Hours',
      duration: 200,
      artwork: 'https://c.saavncdn.com/820/After-Hours-English-2020-20200320091619-500x500.jpg',
      url: ''
    },
    {
      id: 'fb-3',
      title: 'Apna Bana Le',
      artist: 'Arijit Singh, Sachin-Jigar',
      album: 'Bhediya',
      duration: 261,
      artwork: 'https://c.saavncdn.com/815/Bhediya-Hindi-2023-20230927155213-500x500.jpg',
      url: ''
    },
    {
      id: 'fb-4',
      title: 'Lover',
      artist: 'Diljit Dosanjh',
      album: 'MoonChild Era',
      duration: 191,
      artwork: 'https://c.saavncdn.com/867/MoonChild-Era-Punjabi-2021-20210821121011-500x500.jpg',
      url: ''
    }
  ];

  const VIEW_ORDER = ['home', 'search', 'library', 'eq'];

  const state = {
    currentView: 'home',
    homeFilter: 'all',
    activePlaylistKey: 'liked',
    tracks: [],
    spotlight: [],
    artists: [],
    queue: [],
    queueIndex: -1,
    currentTrack: null,
    isPlaying: false,
    shuffle: false,
    repeat: false,
    liked: loadStorage(STORAGE_KEYS.LIKED, []),
    history: loadStorage(STORAGE_KEYS.HISTORY, []),
    cached: loadStorage(STORAGE_KEYS.CACHED, []),
    eqGains: loadStorage(STORAGE_KEYS.EQ, [0, 0, 0, 0, 0]),
    eqPreset: 'flat',
    audioCtx: null,
    audioSource: null,
    eqNodes: [],
    wavePhase: 0,
    waveRaf: null,
    accentColor: '#a855f7'
  };

  // Safe DOM helpers
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const on = (el, evt, fn, opts) => { if (el) el.addEventListener(evt, fn, opts); };

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore quota errors
    }
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function decodeHtml(str) {
    if (!str) return '';
    const txt = document.createElement('textarea');
    txt.innerHTML = str;
    return txt.value;
  }

  function pickImage(images) {
    if (!Array.isArray(images) || images.length === 0) return 'aura_logo.png';
    const high = images.find((i) => i.quality === '500x500') || images[images.length - 1];
    return (high && (high.url || high.link)) || 'aura_logo.png';
  }

  function pickStreamUrl(downloadUrl) {
    if (!Array.isArray(downloadUrl) || downloadUrl.length === 0) return '';
    const pref = ['320kbps', '160kbps', '96kbps', '48kbps', '12kbps'];
    for (const q of pref) {
      const found = downloadUrl.find((d) => d.quality === q && (d.url || d.link));
      if (found) return found.url || found.link;
    }
    const last = downloadUrl[downloadUrl.length - 1];
    return (last && (last.url || last.link)) || '';
  }

  function normalizeSong(raw) {
    if (!raw) return null;
    const primaryArtists = raw.artists?.primary
      ? raw.artists.primary.map((a) => a.name).join(', ')
      : raw.primaryArtists || raw.artist || 'Unknown Artist';
    return {
      id: String(raw.id || Math.random().toString(36).slice(2)),
      title: decodeHtml(raw.name || raw.title || 'Unknown Track'),
      artist: decodeHtml(primaryArtists),
      album: decodeHtml(raw.album?.name || raw.album || 'Single'),
      duration: Number(raw.duration) || 0,
      artwork: pickImage(raw.image) || raw.artwork || 'aura_logo.png',
      url: pickStreamUrl(raw.downloadUrl) || raw.url || ''
    };
  }

  async function apiFetch(path) {
    for (const base of API_BASES) {
      try {
        const res = await fetch(`${base}${path}`);
        if (!res.ok) continue;
        const json = await res.json();
        if (json) return json;
      } catch {
        // try next mirror
      }
    }
    return null;
  }

  async function searchSongs(query, limit = 16) {
    const data = await apiFetch(`/search/songs?query=${encodeURIComponent(query)}&limit=${limit}`);
    const results = data?.data?.results || data?.results || [];
    if (Array.isArray(results) && results.length > 0) {
      return results.map(normalizeSong).filter((t) => t && t.url);
    }
    return [];
  }

  // Navigation with directional slide + blur feel
  function switchView(targetView) {
    if (!VIEW_ORDER.includes(targetView)) return;
    const prevIdx = VIEW_ORDER.indexOf(state.currentView);
    const nextIdx = VIEW_ORDER.indexOf(targetView);
    const dirClass = nextIdx >= prevIdx ? 'slide-from-right' : 'slide-from-left';

    state.currentView = targetView;

    $$('.tab-view').forEach((panel) => {
      panel.classList.remove('active', 'slide-from-right', 'slide-from-left');
    });
    const activePanel = $(`#view-${targetView}`);
    if (activePanel) {
      activePanel.classList.add('active', dirClass);
    }

    $$('.bnav-item[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === targetView);
    });

    if (targetView === 'library') {
      renderLibraryView();
    }
  }

  // Dynamic Color Extraction
  function extractDynamicColors(imgUrl) {
    if (!imgUrl || imgUrl === 'aura_logo.png') return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r = 0, g = 0, b = 0, count = 0;
        let r2 = 0, g2 = 0, b2 = 0, c2 = 0;
        for (let i = 0; i < data.length; i += 4) {
          const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
          if (lum > 35 && lum < 235) {
            if (i < data.length / 2) {
              r += data[i]; g += data[i + 1]; b += data[i + 2]; count++;
            } else {
              r2 += data[i]; g2 += data[i + 1]; b2 += data[i + 2]; c2++;
            }
          }
        }
        if (count > 0) {
          const c1 = `rgb(${Math.round(r / count)}, ${Math.round(g / count)}, ${Math.round(b / count)})`;
          const cSec = c2 > 0
            ? `rgb(${Math.round(r2 / c2)}, ${Math.round(g2 / c2)}, ${Math.round(b2 / c2)})`
            : c1;
          applyDynamicPalette(c1, cSec);
        }
      } catch {
        // CORS taint fallback: derive deterministic vibrant tint from title
        applyHashPalette(state.currentTrack?.title || 'AURA');
      }
    };
    img.onerror = () => applyHashPalette(state.currentTrack?.title || 'AURA');
    img.src = imgUrl;
  }

  function applyHashPalette(seed) {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = seed.charCodeAt(i) + ((hash << 5) - hash);
    }
    const h1 = Math.abs(hash) % 360;
    const h2 = (h1 + 52) % 360;
    applyDynamicPalette(`hsl(${h1}, 78%, 58%)`, `hsl(${h2}, 72%, 48%)`);
  }

  function applyDynamicPalette(primary, secondary) {
    state.accentColor = primary;
    const root = document.documentElement;
    root.style.setProperty('--accent', primary);
    root.style.setProperty('--orb-1', primary);
    root.style.setProperty('--orb-2', secondary);
    root.style.setProperty('--orb-3', primary);
  }

  // Web Audio 5-Band EQ
  function initAudioGraph() {
    const audio = $('#audioElement');
    if (!audio || state.audioCtx) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);
      let prevNode = source;
      const nodes = EQ_BANDS.map((band, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type = band.type;
        filter.frequency.value = band.freq;
        filter.Q.value = 1.0;
        filter.gain.value = state.eqGains[idx] || 0;
        prevNode.connect(filter);
        prevNode = filter;
        return filter;
      });
      prevNode.connect(ctx.destination);
      state.audioCtx = ctx;
      state.audioSource = source;
      state.eqNodes = nodes;
      const note = $('#eqCorsNote');
      if (note) note.textContent = '5-Band Web Audio EQ Active';
    } catch {
      const note = $('#eqCorsNote');
      if (note) note.textContent = 'Direct Audio Mode (EQ bypass on restricted stream)';
    }
  }

  function applyEqGains() {
    state.eqNodes.forEach((node, idx) => {
      if (node) node.gain.value = state.eqGains[idx] || 0;
    });
    saveStorage(STORAGE_KEYS.EQ, state.eqGains);
    renderEqSliders();
  }

  // Playback Controls
  function playTrack(track, queueList = null) {
    if (!track) return;
    const audio = $('#audioElement');
    if (!audio) return;

    if (Array.isArray(queueList) && queueList.length > 0) {
      state.queue = queueList;
      state.queueIndex = queueList.findIndex((t) => t.id === track.id);
      if (state.queueIndex < 0) state.queueIndex = 0;
    } else if (!state.queue.some((t) => t.id === track.id)) {
      state.queue.unshift(track);
      state.queueIndex = 0;
    } else {
      state.queueIndex = state.queue.findIndex((t) => t.id === track.id);
    }

    state.currentTrack = track;
    recordHistory(track);
    updatePlayerUI();
    extractDynamicColors(track.artwork);

    if (!track.url) {
      // Try resolving live URL if fallback track
      searchSongs(`${track.title} ${track.artist}`, 3).then((res) => {
        if (res.length > 0 && res[0].url) {
          track.url = res[0].url;
          track.artwork = res[0].artwork || track.artwork;
          startAudioPlayback(audio, track);
        }
      });
      return;
    }

    startAudioPlayback(audio, track);
  }

  function startAudioPlayback(audio, track) {
    initAudioGraph();
    if (state.audioCtx && state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    audio.crossOrigin = 'anonymous';
    audio.src = track.url;
    audio.play().then(() => {
      state.isPlaying = true;
      updatePlayButtons();
      updateMediaSession();
      startWaveLoop();
    }).catch(() => {
      // Fallback without crossOrigin if CDN rejects CORS headers
      audio.removeAttribute('crossorigin');
      audio.src = track.url;
      audio.play().then(() => {
        state.isPlaying = true;
        updatePlayButtons();
        updateMediaSession();
        startWaveLoop();
      }).catch(() => {});
    });
  }

  function togglePlay() {
    const audio = $('#audioElement');
    if (!audio) return;
    if (!state.currentTrack) {
      if (state.tracks.length > 0) playTrack(state.tracks[0], state.tracks);
      return;
    }
    if (audio.paused) {
      if (state.audioCtx && state.audioCtx.state === 'suspended') {
        state.audioCtx.resume().catch(() => {});
      }
      audio.play().then(() => {
        state.isPlaying = true;
        updatePlayButtons();
        startWaveLoop();
      }).catch(() => {});
    } else {
      audio.pause();
      state.isPlaying = false;
      updatePlayButtons();
    }
  }

  function playNext() {
    if (state.queue.length === 0) return;
    if (state.shuffle && state.queue.length > 1) {
      let next = Math.floor(Math.random() * state.queue.length);
      if (next === state.queueIndex) next = (next + 1) % state.queue.length;
      state.queueIndex = next;
    } else {
      state.queueIndex = (state.queueIndex + 1) % state.queue.length;
    }
    playTrack(state.queue[state.queueIndex]);
  }

  function playPrev() {
    const audio = $('#audioElement');
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    if (state.queue.length === 0) return;
    state.queueIndex = (state.queueIndex - 1 + state.queue.length) % state.queue.length;
    playTrack(state.queue[state.queueIndex]);
  }

  function isLiked(track) {
    return !!track && state.liked.some((t) => t.id === track.id);
  }

  function toggleLike(track = state.currentTrack) {
    if (!track) return;
    const idx = state.liked.findIndex((t) => t.id === track.id);
    if (idx >= 0) {
      state.liked.splice(idx, 1);
    } else {
      state.liked.unshift(track);
    }
    saveStorage(STORAGE_KEYS.LIKED, state.liked);
    updateLikeButtons();
    if (state.currentView === 'library') renderLibraryView();
  }

  function recordHistory(track) {
    if (!track) return;
    const existing = state.history.find((h) => h.id === track.id);
    if (existing) {
      existing.playCount = (existing.playCount || 1) + 1;
      existing.lastPlayed = Date.now();
    } else {
      state.history.unshift({ ...track, playCount: 1, lastPlayed: Date.now() });
    }
    if (state.history.length > 50) state.history.length = 50;
    saveStorage(STORAGE_KEYS.HISTORY, state.history);

    if (!state.cached.some((c) => c.id === track.id)) {
      state.cached.unshift(track);
      if (state.cached.length > 30) state.cached.length = 30;
      saveStorage(STORAGE_KEYS.CACHED, state.cached);
    }
  }

  function updatePlayerUI() {
    const t = state.currentTrack;
    if (!t) return;

    const bpArt = $('#bpArt');
    const bpTitle = $('#bpTitle');
    const bpArtist = $('#bpArtist');
    const npArt = $('#npArtwork');
    const npTitle = $('#npTitle');
    const npArtist = $('#npArtist');
    const npTotal = $('#npTimeTotal');

    if (bpArt) bpArt.src = t.artwork;
    if (bpTitle) bpTitle.textContent = t.title;
    if (bpArtist) bpArtist.textContent = t.artist;
    if (npArt) npArt.src = t.artwork;
    if (npTitle) npTitle.textContent = t.title;
    if (npArtist) npArtist.textContent = t.artist;
    if (npTotal) npTotal.textContent = formatTime(t.duration);

    updateLikeButtons();
    renderQueueDrawer();
    highlightPlayingRows();
  }

  function updatePlayButtons() {
    const icon = state.isPlaying ? 'pause' : 'play_arrow';
    const bpBtn = $('#bpPlayBtn');
    const npBtn = $('#npPlayBtn');
    if (bpBtn) {
      const span = bpBtn.querySelector('.material-symbols-rounded');
      if (span) span.textContent = icon;
      else bpBtn.textContent = state.isPlaying ? '⏸' : '▶';
    }
    if (npBtn) {
      const span = npBtn.querySelector('.material-symbols-rounded');
      if (span) span.textContent = icon;
      else npBtn.textContent = state.isPlaying ? '⏸' : '▶';
    }
    const art = $('#bpArt');
    if (art) art.classList.toggle('spinning', state.isPlaying);
  }

  function updateLikeButtons() {
    const liked = isLiked(state.currentTrack);
    [$('#bpLikeBtn'), $('#npLikeBtn')].forEach((btn) => {
      if (!btn) return;
      btn.classList.toggle('liked', liked);
      const span = btn.querySelector('.material-symbols-rounded');
      if (span) span.textContent = liked ? 'favorite' : 'favorite_border';
    });
  }

  function highlightPlayingRows() {
    const curId = state.currentTrack?.id;
    $$('.track-row').forEach((row) => {
      row.classList.toggle('playing', row.dataset.id === curId);
    });
  }

  function updateMediaSession() {
    if (!('mediaSession' in navigator) || !state.currentTrack) return;
    const t = state.currentTrack;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title,
      artist: t.artist,
      album: t.album,
      artwork: [{ src: t.artwork, sizes: '500x500', type: 'image/jpeg' }]
    });
    navigator.mediaSession.setActionHandler('play', togglePlay);
    navigator.mediaSession.setActionHandler('pause', togglePlay);
    navigator.mediaSession.setActionHandler('nexttrack', playNext);
    navigator.mediaSession.setActionHandler('previoustrack', playPrev);
  }

  // Wavy Seek Bar Canvas
  function drawWaveSeek() {
    const canvas = $('#waveSeekCanvas');
    const audio = $('#audioElement');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr))) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const dur = audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (state.currentTrack?.duration || 1);
    const cur = audio ? audio.currentTime : 0;
    const progress = Math.min(1, Math.max(0, cur / dur));
    const splitX = w * progress;
    const midY = h / 2;
    const amp = state.isPlaying ? 4.5 * dpr : 1.5 * dpr;
    const freq = 0.045 / dpr;

    // Inactive straight track
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3 * dpr;
    ctx.lineCap = 'round';
    ctx.moveTo(splitX, midY);
    ctx.lineTo(w - 4 * dpr, midY);
    ctx.stroke();

    // Active wavy track
    ctx.beginPath();
    ctx.strokeStyle = state.accentColor || '#a855f7';
    ctx.lineWidth = 3.5 * dpr;
    ctx.lineCap = 'round';
    const startX = 4 * dpr;
    for (let x = startX; x <= splitX; x += 2 * dpr) {
      const y = midY + Math.sin(x * freq + state.wavePhase) * amp;
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Thumb dot
    const thumbY = midY + Math.sin(splitX * freq + state.wavePhase) * amp;
    ctx.beginPath();
    ctx.fillStyle = '#ffffff';
    ctx.arc(Math.max(startX, Math.min(w - 4 * dpr, splitX)), thumbY, 5.5 * dpr, 0, Math.PI * 2);
    ctx.fill();
  }

  function startWaveLoop() {
    if (state.waveRaf) cancelAnimationFrame(state.waveRaf);
    const tick = () => {
      if (state.isPlaying) state.wavePhase += 0.08;
      drawWaveSeek();
      if (state.isPlaying || $('#nowPlayingOverlay')?.classList.contains('open')) {
        state.waveRaf = requestAnimationFrame(tick);
      } else {
        state.waveRaf = null;
      }
    };
    state.waveRaf = requestAnimationFrame(tick);
  }

  function bindWaveSeekInput() {
    const canvas = $('#waveSeekCanvas');
    const audio = $('#audioElement');
    if (!canvas || !audio) return;

    let dragging = false;
    const seekAtClientX = (clientX) => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (state.currentTrack?.duration || 0);
      if (dur > 0) {
        audio.currentTime = ratio * dur;
        drawWaveSeek();
      }
    };

    on(canvas, 'pointerdown', (e) => {
      dragging = true;
      canvas.setPointerCapture?.(e.pointerId);
      seekAtClientX(e.clientX);
    });
    on(canvas, 'pointermove', (e) => {
      if (dragging) seekAtClientX(e.clientX);
    });
    on(canvas, 'pointerup', () => { dragging = false; });
    on(canvas, 'pointercancel', () => { dragging = false; });
  }

  // Rendering Functions
  function createTrackRow(track, listContext) {
    const row = document.createElement('div');
    row.className = 'track-row';
    row.dataset.id = track.id;
    if (state.currentTrack?.id === track.id) row.classList.add('playing');

    row.innerHTML = `
      <img class="track-thumb" src="${track.artwork}" alt="" loading="lazy" />
      <div class="track-meta">
        <div class="track-name">${escapeHtml(track.title)}</div>
        <div class="track-sub">${escapeHtml(track.artist)}</div>
      </div>
      <span class="track-dur">${formatTime(track.duration)}</span>
      <button class="icon-btn-sm row-like" aria-label="Like track">
        <span class="material-symbols-rounded">${isLiked(track) ? 'favorite' : 'favorite_border'}</span>
      </button>
    `;

    on(row, 'click', (e) => {
      if (e.target.closest('.row-like')) {
        e.stopPropagation();
        toggleLike(track);
        const icon = row.querySelector('.row-like .material-symbols-rounded');
        if (icon) icon.textContent = isLiked(track) ? 'favorite' : 'favorite_border';
        return;
      }
      playTrack(track, listContext);
    });
    return row;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderHomeView() {
    const spotlightEl = $('#spotlightCarousel');
    const suggestedEl = $('#suggestedSongsCarousel');
    const quickEl = $('#quickPicksList');
    const artistsEl = $('#suggestedArtistsCarousel');

    const source = state.tracks.length ? state.tracks : FALLBACK_TRACKS;
    const filtered = state.homeFilter === 'all'
      ? source
      : source.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(state.homeFilter));
    const list = filtered.length ? filtered : source;

    if (spotlightEl) {
      spotlightEl.innerHTML = '';
      list.slice(0, 5).forEach((track) => {
        const card = document.createElement('div');
        card.className = 'spotlight-card';
        card.innerHTML = `
          <img src="${track.artwork}" alt="" loading="lazy" />
          <div class="spotlight-overlay">
            <span class="spotlight-badge">FEATURED</span>
            <div class="spotlight-title">${escapeHtml(track.title)}</div>
            <div class="spotlight-sub">${escapeHtml(track.artist)}</div>
          </div>
        `;
        on(card, 'click', () => playTrack(track, list));
        spotlightEl.appendChild(card);
      });
    }

    if (suggestedEl) {
      suggestedEl.innerHTML = '';
      list.slice(0, 10).forEach((track) => {
        const tile = document.createElement('div');
        tile.className = 'card-tile';
        tile.innerHTML = `
          <img src="${track.artwork}" alt="" loading="lazy" />
          <div class="tile-title">${escapeHtml(track.title)}</div>
          <div class="tile-sub">${escapeHtml(track.artist)}</div>
        `;
        on(tile, 'click', () => playTrack(track, list));
        suggestedEl.appendChild(tile);
      });
    }

    if (quickEl) {
      quickEl.innerHTML = '';
      list.slice(0, 8).forEach((track) => {
        quickEl.appendChild(createTrackRow(track, list));
      });
    }

    if (artistsEl) {
      artistsEl.innerHTML = '';
      const seen = new Set();
      list.forEach((track) => {
        const name = track.artist.split(',')[0].trim();
        if (!name || seen.has(name)) return;
        seen.add(name);
        const tile = document.createElement('div');
        tile.className = 'card-tile artist-tile';
        tile.innerHTML = `
          <img src="${track.artwork}" alt="" loading="lazy" />
          <div class="tile-title">${escapeHtml(name)}</div>
          <div class="tile-sub">Artist</div>
        `;
        on(tile, 'click', () => {
          switchView('search');
          const inp = $('#searchInput');
          if (inp) inp.value = name;
          performSearch(name);
        });
        artistsEl.appendChild(tile);
      });
    }
  }

  function renderCategories() {
    const grid = $('#browseCategoriesGrid');
    if (!grid) return;
    grid.innerHTML = '';
    CATEGORIES.forEach((cat) => {
      const card = document.createElement('div');
      card.className = 'cat-card';
      card.style.background = cat.color;
      card.innerHTML = `<span>${escapeHtml(cat.label)}</span>`;
      on(card, 'click', () => {
        const inp = $('#searchInput');
        if (inp) inp.value = cat.query;
        performSearch(cat.query);
      });
      grid.appendChild(card);
    });
  }

  async function performSearch(query) {
    const status = $('#searchStatus');
    const resultsEl = $('#searchResultsList');
    if (!query || !query.trim()) return;
    if (status) status.textContent = `Searching "${query.trim()}"...`;
    const songs = await searchSongs(query.trim(), 20);
    if (status) {
      status.textContent = songs.length ? `${songs.length} results for "${query.trim()}"` : `No tracks found for "${query.trim()}"`;
    }
    if (resultsEl) {
      resultsEl.innerHTML = '';
      songs.forEach((t) => resultsEl.appendChild(createTrackRow(t, songs)));
    }
  }

  function getPlaylistData(key) {
    if (key === 'liked') {
      return {
        title: 'Liked Songs',
        meta: `${state.liked.length} tracks • Saved locally`,
        tracks: state.liked
      };
    }
    if (key === 'top50') {
      const sorted = [...state.history].sort((a, b) => (b.playCount || 1) - (a.playCount || 1));
      return {
        title: 'My Top 50',
        meta: `${sorted.length} most played tracks`,
        tracks: sorted
      };
    }
    return {
      title: 'Cached',
      meta: `${state.cached.length} recently streamed tracks`,
      tracks: state.cached
    };
  }

  function renderLibraryView() {
    const likedSub = $('#libLikedSub');
    const top50Sub = $('#libTop50Sub');
    const cachedSub = $('#libCachedSub');
    const countLabel = $('#libCountLabel');

    if (likedSub) likedSub.textContent = `${state.liked.length} songs`;
    if (top50Sub) top50Sub.textContent = `${state.history.length} played`;
    if (cachedSub) cachedSub.textContent = `${state.cached.length} cached`;
    if (countLabel) countLabel.textContent = `${state.liked.length + state.cached.length} items`;

    $$('#libraryFilterPills .pill-chip[data-playlist]').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.playlist === state.activePlaylistKey);
    });
    $$('.utility-row[data-playlist]').forEach((row) => {
      row.classList.toggle('active', row.dataset.playlist === state.activePlaylistKey);
    });

    const data = getPlaylistData(state.activePlaylistKey);
    const titleEl = $('#playlistWindowTitle');
    const metaEl = $('#playlistWindowMeta');
    const tracksEl = $('#playlistWindowTracks');

    if (titleEl) titleEl.textContent = data.title;
    if (metaEl) metaEl.textContent = data.meta;
    if (tracksEl) {
      tracksEl.innerHTML = '';
      if (data.tracks.length === 0) {
        tracksEl.innerHTML = `<div class="empty-state">No tracks here yet. Play or like songs to populate ${escapeHtml(data.title)}.</div>`;
      } else {
        data.tracks.forEach((t) => tracksEl.appendChild(createTrackRow(t, data.tracks)));
      }
    }
  }

  function renderQueueDrawer() {
    const listEl = $('#npQueueList');
    if (!listEl) return;
    listEl.innerHTML = '';
    if (state.queue.length === 0) {
      listEl.innerHTML = '<div class="empty-state">Queue is empty</div>';
      return;
    }
    state.queue.forEach((t) => listEl.appendChild(createTrackRow(t, state.queue)));
  }

  function renderEqSliders() {
    const container = $('#eqBandsRow');
    if (!container) return;
    container.innerHTML = '';
    EQ_BANDS.forEach((band, idx) => {
      const val = state.eqGains[idx] || 0;
      const col = document.createElement('div');
      col.className = 'eq-band';
      col.innerHTML = `
        <span class="eq-db">${val > 0 ? '+' : ''}${val.toFixed(1)}dB</span>
        <input class="eq-slider" type="range" min="-12" max="12" step="0.5" value="${val}" data-idx="${idx}" orient="vertical" />
        <span class="eq-freq">${band.label}</span>
      `;
      const slider = col.querySelector('input');
      on(slider, 'input', (e) => {
        const g = parseFloat(e.target.value);
        state.eqGains[idx] = g;
        if (state.eqNodes[idx]) state.eqNodes[idx].gain.value = g;
        const dbLabel = col.querySelector('.eq-db');
        if (dbLabel) dbLabel.textContent = `${g > 0 ? '+' : ''}${g.toFixed(1)}dB`;
        saveStorage(STORAGE_KEYS.EQ, state.eqGains);
      });
      container.appendChild(col);
    });

    $$('#eqPresetsRow .pill-chip[data-preset]').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.preset === state.eqPreset);
    });
  }

  // Event Wiring
  function bindEvents() {
    // Bottom nav tabs
    $$('.bnav-item[data-view]').forEach((btn) => {
      on(btn, 'click', () => switchView(btn.dataset.view));
    });

    // Quick view jumps
    on($('#openEqFromHome'), 'click', () => switchView('eq'));
    on($('#libSearchJumpBtn'), 'click', () => {
      switchView('search');
      setTimeout(() => $('#searchInput')?.focus(), 180);
    });
    on($('#refreshHomeBtn'), 'click', () => loadHomeFeed());

    // Home filter pills
    $$('#homeFilterPills .pill-chip[data-filter]').forEach((pill) => {
      on(pill, 'click', () => {
        state.homeFilter = pill.dataset.filter || 'all';
        $$('#homeFilterPills .pill-chip[data-filter]').forEach((p) => p.classList.toggle('active', p === pill));
        renderHomeView();
      });
    });

    on($('#playAllQuickBtn'), 'click', () => {
      const list = state.tracks.length ? state.tracks : FALLBACK_TRACKS;
      if (list.length) playTrack(list[0], list);
    });

    // Search form
    on($('#searchForm'), 'submit', (e) => {
      e.preventDefault();
      performSearch($('#searchInput')?.value || '');
    });

    // Library playlist switching
    $$('#libraryFilterPills .pill-chip[data-playlist], .utility-row[data-playlist]').forEach((el) => {
      on(el, 'click', () => {
        state.activePlaylistKey = el.dataset.playlist || 'liked';
        renderLibraryView();
      });
    });

    on($('#playCollectionBtn'), 'click', () => {
      const data = getPlaylistData(state.activePlaylistKey);
      if (data.tracks.length > 0) playTrack(data.tracks[0], data.tracks);
    });

    // Mini player & Now Playing sheet
    on($('#bpOpenNowPlaying'), 'click', (e) => {
      if (e.target.closest('button')) return;
      $('#nowPlayingOverlay')?.classList.add('open');
      startWaveLoop();
    });
    on($('#npCloseBtn'), 'click', () => {
      $('#nowPlayingOverlay')?.classList.remove('open');
      $('#npQueueDrawer')?.classList.remove('open');
    });
    on($('#dockQueueBtn'), 'click', () => {
      $('#npQueueDrawer')?.classList.toggle('open');
    });

    const openEqFromPlayer = () => {
      $('#nowPlayingOverlay')?.classList.remove('open');
      switchView('eq');
    };
    on($('#npOpenEqBtn'), 'click', openEqFromPlayer);
    on($('#dockEqBtn'), 'click', openEqFromPlayer);

    // Transport buttons
    on($('#bpPlayBtn'), 'click', (e) => { e.stopPropagation(); togglePlay(); });
    on($('#bpNextBtn'), 'click', (e) => { e.stopPropagation(); playNext(); });
    on($('#bpLikeBtn'), 'click', (e) => { e.stopPropagation(); toggleLike(); });

    on($('#npPlayBtn'), 'click', togglePlay);
    on($('#npNextBtn'), 'click', playNext);
    on($('#npPrevBtn'), 'click', playPrev);
    on($('#npLikeBtn'), 'click', () => toggleLike());

    on($('#npShuffleBtn'), 'click', () => {
      state.shuffle = !state.shuffle;
      $('#npShuffleBtn')?.classList.toggle('active', state.shuffle);
    });
    on($('#npRepeatBtn'), 'click', () => {
      state.repeat = !state.repeat;
      $('#npRepeatBtn')?.classList.toggle('active', state.repeat);
    });

    // EQ Presets & Reset
    $$('#eqPresetsRow .pill-chip[data-preset]').forEach((chip) => {
      on(chip, 'click', () => {
        const key = chip.dataset.preset;
        if (EQ_PRESETS[key]) {
          state.eqPreset = key;
          state.eqGains = [...EQ_PRESETS[key]];
          applyEqGains();
        }
      });
    });
    on($('#resetEqBtn'), 'click', () => {
      state.eqPreset = 'flat';
      state.eqGains = [...EQ_PRESETS.flat];
      applyEqGains();
    });

    // Audio events
    const audio = $('#audioElement');
    if (audio) {
      on(audio, 'timeupdate', () => {
        const curEl = $('#npTimeCurrent');
        const totEl = $('#npTimeTotal');
        if (curEl) curEl.textContent = formatTime(audio.currentTime);
        if (totEl && Number.isFinite(audio.duration) && audio.duration > 0) {
          totEl.textContent = formatTime(audio.duration);
        }
        if (!state.isPlaying) drawWaveSeek();
      });
      on(audio, 'ended', () => {
        if (state.repeat) {
          audio.currentTime = 0;
          audio.play().catch(() => {});
        } else {
          playNext();
        }
      });
      on(audio, 'pause', () => {
        state.isPlaying = false;
        updatePlayButtons();
      });
      on(audio, 'play', () => {
        state.isPlaying = true;
        updatePlayButtons();
        startWaveLoop();
      });
    }

    bindWaveSeekInput();

    // PC Keyboard Shortcuts
    on(document, 'keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') document.activeElement.blur();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') {
        const audio = $('#audioElement');
        if (audio && Number.isFinite(audio.duration)) {
          audio.currentTime = Math.min(audio.duration, audio.currentTime + 10);
        }
      } else if (e.key === 'ArrowLeft') {
        const audio = $('#audioElement');
        if (audio) audio.currentTime = Math.max(0, audio.currentTime - 10);
      } else if (e.key === 'n' || e.key === 'N') {
        playNext();
      } else if (e.key === 'p' || e.key === 'P') {
        playPrev();
      } else if (e.key === '/') {
        e.preventDefault();
        switchView('search');
        setTimeout(() => $('#searchInput')?.focus(), 120);
      } else if (e.key === 'Escape') {
        $('#nowPlayingOverlay')?.classList.remove('open');
      }
    });
  }

  async function loadHomeFeed() {
    const queries = ['Arijit Singh hits', 'Diljit Dosanjh', 'The Weeknd'];
    const batches = await Promise.all(queries.map((q) => searchSongs(q, 8)));
    const merged = [];
    const seen = new Set();
    batches.flat().forEach((t) => {
      if (t && !seen.has(t.id)) {
        seen.add(t.id);
        merged.push(t);
      }
    });
    state.tracks = merged.length ? merged : FALLBACK_TRACKS;
    if (!state.currentTrack && state.tracks.length > 0) {
      state.currentTrack = state.tracks[0];
      state.queue = [...state.tracks];
      state.queueIndex = 0;
      updatePlayerUI();
      extractDynamicColors(state.currentTrack.artwork);
    }
    renderHomeView();
  }

  function init() {
    bindEvents();
    renderCategories();
    renderEqSliders();
    renderLibraryView();
    renderHomeView();
    loadHomeFeed();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
