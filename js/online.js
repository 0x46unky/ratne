// Anbindung an die Supabase-Bestenliste und Verwaltung des Spielers.
const Online = (() => {
  const API = 'https://nsagxgjqmulcmznhsxnk.supabase.co/rest/v1/rpc/';
  // Öffentlicher Schlüssel (für den Browser vorgesehen). Rechte siehe supabase/schema.sql.
  const KEY = 'sb_publishable_SWXT8UiFcnfWFMWeB2wmsg_HETj430y';
  const PLAYER_KEY = 'ratne.player';
  const PENDING_KEY = 'ratne.pending';
  const RETRY_DELAY = 5200; // Server erlaubt ein Spiel alle 5 Sekunden

  async function rpc(fn, body = {}) {
    const res = await fetch(API + fn, {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      let msg = `http_${res.status}`;
      try { msg = JSON.parse(text).message || msg; } catch (_) { /* kein JSON */ }
      throw new Error(msg);
    }
    return text ? JSON.parse(text) : null;
  }

  // ---------- Spieler (lokal gespeichert) ----------
  function getPlayer() {
    try {
      const p = JSON.parse(localStorage.getItem(PLAYER_KEY));
      return p && p.id && p.name ? p : null;
    } catch (_) {
      return null;
    }
  }
  const setPlayer = p => localStorage.setItem(PLAYER_KEY, JSON.stringify(p));
  const clearPlayer = () => localStorage.removeItem(PLAYER_KEY);

  async function register(name) {
    const id = await rpc('register_player', { p_name: name });
    const player = { id, name };
    setPlayer(player);
    return player;
  }

  /** Anmelden mit Spieler-Code (z. B. auf einem zweiten Gerät). */
  async function login(code) {
    const rows = await rpc('my_stats', { p_player: code });
    if (!rows || !rows.length) throw new Error('unknown_code');
    const player = { id: code, name: rows[0].name };
    setPlayer(player);
    return { player, stats: rows[0] };
  }

  async function myStats(id, lang, len) {
    const rows = await rpc('my_stats', { p_player: id, p_lang: lang, p_len: len });
    return rows && rows[0] ? rows[0] : null;
  }

  const leaderboard = (lang, len, limit = 20) => rpc('leaderboard', { p_lang: lang, p_len: len, p_limit: limit });
  const resetPlayer = (id, lang, len) => rpc('reset_player', { p_player: id, p_lang: lang, p_len: len });

  /** Gleicht das laufende Spiel ab; Antwort: { game_id, solution, guesses, status }. */
  const syncGame = (id, lang, len, gameId, solution, guesses) => rpc('sync_game', {
    p_player: id, p_lang: lang, p_len: len, p_game_id: gameId, p_solution: solution, p_guesses: guesses,
  });

  // ---------- Ergebnisse mit Warteschlange (falls offline oder zu schnell) ----------
  const readPending = () => {
    try { return JSON.parse(localStorage.getItem(PENDING_KEY)) || []; } catch (_) { return []; }
  };
  const writePending = list => localStorage.setItem(PENDING_KEY, JSON.stringify(list));

  let flushing = null;

  /** Überträgt alle offenen Ergebnisse. Gibt true zurück, wenn die Warteschlange leer ist. */
  function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      try {
        let list = readPending();
        while (list.length) {
          const g = list[0];
          try {
            await rpc('record_game', { p_player: g.player, p_lang: g.lang, p_won: g.won, p_guesses: g.guesses });
          } catch (err) {
            if (err.message === 'too_fast') { await new Promise(r => setTimeout(r, RETRY_DELAY)); continue; }
            if (/foreign key|violates/i.test(err.message)) { /* Spieler gelöscht: verwerfen */ }
            else return false; // offline o. Ä.: später erneut versuchen
          }
          list = readPending().slice(1);
          writePending(list);
        }
        return true;
      } finally {
        flushing = null;
      }
    })();
    return flushing;
  }

  function recordGame(playerId, lang, won, guesses) {
    writePending([...readPending(), { player: playerId, lang, won, guesses }]);
    return flush();
  }

  /** Löscht offene Ergebnisse eines Spielers in einer Sprache (beim Zurücksetzen). */
  const dropPending = (playerId, lang) =>
    writePending(readPending().filter(g => g.player !== playerId || g.lang !== lang));

  return {
    getPlayer, clearPlayer, register, login, myStats, leaderboard, resetPlayer, syncGame,
    recordGame, flush, dropPending,
  };
})();
