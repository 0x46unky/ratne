// Wortlisten (5 oder 6 Buchstaben): online laden, im localStorage zwischenspeichern,
// notfalls eingebaute Ersatzliste.
const Words = (() => {
  const CACHE_PREFIX = 'ratne.words.v2.'; // + <sprache><länge>, z. B. de6
  const CACHE_MAX_AGE = 30 * 24 * 60 * 60 * 1000; // 30 Tage

  const SOURCES = {
    // Englische Scrabble-Wortliste ENABLE (gemeinfrei) für die Eingabeprüfung
    enDict: 'https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt',
    enFreq: 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt',
    // Deutsche Wortliste nach Scrabble-Regeln (ohne Eigennamen) für die Eingabeprüfung
    deDict: 'https://raw.githubusercontent.com/enz/german-wordlist/main/words',
    // Häufigkeitslisten, damit nur gängige Wörter als Lösung gezogen werden
    deFreq: 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/de/de_50k.txt',
  };

  // Nie als Lösung: Beleidigungen, Vulgäres, Drogen/Medikamente (alle Listen)
  const BLOCKLIST = new Set([
    'neger', 'negern', 'nigger', 'eskimo', 'gringo', 'kanake', 'spasti', 'mongos', 'faggot',
    'retard', 'titte', 'titten', 'fotze', 'fotzen', 'wichs', 'wichse', 'nutte', 'nutten',
    'kacke', 'pisse', 'tusse', 'lesbe', 'muschi', 'tunten', 'wanker', 'whores', 'bitchy',
    'dildos', 'boobie', 'penise', 'vagina', 'sadist', 'herpes', 'viagra', 'heroin', 'führer',
    'domina',
  ]);

  // Englisch: häufige Namen, die auch als (seltene) Wörter in ENABLE stehen
  const EN_BLOCKLIST = new Set([
    'colin', 'ginny', 'brock', 'jenny', 'marge', 'tesla', 'paddy', 'hussy', 'spank', 'sicko',
    'bleep', 'molly', 'barry', 'kelly', 'betty', 'billy', 'bobby', 'danny', 'dolly', 'eddie',
    'harry', 'henry', 'jimmy', 'johnny', 'kenny', 'lenny', 'mandy', 'peggy', 'randy', 'sally',
    'tommy', 'willy', 'woody', 'carol', 'chuck', 'frank', 'grant', 'jerry', 'lolita', 'meaner',
    'jordan', 'toledo', 'romano', 'sienna', 'jasper', 'cooper', 'shelly', 'lister',
  ]);

  // Deutsch: gängige, aber als Lösung unpassende Treffer
  const DE_BLOCKLIST = new Set([
    // Anglizismen und Namen
    'count', 'nigel', 'ringo', 'media', 'board', 'green', 'quest', 'award', 'patch', 'pager',
    'spike', 'louis', 'chico', 'ghost', 'cloud', 'champ', 'pinot', 'espen', 'madam', 'dolly',
    'beach', 'power', 'first', 'lodge', 'bambi', 'fiona', 'milan', 'hindi', 'sioux', 'moses',
    'merle', 'lotte', 'padre', 'event', 'flyer', 'adonis', 'balboa', 'kimber', 'jesses',
    'birgit', 'michel', 'steven',
    // Funktionswörter, die auch als Substantiv in der Liste stehen
    'seins', 'wenns', 'ihnen', 'heute', 'gehen', 'sehen', 'seine', 'denke', 'guter', 'halbe',
    'letzt', 'kluge', 'packe', 'passe', 'leibe', 'wolfe', 'atmen', 'teste',
    // Verben, Adjektive, Pronomen und Zahlwörter, die auch groß in der Liste stehen
    'wegen', 'halte', 'lösen', 'haben', 'etwas', 'bitte', 'sagen', 'einer', 'würde', 'waren',
    'reden', 'ihren', 'warte', 'unter', 'ihrer', 'ihrem', 'mache', 'töten', 'erste', 'wenig',
    'schau', 'beste', 'allen', 'alten', 'neues', 'rufen', 'tagen', 'hasse', 'lesen', 'legen',
    'tolle', 'lügen', 'näher', 'toten', 'statt', 'bauen', 'armen', 'ehren', 'steig', 'taten',
    'enden', 'raten', 'trage', 'trotz', 'antun', 'sitze', 'teile', 'beten', 'hauen', 'harte',
    'melde', 'irren', 'fange', 'blaue', 'kaufe', 'morde', 'laufe', 'störe', 'toter', 'wilde',
    'heben', 'linke', 'leere', 'grade', 'fasse', 'dicke', 'malen', 'grüne', 'achte', 'ahnen',
    'fette', 'zwölf', 'jetzt', 'danke', 'hallo', 'ganze', 'junge', 'still', 'klein', 'prima',
    'roten', 'zähne', 'gaben', 'stich', 'sicht', 'worte', 'halbe', 'hause', 'warum', 'genau',
  ]);

  // Deutsch: Wörter, die auch im Englischen häufig sind, nur wenn hier freigegeben
  const DE_SHARED_OK = new Set(`alter ernst total party stand laden idiot handy hotel agent brief
    major reich meter pause stein labor lager vogel radio griff video stock trick motor chaos
    alarm genie pizza angel virus april probe roman basis stern tiger sport bauer start humor
    pilot phase alibi baron toast motel block blitz tempo rosen liege front brand clown drama
    villa alpha moral ranch adler route mafia bingo stall minus frost speck level hobby tumor
    liter salon model radar boxer ideal suite delta altar motto album plane lobby poker rabbi
    bonus orbit karma arena laser tango image joint olive quark chili serum latte sushi sauce
    joker elite yacht horde zebra bluff sauna organ lotto troll limit cello comic titan farce
    mixer piano kraut atlas timer panda lotus label stunt moped gamma trend bagel viola depot
    kappa aroma forum totem sonar jumbo derby banjo otter mambo flirt samba rugby audio beige
    filet caddy salsa biker harem swing spray
    kinder moment chance person minute system signal winter talent
    hammer kaiser garage studio museum nation august vision symbol sprung butter detail pastor
    status option statue ritual profit region sultan campus marina parade budget tennis trauma
    portal canyon design cognac terror horror mentor arrest karate fusion motive banner saloon
    legion muffin banker avatar bikini matrix asthma buffet psyche jaguar hockey salami radius
    ghetto hangar plasma magnet regime helium reflex regent format nickel patron safari saturn
    agenda podium sketch sensor marker mutant uterus report rapper utopia python broker reform
    geisha vortex sphinx circus tablet blazer dealer butler zombie casino outfit server poster
    bomber jockey laptop burger hacker bandit cookie bronze dollar whisky tattoo cowboy pardon`
    .split(/\s+/));

  const FREQ_LIMIT = { en: 25000, de: 30000 };
  const EN_SHARED_LIMIT = 20000;

  const FALLBACK = {
    en5: ['apple', 'brave', 'crane', 'drink', 'eagle', 'flame', 'grape', 'house', 'index', 'joker',
      'knife', 'lemon', 'mango', 'night', 'ocean', 'piano', 'queen', 'river', 'stone', 'tiger',
      'ultra', 'voice', 'whale', 'young', 'zebra', 'bread', 'chair', 'dance', 'earth', 'fruit',
      'glass', 'heart', 'light', 'money', 'paint', 'plant', 'smile', 'sound', 'table', 'water'],
    en6: ['garden', 'planet', 'silver', 'dragon', 'bridge', 'castle', 'forest', 'winter', 'orange',
      'pencil', 'rocket', 'button', 'candle', 'flower', 'guitar', 'island', 'jungle', 'kitten',
      'market', 'nature', 'pepper', 'rabbit', 'school', 'ticket', 'window', 'yellow', 'basket',
      'circle', 'doctor', 'energy'],
    de5: ['apfel', 'birne', 'blume', 'brief', 'dampf', 'eimer', 'feder', 'gabel', 'hafen', 'insel',
      'kerze', 'klang', 'lampe', 'leder', 'mauer', 'nadel', 'nebel', 'pferd', 'platz', 'quark',
      'regen', 'sonne', 'stuhl', 'tasse', 'traum', 'vogel', 'wagen', 'wolke', 'zange', 'bauer',
      'fisch', 'katze', 'licht', 'musik', 'stern'],
    de6: ['garten', 'zucker', 'kaffee', 'fenster', 'schule', 'wasser', 'blumen', 'drache', 'fackel',
      'lawine', 'storch', 'weizen', 'kissen', 'spinat', 'messer', 'kammer', 'nummer', 'zeiger',
      'gehalt', 'marine', 'pfanne', 'museum', 'faktor', 'ferien', 'magier', 'walzer']
      .filter(w => w.length === 6),
  };

  // Jede Quelle höchstens einmal pro Sitzung laden
  const textCache = {};
  function fetchText(url) {
    if (!textCache[url]) {
      textCache[url] = fetch(url, { cache: 'no-cache' }).then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        return res.text();
      });
      textCache[url].catch(() => { delete textCache[url]; });
    }
    return textCache[url];
  }

  const lines = text => text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const firstColumn = text => lines(text).map(l => l.split(/\s+/)[0].toLowerCase());
  const pattern = len => new RegExp(`^[a-zäöü]{${len}}$`);

  /** Häufige Wörter in Reihenfolge, die alle Bedingungen erfüllen (ohne Doppelte). */
  function pickSolutions(freqWords, limit, accept) {
    const out = [];
    const seen = new Set();
    for (const w of freqWords.slice(0, limit)) {
      if (!seen.has(w) && !BLOCKLIST.has(w) && accept(w)) {
        seen.add(w);
        out.push(w);
      }
    }
    return out;
  }

  async function loadEnglish(len) {
    const [dictTxt, freqTxt] = await Promise.all([fetchText(SOURCES.enDict), fetchText(SOURCES.enFreq)]);
    const dict = new Set(lines(dictTxt).map(w => w.toLowerCase()));
    const re = pattern(len);
    const valid = [...dict].filter(w => re.test(w));
    // Keine Plural- und Vergangenheitsformen als Lösung
    const inflected = w =>
      (w.endsWith('s') && (dict.has(w.slice(0, -1)) || (w.endsWith('es') && dict.has(w.slice(0, -2)))
        || (w.endsWith('ies') && dict.has(w.slice(0, -3) + 'y'))))
      || (w.endsWith('ed') && (dict.has(w.slice(0, -2)) || dict.has(w.slice(0, -1))
        || (w.endsWith('ied') && dict.has(w.slice(0, -3) + 'y'))
        || (w[w.length - 3] === w[w.length - 4] && dict.has(w.slice(0, -3)))));
    const solutions = pickSolutions(firstColumn(freqTxt), FREQ_LIMIT.en,
      w => re.test(w) && dict.has(w) && !inflected(w) && !EN_BLOCKLIST.has(w));
    return { solutions, valid };
  }

  async function loadGerman(len) {
    const [dictTxt, freqTxt, enFreqTxt] = await Promise.all([
      fetchText(SOURCES.deDict), fetchText(SOURCES.deFreq), fetchText(SOURCES.enFreq),
    ]);
    const re = pattern(len);
    const valid = new Set();
    const nouns = new Set();     // Substantive der gewünschten Länge (groß geschrieben)
    const allNouns = new Set();  // alle Substantive, für den Genitiv-Filter
    const lower = new Set();     // klein geschriebene Einträge (Verben, Adjektive …)
    for (const w of lines(dictTxt)) {
      const low = w.toLowerCase();
      const isNoun = /^[A-ZÄÖÜ]/.test(w);
      if (isNoun) allNouns.add(low); else lower.add(low);
      if (!re.test(low)) continue;
      valid.add(low);
      if (isNoun) nouns.add(low);
    }
    // Genitiv- und s-Formen (z. B. "zuges" von "Zug") nicht als Lösung verwenden
    const inflected = w => (w.endsWith('es') && allNouns.has(w.slice(0, -2)))
      || (w.endsWith('s') && allNouns.has(w.slice(0, -1)))
      // Dativ Plural (z. B. "nägeln" von "Nägel")
      || (len === 6 && w.endsWith('n') && /(er|el)$/.test(w.slice(0, -1)) && allNouns.has(w.slice(0, -1)));
    // Englische Wörter ("queen", "office") ausschließen, außer freigegebene deutsche;
    // bei 6 Buchstaben auch substantivierte Verben/Adjektive ("lieben", "besten")
    const english = new Set(firstColumn(enFreqTxt).slice(0, EN_SHARED_LIMIT));
    const solutions = pickSolutions(firstColumn(freqTxt), FREQ_LIMIT.de, w =>
      nouns.has(w) && !DE_BLOCKLIST.has(w) && !inflected(w)
      && (!english.has(w) || DE_SHARED_OK.has(w))
      && (len === 5 || !lower.has(w)));
    return { solutions, valid: [...valid] };
  }

  function loadFresh(lang, len) {
    if (lang === 'en') return loadEnglish(len);
    return loadGerman(len);
  }

  function readCache(key) {
    try {
      const data = JSON.parse(localStorage.getItem(CACHE_PREFIX + key));
      if (data && Array.isArray(data.solutions) && data.solutions.length) return data;
    } catch (_) { /* defekter Cache wird ignoriert */ }
    return null;
  }

  function writeCache(key, data) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ ...data, ts: Date.now() }));
    } catch (_) { /* Speicher voll: dann eben ohne Cache */ }
  }

  /**
   * Liefert { solutions: string[], valid: Set|null, source: 'online'|'cache'|'fallback' }.
   * valid === null bedeutet: keine Eingabeprüfung möglich.
   */
  async function load(lang, len) {
    const key = lang + len;
    const cached = readCache(key);
    if (cached && Date.now() - (cached.ts || 0) < CACHE_MAX_AGE) {
      return { solutions: cached.solutions, valid: new Set(cached.valid), source: 'cache' };
    }
    try {
      const data = await loadFresh(lang, len);
      if (!data.solutions.length) throw new Error('empty list');
      writeCache(key, data);
      return { solutions: data.solutions, valid: new Set(data.valid), source: 'online' };
    } catch (err) {
      console.warn('Ratne: loading word list failed', err);
      if (cached) return { solutions: cached.solutions, valid: new Set(cached.valid), source: 'cache' };
      return { solutions: FALLBACK[key], valid: null, source: 'fallback' };
    }
  }

  const random = list => list[Math.floor(Math.random() * list.length)];

  return { load, random };
})();
