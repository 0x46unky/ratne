// Oberfläche: verbindet Wortlisten, Spiellogik, Statistik und Server-Abgleich.
(() => {
  const LANG_KEY = 'ratne.lang';
  const LEN_KEY = 'ratne.len';
  const GAME_KEY = 'ratne.game.v2';   // + .<spieler|guest>.<sprache>
  const GUEST_KEY = 'ratne.guestChosen';

  const LAYOUTS = {
    en: ['qwertyuiop', 'asdfghjkl', '+zxcvbnm-'],
    de: ['qwertzuiopü', 'asdfghjklöä', '+yxcvbnm-'],
  };
  const RANK = { absent: 1, present: 2, correct: 3 };
  // Dauer des Umdrehens: 0,7 s je Feld, jeweils 0,16 s versetzt (siehe style.css)
  const FLIP_STEP = 0.16;
  const revealMs = () => Math.round(((len - 1) * FLIP_STEP + 0.7) * 1000);
  const APP_VERSION = 10; // bei jeder Veröffentlichung erhöhen (auch ?v= in index.html)
  const POLL_MS = 15000; // Abgleich mit anderen Geräten, solange die Seite sichtbar ist

  const $ = id => document.getElementById(id);
  const boardEl = $('board');
  const keyboardEl = $('keyboard');
  const messageEl = $('message');
  const newBtn = $('btn-new');

  let lang = localStorage.getItem(LANG_KEY) === 'de' ? 'de' : 'en';
  let len = localStorage.getItem(LEN_KEY) === '6' ? 6 : 5;
  let player = Online.getPlayer(); // { id, name } oder null (Gast)
  Stats.setScope(player && player.id, lang, len);
  let words = null;   // { solutions, valid, source }
  let game = null;    // Game mit zusätzlicher Eigenschaft id
  let busy = false;   // während des Ladens keine Eingaben
  let messageTimer = null;

  const t = key => I18N[lang][key];
  /** Text mit Platzhalter {mode}, z. B. "Deutsch, 6 Buchstaben". */
  const tm = key => t(key).replaceAll('{mode}', `${t('langName')}, ${len} ${t('letters')}`);

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  // ---------- Statistik ----------
  function renderStats() {
    const s = Stats.get();
    $('stat-played').textContent = s.played;
    $('stat-winpct').textContent = Stats.winPct(s);
    $('stat-maxstreak').textContent = s.maxStreak;
    $('stat-avg').textContent = formatAvg(Stats.avgGuesses(s));
  }

  /** Durchschnitt mit einer Nachkommastelle (Deutsch mit Komma), "–" ohne Wert. */
  function formatAvg(v) {
    if (v === null || v === undefined || Number.isNaN(Number(v))) return '–';
    return Number(v).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB',
      { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  /** Übernimmt die Statistik des Spielers vom Server. */
  async function syncStats() {
    if (!player) return;
    const id = player.id;
    const forLang = lang;
    const forLen = len;
    try {
      await Online.flush(); // ältere, noch nicht übertragene Ergebnisse
      const row = await Online.myStats(id, forLang, forLen);
      if (row && player && player.id === id && lang === forLang && len === forLen) {
        Stats.setFromServer(row);
        renderStats();
      }
    } catch (err) {
      console.warn('Ratne: stats sync failed', err);
    }
  }

  // ---------- Texte ----------
  function applyTexts() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    $('player-name').textContent = player ? player.name : t('guest');
    document.querySelectorAll('.lang-switch button').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    document.querySelectorAll('.len-switch button').forEach(b => b.classList.toggle('active', Number(b.dataset.len) === len));
    $('btn-reset').title = tm('resetStats');
    $('board-title').textContent = tm('leaderboardMode');
  }

  function showMessage(text, sticky = false) {
    clearTimeout(messageTimer);
    messageEl.textContent = text;
    if (!sticky) messageTimer = setTimeout(() => { messageEl.textContent = ''; }, 1800);
  }

  // ---------- Spielfeld ----------
  function buildBoard() {
    boardEl.innerHTML = '';
    boardEl.dataset.len = len;
    for (let r = 0; r < MAX_GUESSES; r++) {
      const row = document.createElement('div');
      row.className = 'row';
      row.style.gridTemplateColumns = `repeat(${len}, 1fr)`;
      for (let c = 0; c < len; c++) {
        const tile = document.createElement('div');
        tile.className = 'tile';
        row.appendChild(tile);
      }
      boardEl.appendChild(row);
    }
  }

  function renderBoard() {
    const rows = boardEl.children;
    for (let r = 0; r < MAX_GUESSES; r++) {
      const tiles = rows[r].children;
      const guess = game.guesses[r];
      const text = guess ? guess.word : (r === game.guesses.length ? game.current : '');
      for (let c = 0; c < len; c++) {
        const tile = tiles[c];
        const ch = text[c] || '';
        tile.textContent = ch;
        tile.className = 'tile' + (ch ? ' filled' : '') + (guess ? ' ' + guess.result[c] : '');
        tile.style.animationDelay = guess ? `${c * FLIP_STEP}s` : '';
      }
    }
  }

  // ---------- Tastatur ----------
  function buildKeyboard() {
    keyboardEl.innerHTML = '';
    for (const rowKeys of LAYOUTS[lang]) {
      const row = document.createElement('div');
      row.className = 'kb-row';
      for (const k of rowKeys) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'key';
        if (k === '+') { btn.textContent = t('enter'); btn.dataset.key = 'Enter'; btn.classList.add('wide'); }
        else if (k === '-') { btn.textContent = '⌫'; btn.dataset.key = 'Backspace'; btn.classList.add('wide'); }
        else { btn.textContent = k; btn.dataset.key = k; }
        row.appendChild(btn);
      }
      keyboardEl.appendChild(row);
    }
  }

  function renderKeyboard() {
    const best = {};
    for (const { word, result } of game.guesses) {
      [...word].forEach((ch, i) => {
        if (!best[ch] || RANK[result[i]] > RANK[best[ch]]) best[ch] = result[i];
      });
    }
    keyboardEl.querySelectorAll('.key').forEach(btn => {
      btn.classList.remove('correct', 'present', 'absent');
      const state = best[btn.dataset.key];
      if (state) btn.classList.add(state);
    });
  }

  // ---------- Spielstand (lokal je Spieler und Sprache) ----------
  const gameKey = () => `${GAME_KEY}.${player ? player.id : 'guest'}.${lang}${len === 5 ? '' : '.' + len}`;
  const guessWords = g => g.guesses.map(x => x.word);

  function buildGame(id, solution, guesses) {
    const g = new Game(solution);
    g.id = id;
    for (const w of guesses) { g.current = w; g.submit(null); }
    return g;
  }

  function saveLocal() {
    if (!game) return;
    localStorage.setItem(gameKey(), JSON.stringify({
      id: game.id, solution: game.solution, guesses: guessWords(game),
    }));
  }

  function loadLocal() {
    try {
      const s = JSON.parse(localStorage.getItem(gameKey()));
      if (s && s.id && s.solution && s.solution.length === len) return buildGame(s.id, s.solution, s.guesses || []);
    } catch (_) { /* defekter Spielstand wird ignoriert */ }
    return null;
  }

  /** Zeigt den Spielstand ohne Animation-Verzögerung vollständig an. */
  function showGame() {
    renderBoard();
    renderKeyboard();
    if (game.status === 'playing') {
      newBtn.classList.add('hidden');
      messageEl.textContent = '';
    } else {
      showGameEnd();
    }
  }

  /** Zeigt das Spielende an (das Ergebnis ist da schon gespeichert). */
  function showGameEnd() {
    if (game.status === 'won') {
      showMessage(t('win')[game.guesses.length - 1], true);
    } else {
      showMessage(t('lose') + game.solution.toUpperCase(), true);
    }
    renderStats();
    newBtn.classList.remove('hidden');
    if (!document.querySelector('dialog[open]')) newBtn.focus();
  }

  // ---------- Abgleich mit dem Server (nur für angemeldete Spieler) ----------
  function setSyncInfo(ok, detail = '') {
    const el = $('sync-info');
    if (!player) { el.textContent = ''; return; }
    const time = new Date().toLocaleTimeString(lang === 'de' ? 'de-DE' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    el.textContent = ok ? `☁ ${t('syncOk')} ${time}` : `⚠ ${t('syncFail')}: ${detail}`;
  }

  let syncRunning = false;
  let syncAgain = false;

  async function syncGame() {
    if (!player || !game) return;
    if (syncRunning) { syncAgain = true; return; }
    syncRunning = true;
    try {
      do {
        syncAgain = false;
        const sent = { playerId: player.id, lang, len, id: game.id, guesses: guessWords(game) };
        let res;
        try {
          res = await Online.syncGame(sent.playerId, sent.lang, sent.len, sent.id, game.solution, sent.guesses);
        } catch (err) {
          console.warn('Ratne: game sync failed', err);
          setSyncInfo(false, err.message);
          return; // offline: beim nächsten Anlass erneut
        }
        // Inzwischen Spieler oder Sprache gewechselt? Dann ist die Antwort veraltet.
        if (!res || !player || player.id !== sent.playerId || lang !== sent.lang || len !== sent.len) continue;
        // Lokal schon ein neues Spiel begonnen? Dann zuerst dieses abgleichen.
        if (game.id !== sent.id) { syncAgain = true; continue; }
        setSyncInfo(true);
        applyServerGame(res, sent);
      } while (syncAgain);
    } finally {
      syncRunning = false;
    }
  }

  function applyServerGame(res, sent) {
    const local = guessWords(game);
    const sameGame = res.game_id === game.id;
    const isPrefix = sameGame && res.guesses.every((w, i) => local[i] === w);

    if (sameGame && isPrefix) {
      if (local.length > res.guesses.length) syncAgain = true; // lokal schon weiter
      else if (game.status !== 'playing' && sent.guesses.length === local.length) syncStats(); // Ergebnis gebucht
      return;
    }
    // Anderer Stand auf dem Server (z. B. vom Handy): übernehmen
    const wasPlaying = game.status === 'playing';
    game = buildGame(res.game_id, res.solution, res.guesses);
    saveLocal();
    showGame();
    if (game.status === 'playing' && wasPlaying) showMessage(t('gameSynced'));
    syncStats();
  }

  // ---------- Spielablauf ----------
  function startGame(resume = false) {
    if (document.activeElement === newBtn) newBtn.blur(); // sonst löst Enter erneut aus
    game = (resume && loadLocal()) || buildGame(uuid(), Words.random(words.solutions), []);
    saveLocal();
    showGame();
    syncGame();
  }

  function shakeCurrentRow() {
    const row = boardEl.children[game.guesses.length];
    row.classList.remove('shake');
    void row.offsetWidth; // Animation neu starten
    row.classList.add('shake');
  }

  function handleKey(key) {
    if (busy || !game || game.status !== 'playing') return;
    if (key === 'Enter') {
      const res = game.submit(words.valid);
      if (!res.ok) {
        if (res.error) { showMessage(t(res.error)); shakeCurrentRow(); }
        return;
      }
      renderBoard();
      saveLocal();
      const ended = game.status !== 'playing';
      // Lokale Statistik sofort buchen; bei Spielern bestätigt der Server sie danach
      if (ended) { if (game.status === 'won') Stats.recordWin(game.guesses.length); else Stats.recordLoss(); }
      syncGame();
      // Tastaturfarben und Spielende erst zeigen, wenn alle Felder umgedreht sind
      const current = game;
      setTimeout(() => {
        if (game !== current) return;
        renderKeyboard();
        if (ended) showGameEnd();
      }, revealMs());
    } else if (key === 'Backspace') {
      game.removeLetter();
      renderBoard();
    } else if (LAYOUTS[lang].join('').includes(key) && key.length === 1 && /\p{L}/u.test(key)) {
      game.addLetter(key);
      renderBoard();
    }
  }

  async function loadLanguage() {
    busy = true;
    applyTexts();
    buildBoard();
    buildKeyboard();
    showMessage(t('loading'), true);
    const forLang = lang, forLen = len;
    const loaded = await Words.load(lang, len);
    if (lang !== forLang || len !== forLen) return; // inzwischen erneut umgeschaltet
    words = loaded;
    const info = { online: 'sourceOnline', cache: 'sourceCache', fallback: 'sourceFallback' }[words.source];
    $('source-info').textContent = `Ratne v${APP_VERSION} · ${t(info)} · ${words.solutions.length}`;
    busy = false;
    startGame(true);
  }

  // ---------- Ereignisse ----------
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('dialog[open]') || e.target.matches('input, textarea')) return;
    if (e.key === 'Enter' && document.activeElement === newBtn) return; // Knopf selbst auslösen lassen
    if (e.key === 'Enter' || e.key === 'Backspace') { e.preventDefault(); handleKey(e.key); }
    else if (e.key.length === 1) handleKey(e.key.toLowerCase());
  });

  keyboardEl.addEventListener('click', e => {
    const btn = e.target.closest('.key');
    if (btn) { handleKey(btn.dataset.key); btn.blur(); }
  });

  newBtn.addEventListener('click', () => {
    if (busy) return;
    startGame();
    renderStats();
    syncStats(); // Kopfzeile mit dem Server-Stand aktualisieren
  });

  // Sprachwechsel: jedes Spiel bleibt in seiner Sprache erhalten
  document.querySelectorAll('.lang-switch button').forEach(btn => {
    btn.addEventListener('click', () => {
      if (busy || btn.dataset.lang === lang) return;
      lang = btn.dataset.lang;
      localStorage.setItem(LANG_KEY, lang);
      changeMode();
    });
  });

  // Wortlänge: jede Länge hat ihr eigenes Spiel und ihre eigene Statistik
  document.querySelectorAll('.len-switch button').forEach(btn => {
    btn.addEventListener('click', () => {
      if (busy || Number(btn.dataset.len) === len) return;
      len = Number(btn.dataset.len);
      localStorage.setItem(LEN_KEY, String(len));
      changeMode();
    });
  });

  function changeMode() {
    Stats.setScope(player && player.id, lang, len);
    renderStats();
    syncStats();
    loadLanguage();
  }

  $('btn-reset').addEventListener('click', async () => {
    if (!confirm(tm(player ? 'confirmResetOnline' : 'confirmReset'))) return;
    if (player) {
      try {
        if (len === 5) Online.dropPending(player.id, lang);
        await Online.resetPlayer(player.id, lang, len);
      } catch (err) {
        console.warn('Ratne: reset failed', err);
        showMessage(t('errNetwork'));
        return;
      }
    }
    Stats.reset();
    renderStats();
    showMessage(t('statsReset'));
  });

  // Zurück auf die Seite (z. B. vom Handy zum PC): Stand abgleichen
  function refreshFromServer() {
    if (document.visibilityState !== 'visible' || !player || busy) return;
    syncGame();
    syncStats();
  }
  document.addEventListener('visibilitychange', refreshFromServer);
  window.addEventListener('focus', refreshFromServer);
  setInterval(() => {
    if (document.visibilityState === 'visible' && player && !busy) syncGame();
  }, POLL_MS);

  // ---------- Spieler ----------
  const dlgPlayer = $('dlg-player');
  const playerError = $('player-error');

  function openPlayerDialog() {
    playerError.textContent = '';
    $('input-name').value = '';
    $('input-code').value = '';
    $('player-current').classList.toggle('hidden', !player);
    if (player) {
      $('player-current-name').textContent = player.name;
      $('player-code').value = player.id;
    }
    dlgPlayer.showModal();
    if (!player) $('input-name').focus();
  }

  /** Wechselt den Spieler (null = Gast). Jeder Spieler hat seine eigenen Spiele. */
  function switchPlayer(newPlayer) {
    player = newPlayer;
    setSyncInfo(true);
    if (!player) $('sync-info').textContent = '';
    if (!player) Online.clearPlayer();
    Stats.setScope(player && player.id, lang, len);
    applyTexts();
    renderStats();
    if (words) startGame(true);
    syncStats();
  }

  function setBusy(form, on) {
    form.querySelectorAll('button, input').forEach(el => { el.disabled = on; });
  }

  $('btn-player').addEventListener('click', openPlayerDialog);

  $('form-register').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('input-name').value.trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 20) { playerError.textContent = t('errName'); return; }
    const form = e.currentTarget;
    setBusy(form, true);
    try {
      const created = await Online.register(name);
      switchPlayer(created);
      dlgPlayer.close();
      showMessage(t('welcome') + created.name + '!');
    } catch (err) {
      playerError.textContent = err.message === 'name_taken' ? t('errTaken') : t('errNetwork');
    } finally {
      setBusy(form, false);
    }
  });

  $('form-login').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('input-code').value.trim().toLowerCase();
    if (!/^[0-9a-f-]{36}$/.test(code)) { playerError.textContent = t('errCode'); return; }
    const form = e.currentTarget;
    setBusy(form, true);
    try {
      const { player: p } = await Online.login(code);
      switchPlayer(p);
      dlgPlayer.close();
      showMessage(t('welcome') + p.name + '!');
    } catch (err) {
      playerError.textContent = /unknown_code|invalid input/i.test(err.message) ? t('errCode') : t('errNetwork');
    } finally {
      setBusy(form, false);
    }
  });

  $('btn-logout').addEventListener('click', () => {
    switchPlayer(null);
    dlgPlayer.close();
  });

  $('btn-copy-code').addEventListener('click', async e => {
    const input = $('player-code');
    try {
      await navigator.clipboard.writeText(input.value);
    } catch (_) {
      input.select();
      document.execCommand('copy');
    }
    const btn = e.currentTarget;
    btn.textContent = t('copied');
    setTimeout(() => { btn.textContent = t('copy'); }, 1500);
  });

  // Dialog geschlossen ohne Spieler => Gast-Modus merken, nicht erneut fragen
  dlgPlayer.addEventListener('close', () => {
    if (!player) localStorage.setItem(GUEST_KEY, '1');
  });

  // ---------- Bestenliste ----------
  const dlgBoard = $('dlg-board');

  async function openBoard() {
    const body = $('board-body');
    const status = $('board-status');
    body.innerHTML = '';
    status.textContent = t('boardLoading');
    dlgBoard.showModal();
    try {
      await Online.flush();
      const rows = await Online.leaderboard(lang, len, 20);
      body.innerHTML = '';
      rows.forEach((r, i) => {
        const tr = document.createElement('tr');
        if (player && r.name.toLowerCase() === player.name.toLowerCase()) tr.className = 'me';
        for (const v of [i + 1, r.name, r.played, r.wins, r.win_pct, formatAvg(r.avg_guesses), r.max_streak]) {
          const td = document.createElement('td');
          td.textContent = v;
          tr.appendChild(td);
        }
        body.appendChild(tr);
      });
      status.textContent = !rows.length ? t('boardEmpty') : (player ? '' : t('boardGuest'));
    } catch (err) {
      console.warn('Ratne: leaderboard failed', err);
      status.textContent = t('errNetwork');
    }
  }

  $('btn-board').addEventListener('click', openBoard);

  // ---------- Start ----------
  // Spielstand der Vorversion (ein gemeinsamer Speicherplatz) einmalig übernehmen
  try {
    const old = JSON.parse(localStorage.getItem('ratne.game.v1'));
    if (old && old.solution && old.lang) {
      const key = `${GAME_KEY}.${player ? player.id : 'guest'}.${old.lang}`;
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, JSON.stringify({ id: uuid(), solution: old.solution, guesses: old.guesses || [] }));
      }
    }
    localStorage.removeItem('ratne.game.v1');
  } catch (_) { /* egal */ }

  renderStats();
  loadLanguage().then(() => {
    syncStats();
    if (!player && !localStorage.getItem(GUEST_KEY)) openPlayerDialog();
  });
})();
