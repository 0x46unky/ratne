# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Ratne vN“), als Git-Tag
im Repository und im Namen der zugehörigen SQL-Datei (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v10** | Eigene Meldungen bei Sieg und ungültiger Eingabe | – |
| **v9** | Neuer Name **Ratne**, eigene Farben (Türkis/Pink), eigene englische Wortauswahl (ENABLE + Häufigkeit), Datenschutzhinweis; bisherige Daten im Browser werden übernommen | – |
| **v8** | Durchschnittlich gebrauchte Versuche (nur Siege) in Kopfzeile und Bestenliste | `v8_avg_guesses.sql` |
| **v7** | Wortlänge 5 oder 6 Buchstaben; Statistik, Bestenliste und Spiel je Sprache und Länge | `v7_word_length.sql` |
| **v6** | „Neues Spiel“ aktualisiert die Statistik in der Kopfzeile | – |
| **v5** | Laufendes Spiel geräteübergreifend, Ergebnisse bucht der Server; Versionsnummer gegen Browser-Cache, Anzeige des Abgleich-Status | `v5_shared_game.sql` |
| **v4** | Felder drehen halb so schnell um, Spielende erst nach der Animation | – |
| **v3** | Statistik und Bestenliste getrennt nach Sprache | `v3_per_language.sql` |
| **v2** | Spielername, gemeinsame Bestenliste (Supabase), lila Design | `schema.sql` (Grundlage) |
| **v1** | Grundspiel Englisch/Deutsch, Statistik im Browser | – |

v1 bis v8 erschienen unter dem früheren Projektnamen.

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag `vN` setzen und hochladen (`git push --follow-tags`).
