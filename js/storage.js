// Speicher-Schlüssel der App beginnen mit "ratne.".
// Einmalige Übernahme der Daten aus der Vorversion (Schlüssel "wordler.…").
(() => {
  try {
    const old = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('wordler.')) old.push(k);
    }
    for (const k of old) {
      // Wortlisten werden neu geladen, alles andere (Spieler, Statistik, Spiele) übernommen
      if (!k.startsWith('wordler.words.')) {
        const nk = 'ratne.' + k.slice('wordler.'.length);
        if (localStorage.getItem(nk) === null) localStorage.setItem(nk, localStorage.getItem(k));
      }
      localStorage.removeItem(k);
    }
  } catch (_) { /* ohne localStorage: nichts zu übernehmen */ }
})();
