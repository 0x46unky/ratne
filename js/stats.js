// Statistik: gespielte Spiele, Siege, aktuelle und längste Siegesfolge,
// durchschnittliche Versuche (nur gewonnene Spiele).
// Getrennt je Spieler (Gast oder angemeldeter Spieler), Sprache und Wortlänge.
const Stats = (() => {
  const BASE_KEY = 'ratne.stats.v1';
  // guessWins/guessSum: Siege mit bekannter Versuchszahl (ältere lokale Siege haben keine)
  const EMPTY = { played: 0, wins: 0, currentStreak: 0, maxStreak: 0, guessWins: 0, guessSum: 0 };
  let key = BASE_KEY;

  /** playerId === null: Gast. 5 Buchstaben behalten die bisherigen Schlüssel. */
  function setScope(playerId, lang, len = 5) {
    if (playerId) key = `${BASE_KEY}.p.${playerId}.${lang}`;
    else key = lang === 'en' ? BASE_KEY : `${BASE_KEY}.${lang}`;
    if (len !== 5) key += `.${len}`;
  }

  function get() {
    try {
      return { ...EMPTY, ...JSON.parse(localStorage.getItem(key)) };
    } catch (_) {
      return { ...EMPTY };
    }
  }

  function save(s) {
    localStorage.setItem(key, JSON.stringify(s));
    return s;
  }

  /** Übernimmt die Werte vom Server (Antwort von my_stats). */
  function setFromServer(row) {
    return save({
      played: Number(row.played), wins: Number(row.wins),
      currentStreak: Number(row.current_streak), maxStreak: Number(row.max_streak),
      guessWins: Number(row.wins), guessSum: Number(row.win_guesses || 0),
    });
  }

  function recordWin(guesses) {
    const s = get();
    s.played++;
    s.wins++;
    s.guessWins++;
    s.guessSum += guesses;
    s.currentStreak++;
    s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
    return save(s);
  }

  function recordLoss() {
    const s = get();
    s.played++;
    s.currentStreak = 0;
    return save(s);
  }

  const reset = () => save({ ...EMPTY });

  const winPct = s => (s.played ? Math.round((s.wins / s.played) * 100) : 0);

  /** Durchschnittliche Versuche je Sieg oder null, wenn es noch keinen gibt. */
  const avgGuesses = s => (s.guessWins ? s.guessSum / s.guessWins : null);

  return { setScope, get, setFromServer, recordWin, recordLoss, reset, winPct, avgGuesses };
})();
