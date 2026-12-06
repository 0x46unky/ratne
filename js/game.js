// Reine Spiellogik, ohne Zugriff auf die Oberfläche. Wortlänge = Länge der Lösung.
const MAX_GUESSES = 6;

/**
 * Bewertet einen Rateversuch. Ergebnis je Buchstabe: 'correct' | 'present' | 'absent'.
 * Doppelte Buchstaben: zuerst exakte Treffer vergeben, dann die übrigen
 * Vorkommen der Lösung als 'present' verteilen.
 */
function evaluateGuess(guess, solution) {
  const len = solution.length;
  const result = Array(len).fill('absent');
  const remaining = {};

  for (let i = 0; i < len; i++) {
    if (guess[i] === solution[i]) {
      result[i] = 'correct';
    } else {
      remaining[solution[i]] = (remaining[solution[i]] || 0) + 1;
    }
  }
  for (let i = 0; i < len; i++) {
    if (result[i] === 'correct') continue;
    const ch = guess[i];
    if (remaining[ch] > 0) {
      result[i] = 'present';
      remaining[ch]--;
    }
  }
  return result;
}

class Game {
  constructor(solution) {
    this.solution = solution;
    this.length = solution.length;
    this.guesses = [];      // [{ word, result }]
    this.current = '';
    this.status = 'playing'; // 'playing' | 'won' | 'lost'
  }

  get started() { return this.guesses.length > 0; }

  addLetter(ch) {
    if (this.status === 'playing' && this.current.length < this.length) this.current += ch;
  }

  removeLetter() {
    if (this.status === 'playing') this.current = this.current.slice(0, -1);
  }

  /** Gibt { ok, error?, result? } zurück. validSet === null schaltet die Prüfung ab. */
  submit(validSet) {
    if (this.status !== 'playing') return { ok: false };
    if (this.current.length < this.length) return { ok: false, error: 'notEnough' };
    if (validSet && !validSet.has(this.current) && this.current !== this.solution) {
      return { ok: false, error: 'notInList' };
    }
    const result = evaluateGuess(this.current, this.solution);
    this.guesses.push({ word: this.current, result });
    this.current = '';
    if (result.every(r => r === 'correct')) this.status = 'won';
    else if (this.guesses.length >= MAX_GUESSES) this.status = 'lost';
    return { ok: true, result };
  }
}
