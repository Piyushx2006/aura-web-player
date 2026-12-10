(() => {
  const STORAGE_LIKED = 'aura_web_liked_v1';
  const STORAGE_HISTORY = 'aura_web_history_v1';

  const EQ_FREQS = [60, 230, 910, 3600, 14000];
  const EQ_PRESETS = {
    'Dolby Atmos': [3.5, 1.0, -1.5, 3.5, 5.5],
    'Electronic': [4.5, 1.5, -1.5, 2.5, 4.5],
    'Bass Heavy': [6.5, 3.0, -2.0, -0.5, 1.0],
    'Rock': [4.0, 1.0, -2.0, 3.0, 4.5],
    'Vocal': [-3.0, -1.0, 4.0, 4.5, 2.0],
    'Flat': [0, 0, 0, 0, 0],
  };

  const state = {
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    isShuffled: false,
    repeatMode: 'off', // off | all | one
    liked: loadJson(STORAGE_LIKED, []),
    history: loadJson(STORAGE_HISTORY, []),
    activeLibraryPlaylist: 'liked',
    eqBands: [...EQ_PRESETS['Dolby Atmos']],
    wavePhase: 0,
    accentPrimary: '#a78bfa',
  };

  const audio = document.getElementById('audioElement');
  audio.volume = 0.85;

  // Web Audio 5-Band EQ (enabled safely if stream sends CORS headers)
  let audioCtx = null;
  let filters = [];
  let eqConnected = false;

  function initWebAudioEq() {
    if (eqConnected) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
      const src = audioCtx.createMediaElementSource(audio);
      filters = EQ_FREQS.map((freq, idx) => {
        const bq = audioCtx.createBiquadFilter();
        bq.type = idx === 0 ? 'lowshelf' : (idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking');
        bq.frequency.value = freq;
        bq.Q.value = 1.0;
        bq.gain.value = state.eqBands[idx];
        return bq;
      });
      src.connect(filters[0]);
      for (let i = 0; i < filters.length - 1; i++) {
        filters[i].connect(filters[i + 1]);
      }
      filters[filters.length - 1].connect(audioCtx.destination);
      eqConnected = true;
    } catch {
      document.getElementById('eqCorsNote').textContent =
        'EQ preset saved. Note: Some external streams bypass Web Audio EQ due to browser CORS.';
    }
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  // Navigation switching
  function switchView(viewName) {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `view-${viewName}`);
    });
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  document.getElementById('bpOpenNowPlaying').addEventListener('click', () => {
    switchView('now-playing');
  });

  // Fetch songs from public HTTPS JioSaavn API
  async function searchSongsApi(query) {
    const encoded = encodeURIComponent(query);
    const endpoints = [
      `https://saavn.dev/api/search/songs?query=${encoded}&limit=16`,
      `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encoded}&limit=16`,
    ];
    for (const url of endpoints) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const json = await res.json();
        const rawList = json?.data?.results || json?.results || [];
        const mapped = rawList
          .map((item) => {
            const images = item.image || [];
            const bestImg =
              images[images.length - 1]?.url ||
              images[images.length - 1]?.link ||
              item.imageUrl ||
              './aura_logo.png';
            const dls = item.downloadUrl || [];
            const bestAudio =
              dls[dls.length - 1]?.url ||
              dls[dls.length - 1]?.link ||
              '';
            const artist =
              item.artists?.primary?.map((a) => a.name).join(', ') ||
              item.primaryArtists ||
              'Unknown Artist';
            return {
              id: String(item.id || `${item.name}_${artist}`),
              title: decodeHtml(item.name || item.title || 'Unknown Track'),
              artist: decodeHtml(artist),
              album: decodeHtml(item.album?.name || ''),
              artwork: bestImg,
              streamUrl: bestAudio,
              duration: Number(item.duration || 0),
            };
          })
          .filter((s) => s.streamUrl);
        if (mapped.length > 0) return mapped;
      } catch {}
    }
    return [];
  }

  function decodeHtml(str) {
    const el = document.createElement('textarea');
    el.innerHTML = str;
    return el.value;
  }

  // Dynamic Color Extraction from Album Cover
  function extractDynamicColors(imgUrl) {
    if (!imgUrl || imgUrl.startsWith('./')) return;
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(probe, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r1 = 0, g1 = 0, b1 = 0, count = 0;
        let r2 = 80, g2 = 140, b2 = 240;
        for (let i = 0; i < data.length; i += 16) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (r + g + b > 70 && r + g + b < 680) {
            r1 += r; g1 += g; b1 += b; count++;
            if (Math.abs(r - b) > 35) {
              r2 = r; g2 = g; b2 = b;
            }
          }
        }
        if (count > 0) {
          const c1 = `rgb(${Math.round(r1 / count)}, ${Math.round(g1 / count)}, ${Math.round(b1 / count)})`;
          const c2 = `rgb(${r2}, ${g2}, ${b2})`;
          state.accentPrimary = c1;
          document.documentElement.style.setProperty('--accent-primary', c1);
          document.documentElement.style.setProperty('--accent-secondary', c2);
        }
      } catch {}
    };
    probe.src = imgUrl;
  }

  // Play track & record rolling 50-track history
  function playTrack(song, queueList = null) {
    if (!song || !song.streamUrl) return;
    if (queueList && queueList.length > 0) {
      state.queue = [...queueList];
      state.currentIndex = state.queue.findIndex((s) => s.id === song.id);
      if (state.currentIndex < 0) {
        state.queue.unshift(song);
        state.currentIndex = 0;
      }
    } else if (state.queue.length === 0) {
      state.queue = [song];
      state.currentIndex = 0;
    }

    audio.crossOrigin = 'anonymous';
    audio.src = song.streamUrl;
    audio.play().then(() => {
      initWebAudioEq();
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    }).catch(() => {
      // Fallback without CORS attribute if remote host omits CORS headers
      audio.removeAttribute('crossorigin');
      audio.src = song.streamUrl;
      audio.play().catch(() => {});
    });

    state.isPlaying = true;
    recordHistory(song);
    extractDynamicColors(song.artwork);
    updatePlayerUi();
    refreshSuggestedSection(song);
  }

  function recordHistory(song) {
    const idx = state.history.findIndex((h) => h.id === song.id);
    if (idx >= 0) {
      const existing = state.history.splice(idx, 1)[0];
      existing.playCount = (existing.playCount || 1) + 1;
      existing.lastPlayedAt = Date.now();
      state.history.unshift(existing);
    } else {
      state.history.unshift({ ...song, playCount: 1, lastPlayedAt: Date.now() });
    }
    if (state.history.length > 50) state.history.length = 50;
    saveJson(STORAGE_HISTORY, state.history);
    updateLibraryBadges();
  }

  function togglePlayPause() {
    if (state.currentIndex < 0 && state.queue.length > 0) {
      playTrack(state.queue[0], state.queue);
      return;
    }
    if (!audio.src) return;
    if (audio.paused) {
      audio.play().catch(() => {});
      state.isPlaying = true;
    } else {
      audio.pause();
      state.isPlaying = false;
    }
    updatePlayerUi();
  }

  function skipNext() {
    if (state.queue.length === 0) return;
    if (state.isShuffled && state.queue.length > 1) {
      const nextIdx = Math.floor(Math.random() * state.queue.length);
      state.currentIndex = nextIdx;
    } else if (state.currentIndex < state.queue.length - 1) {
      state.currentIndex += 1;
    } else if (state.repeatMode === 'all') {
      state.currentIndex = 0;
    } else {
      return;
    }
    playTrack(state.queue[state.currentIndex]);
  }

  function skipPrev() {
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    if (state.queue.length === 0) return;
    state.currentIndex = state.currentIndex > 0 ? state.currentIndex - 1 : state.queue.length - 1;
    playTrack(state.queue[state.currentIndex]);
  }

  function toggleLikeCurrent() {
    const cur = state.queue[state.currentIndex];
    if (!cur) return;
    const idx = state.liked.findIndex((s) => s.id === cur.id);
    if (idx >= 0) {
      state.liked.splice(idx, 1);
    } else {
      state.liked.unshift(cur);
    }
    saveJson(STORAGE_LIKED, state.liked);
    updateLibraryBadges();
    updatePlayerUi();
    if (state.activeLibraryPlaylist === 'liked') {
      renderLibraryWindow('liked');
    }
  }

  function updateLibraryBadges() {
    document.getElementById('likedCountBadge').textContent = state.liked.length;
    document.getElementById('top50CountBadge').textContent = state.history.length;
    document.getElementById('libLikedSub').textContent = `${state.liked.length} tracks`;
    document.getElementById('libTop50Sub').textContent = `${state.history.length} tracks`;
    document.getElementById('libCachedSub').textContent = `${state.history.length} recent tracks`;
  }

  function updatePlayerUi() {
    const cur = state.queue[state.currentIndex];
    const playGlyph = state.isPlaying ? '❚❚' : '▶';
    document.getElementById('bpPlayBtn').textContent = playGlyph;
    document.getElementById('npPlayBtn').textContent = playGlyph;

    document.getElementById('bpShuffleBtn').classList.toggle('active', state.isShuffled);
    document.getElementById('npShuffleBtn').classList.toggle('active', state.isShuffled);
    document.getElementById('bpRepeatBtn').classList.toggle('active', state.repeatMode !== 'off');
    document.getElementById('npRepeatBtn').classList.toggle('active', state.repeatMode !== 'off');

    if (cur) {
      document.getElementById('bpArt').src = cur.artwork;
      document.getElementById('npArtwork').src = cur.artwork;
      document.getElementById('bpTitle').textContent = cur.title;
      document.getElementById('npTitle').textContent = cur.title;
      document.getElementById('bpArtist').textContent = cur.artist;
      document.getElementById('npArtist').textContent = cur.artist;

      const isLiked = state.liked.some((s) => s.id === cur.id);
      document.getElementById('bpLikeBtn').textContent = isLiked ? '♥' : '♡';
      document.getElementById('npLikeBtn').textContent = isLiked ? '♥' : '♡';

      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: cur.title,
          artist: cur.artist,
          album: cur.album || 'AURA Web',
          artwork: [{ src: cur.artwork, sizes: '500x500', type: 'image/jpeg' }],
        });
        navigator.mediaSession.setActionHandler('play', togglePlayPause);
        navigator.mediaSession.setActionHandler('pause', togglePlayPause);
        navigator.mediaSession.setActionHandler('previoustrack', skipPrev);
        navigator.mediaSession.setActionHandler('nexttrack', skipNext);
      }
    }

    renderTrackList(document.getElementById('npQueueList'), state.queue);
  }

  // Animated 120fps Wavy Seek Bar Canvas
  const waveCanvas = document.getElementById('waveSeekCanvas');
  const waveCtx = waveCanvas.getContext('2d');

  function drawWavySeekBar() {
    const w = waveCanvas.width;
    const h = waveCanvas.height;
    const midY = h / 2;
    const dur = audio.duration || 1;
    const progress = Math.min(1, Math.max(0, audio.currentTime / dur));
    const thumbX = 12 + progress * (w - 24);

    if (state.isPlaying) {
      state.wavePhase += 0.08;
    }

    waveCtx.clearRect(0, 0, w, h);

    // Unplayed subtle track
    waveCtx.beginPath();
    waveCtx.moveTo(thumbX, midY);
    waveCtx.lineTo(w - 12, midY);
    waveCtx.strokeStyle = 'rgba(255,255,255,0.22)';
    waveCtx.lineWidth = 3.5;
    waveCtx.lineCap = 'round';
    waveCtx.stroke();

    // Played wavy line
    waveCtx.beginPath();
    const amp = state.isPlaying ? 4.2 : 1.2;
    for (let x = 12; x <= thumbX; x += 3) {
      const y = midY + Math.sin(x * 0.055 - state.wavePhase) * amp;
      if (x === 12) waveCtx.moveTo(x, y);
      else waveCtx.lineTo(x, y);
    }
    waveCtx.strokeStyle = state.accentPrimary;
    waveCtx.lineWidth = 4;
    waveCtx.lineCap = 'round';
    waveCtx.stroke();

    // Glowing pill thumb
    waveCtx.beginPath();
    waveCtx.arc(thumbX, midY, 7, 0, Math.PI * 2);
    waveCtx.fillStyle = '#ffffff';
    waveCtx.fill();

    requestAnimationFrame(drawWavySeekBar);
  }
  requestAnimationFrame(drawWavySeekBar);

  waveCanvas.addEventListener('click', (e) => {
    const rect = waveCanvas.getBoundingClientRect();
    const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = pct * audio.duration;
    }
  });

  // Audio events
  audio.addEventListener('timeupdate', () => {
    const cur = audio.currentTime || 0;
    const dur = audio.duration || 0;
    document.getElementById('bpTimeCur').textContent = fmtTime(cur);
    document.getElementById('npTimeCurrent').textContent = fmtTime(cur);
    document.getElementById('bpTimeDur').textContent = fmtTime(dur);
    document.getElementById('npTimeTotal').textContent = fmtTime(dur);
    if (dur > 0) {
      document.getElementById('bpRange').value = Math.round((cur / dur) * 1000);
    }
  });

  audio.addEventListener('ended', () => {
    if (state.repeatMode === 'one') {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } else {
      skipNext();
    }
  });

  document.getElementById('bpRange').addEventListener('input', (e) => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = (Number(e.target.value) / 1000) * audio.duration;
    }
  });

  document.getElementById('bpVolume').addEventListener('input', (e) => {
    audio.volume = Number(e.target.value);
  });

  // Transport buttons
  document.getElementById('bpPlayBtn').addEventListener('click', togglePlayPause);
  document.getElementById('npPlayBtn').addEventListener('click', togglePlayPause);
  document.getElementById('bpNextBtn').addEventListener('click', skipNext);
  document.getElementById('npNextBtn').addEventListener('click', skipNext);
  document.getElementById('bpPrevBtn').addEventListener('click', skipPrev);
  document.getElementById('npPrevBtn').addEventListener('click', skipPrev);
  document.getElementById('bpLikeBtn').addEventListener('click', toggleLikeCurrent);
  document.getElementById('npLikeBtn').addEventListener('click', toggleLikeCurrent);

  const toggleShuffle = () => {
    state.isShuffled = !state.isShuffled;
    updatePlayerUi();
  };
  const cycleRepeat = () => {
    state.repeatMode =
      state.repeatMode === 'off' ? 'all' : (state.repeatMode === 'all' ? 'one' : 'off');
    updatePlayerUi();
  };
  document.getElementById('bpShuffleBtn').addEventListener('click', toggleShuffle);
  document.getElementById('npShuffleBtn').addEventListener('click', toggleShuffle);
  document.getElementById('bpRepeatBtn').addEventListener('click', cycleRepeat);
  document.getElementById('npRepeatBtn').addEventListener('click', cycleRepeat);

  // Render helpers
  function renderTrackList(container, songs) {
    container.innerHTML = '';
    if (!songs || songs.length === 0) {
      container.innerHTML = '<div class="status-note">No tracks yet.</div>';
      return;
    }
    const activeId = state.queue[state.currentIndex]?.id;
    songs.forEach((song) => {
      const row = document.createElement('div');
      row.className = `track-row${song.id === activeId ? ' active' : ''}`;
      row.innerHTML = `
        <img class="track-thumb" src="${song.artwork}" alt="" loading="lazy" />
        <div class="track-info">
          <div class="track-title">${escapeHtml(song.title)}</div>
          <div class="track-artist">${escapeHtml(song.artist)}</div>
        </div>
        <div class="track-dur">${fmtTime(song.duration)}</div>
      `;
      row.addEventListener('click', () => playTrack(song, songs));
      container.appendChild(row);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  }

  // Home & Suggestions
  async function loadHomeFeed() {
    const seed = state.history[0];
    const query = seed ? `${seed.artist} hits` : 'The Weeknd After Hours';
    const picks = await searchSongsApi(query);
    if (picks.length > 0 && state.queue.length === 0) {
      state.queue = picks;
    }
    renderCarouselSongs(document.getElementById('suggestedSongsCarousel'), picks);
    renderTrackList(document.getElementById('quickPicksGrid'), picks.slice(0, 8));
    renderArtistsCarousel();

    document.getElementById('playAllQuickBtn').onclick = () => {
      if (picks.length > 0) playTrack(picks[0], picks);
    };
  }

  async function refreshSuggestedSection(song) {
    document.getElementById('suggestedSongsTitle').textContent =
      `Because you're listening to ${song.title}`;
    const related = await searchSongsApi(`${song.artist} ${song.title}`);
    if (related.length > 0) {
      renderCarouselSongs(document.getElementById('suggestedSongsCarousel'), related);
    }
  }

  function renderCarouselSongs(container, songs) {
    container.innerHTML = '';
    songs.forEach((song) => {
      const card = document.createElement('div');
      card.className = 'card-tile';
      card.innerHTML = `
        <img class="card-art" src="${song.artwork}" alt="" loading="lazy" />
        <div class="card-title">${escapeHtml(song.title)}</div>
        <div class="card-sub">${escapeHtml(song.artist)}</div>
      `;
      card.addEventListener('click', () => playTrack(song, songs));
      container.appendChild(card);
    });
  }

  function renderArtistsCarousel() {
    const featured = [
      { name: 'The Weeknd', q: 'The Weeknd Starboy', art: 'https://c.saavncdn.com/372/Starboy-English-2016-20261007033842-500x500.jpg' },
      { name: 'Arijit Singh', q: 'Arijit Singh Tum Hi Ho', art: 'https://c.saavncdn.com/430/Aashiqui-2-Hindi-2013-500x500.jpg' },
      { name: 'Ed Sheeran', q: 'Ed Sheeran Divide', art: 'https://c.saavncdn.com/286/Divide-English-2017-500x500.jpg' },
      { name: 'A.R. Rahman', q: 'AR Rahman Rockstar', art: 'https://c.saavncdn.com/408/Rockstar-Hindi-2011-20221212023139-500x500.jpg' },
      { name: 'Daft Punk', q: 'Daft Punk Random Access Memories', art: 'https://c.saavncdn.com/087/Random-Access-Memories-English-2013-20221004051235-500x500.jpg' },
    ];
    const container = document.getElementById('suggestedArtistsCarousel');
    container.innerHTML = '';
    featured.forEach((a) => {
      const card = document.createElement('div');
      card.className = 'card-tile artist-tile';
      card.innerHTML = `
        <img class="card-art artist-art" src="${a.art}" alt="" loading="lazy" />
        <div class="card-title">${escapeHtml(a.name)}</div>
        <div class="card-sub">Tap to play mix</div>
      `;
      card.addEventListener('click', async () => {
        const tracks = await searchSongsApi(a.q);
        if (tracks.length > 0) playTrack(tracks[0], tracks);
      });
      container.appendChild(card);
    });
  }

  // Search
  async function runSearch(query) {
    const q = query.trim();
    if (!q) return;
    document.getElementById('searchInput').value = q;
    document.getElementById('searchStatus').textContent = `Searching "${q}"...`;
    const results = await searchSongsApi(q);
    document.getElementById('searchStatus').textContent =
      results.length > 0 ? `Found ${results.length} playable tracks` : 'No playable tracks found.';
    renderTrackList(document.getElementById('searchResultsList'), results);
  }

  document.getElementById('searchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch(document.getElementById('searchInput').value);
  });

  document.querySelectorAll('#searchMoodChips .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => runSearch(btn.dataset.query));
  });

  // Library Dedicated Windows
  function renderLibraryWindow(key) {
    state.activeLibraryPlaylist = key;
    let title = 'Liked Songs';
    let list = state.liked;
    if (key === 'top50') {
      title = 'My top 50';
      list = [...state.history].sort((a, b) => (b.playCount || 1) - (a.playCount || 1));
    } else if (key === 'cached') {
      title = 'Recent & Cached';
      list = state.history;
    }
    document.getElementById('playlistWindowTitle').textContent = title;
    document.getElementById('playlistWindowMeta').textContent = `${list.length} tracks`;
    renderTrackList(document.getElementById('playlistWindowTracks'), list);
    document.getElementById('playCollectionBtn').onclick = () => {
      if (list.length > 0) playTrack(list[0], list);
    };
  }

  document.querySelectorAll('[data-playlist]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView('library');
      renderLibraryWindow(btn.dataset.playlist);
    });
  });

  // 5-Band Studio Graphic Equalizer
  function renderEqBands() {
    const row = document.getElementById('eqBandsRow');
    row.innerHTML = '';
    EQ_FREQS.forEach((hz, idx) => {
      const db = state.eqBands[idx];
      const label = hz >= 1000 ? `${hz / 1000}kHz` : `${hz}Hz`;
      const col = document.createElement('div');
      col.className = 'eq-band-col';
      col.innerHTML = `
        <span class="eq-db-pill">${db > 0 ? `+${db.toFixed(1)}` : db.toFixed(1)} dB</span>
        <input type="range" class="eq-slider-vert" min="-12" max="12" step="0.5" value="${db}" />
        <span class="eq-freq-label">${label}</span>
      `;
      const input = col.querySelector('input');
      const pill = col.querySelector('.eq-db-pill');
      input.addEventListener('input', () => {
        const v = Number(input.value);
        state.eqBands[idx] = v;
        pill.textContent = `${v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)} dB`;
        if (filters[idx]) filters[idx].gain.value = v;
      });
      row.appendChild(col);
    });
  }

  document.querySelectorAll('#eqPresetsRow .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#eqPresetsRow .chip-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const preset = EQ_PRESETS[btn.dataset.preset] || EQ_PRESETS['Flat'];
      state.eqBands = [...preset];
      filters.forEach((f, i) => { f.gain.value = state.eqBands[i]; });
      renderEqBands();
    });
  });

  document.getElementById('resetEqBtn').addEventListener('click', () => {
    state.eqBands = [0, 0, 0, 0, 0];
    filters.forEach((f) => { f.gain.value = 0; });
    renderEqBands();
  });

  // Laptop / PC Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (document.activeElement?.tagName === 'INPUT') {
      if (e.key === 'Escape') document.activeElement.blur();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.key === '/') {
      e.preventDefault();
      switchView('search');
      document.getElementById('searchInput').focus();
    } else if (e.key === 'ArrowRight' && Number.isFinite(audio.duration)) {
      audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
    } else if (e.key === 'ArrowLeft') {
      audio.currentTime = Math.max(0, audio.currentTime - 5);
    } else if (e.key.toLowerCase() === 'n') {
      skipNext();
    } else if (e.key.toLowerCase() === 'p') {
      skipPrev();
    }
  });

  // Boot
  updateLibraryBadges();
  renderLibraryWindow('liked');
  renderEqBands();
  loadHomeFeed();
  document.getElementById('refreshHomeBtn').addEventListener('click', loadHomeFeed);
})();
