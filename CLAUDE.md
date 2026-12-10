# CLAUDE.md — NOW Consulting Webseite

Am Anfang jeder Session lesen. Danach `notizen/VORHABEN.md`: dort stehen
beschlossene Vorhaben, die noch gebaut werden (z. B. der Auge-Zoom in
Darkos Pupille) — Lukas fragen, ob eins davon jetzt dran ist.

## Grundlage

- Statische Seite auf dem NOW-Kern. Design-Regeln: `NOW-DESIGNSYSTEM.md` im
  Repo `lukasfilimon/now-landingpages`. **Die alten Regeln dieser Datei
  (Inter, JetBrains Mono, Knopf-Stile mit Großbuchstaben) gelten nicht mehr.**
- `kern.css`, `kern.js`, `mandala.js` nie hier ändern, nur aus
  `now-landingpages/kern/` kopieren.
- **Texte und Anordnung sind die der bisherigen Seite (Entscheidung Lukas,
  12.11.2026).** Neu ist nur das Design. Keine Texte umschreiben, kürzen
  oder "verbessern" und keine Sektionen umstellen, ohne dass Lukas es
  ausdrücklich will. Vorschläge vorher fragen, nie einfach umsetzen.
- Knöpfe: „Erstgespräch buchen“ (vorher „Klarheitsgespräch“, geändert von Lukas 13.11.2026, überall), im Schluss „Termin auswählen“, alle → `/termin/`.
- Termin: Calendly `calendly.com/jetzt/erstgespreach` („Kostenloses
  Erstgespräch“, seit 09.12.2026; vorher `klarheitsgespreach`). Steht in
  `werkzeuge/inhalte/termin.html` (Einbettung und Direkt-Link), danach
  `python3 werkzeuge/unterseiten.py`. Benennt Lukas den Termintyp in
  Calendly um, ändert sich meist auch die Adresse und die alte liefert 404:
  dann sofort hier nachziehen, sonst kann niemand buchen.
- Eigener Kalender auf /termin/ (live seit 10.12.2026, Lukas: "alle
  Verbesserungen direkt auf now-consulting.at"): `buchung.js` zeigt die freien Zeiten selbst, die
  Netlify-Funktionen `netlify/functions/termine.mjs` und `buchen.mjs`
  sprechen mit Calendly. Sie brauchen `CALENDLY_TOKEN` als Umgebungsvariable
  im jeweiligen Netlify-Projekt (traegt Lukas ein, nie in den Chat oder ins
  Repo; in `now-consulting` seit 10.12.2026 gesetzt, Rechte nur
  `event_types:read` und `scheduled_events:write`). Ohne Schluessel faellt
  /termin/ auf die Einbettung zurueck.
  Der Termintyp steht als API-Adresse in den Funktionen (bleibt bei einer
  Umbenennung gleich). `/termin/?demo` zeigt Beispielzeiten ohne Buchung.
- `main` ist an das Netlify-Projekt `now-consulting` gekoppelt: **jeder Push
  auf `main` geht sofort live.** Seit 14.11.2026 steht dort die neue Seite in
  der hellen Fassung B (Netlify baut sie mit `werkzeuge/variante.py hell`,
  siehe `netlify.toml`). Arbeiten auf einem Zweig. Auf `main` nur, wenn
  Lukas es sagt. **Ausnahme: Ist auf der Live-Seite etwas kaputt (z. B.
  toter Termin-Link, niemand kann buchen), die Korrektur sofort auf `main`
  hochladen, ohne zu fragen** („Immer sofort hochladen, wichtig“, Lukas,
  09.12.2026). Dann nur die Korrektur, auf dem aktuellen `main` aufgesetzt,
  nicht die übrigen Änderungen vom Zweig; danach live nachprüfen und Lukas
  Bescheid geben. Die Vorschau-Projekte `now-consulting-hell` und
  `now-consulting-neu` hat Lukas am 16.11.2026 geloescht: fuer eine Vorschau
  bei Bedarf ein neues Projekt anlegen und `_ausgabe/hell` dorthin
  ausliefern; loeschen tut Lukas selbst. Seit 07.12.2026 gibt es dafuer
  `now-consulting-vorschau` (now-consulting-vorschau.netlify.app): neue
  Staende dorthin ausliefern statt noch ein Projekt anzulegen.
- Kein `noindex` auf der Startseite und den Unterseiten (nur `/danke/`); jede
  Vorschau verweist per `canonical` auf now-consulting.at.
- Vor jedem Deploy `qa/pruefen.mjs`, `qa/ueberlauf.mjs`, `qa/kontrast.mjs`,
  nach Änderungen an Animationen auch `qa/fluessig.mjs` (siehe README).

## Eine Webseite: die helle (Entscheidung Lukas, 07.12.2026)

Die helle Fassung ist das neue Branding von NOW, es gibt nur noch sie.
Fassung C „Nacht mit Insel“ ist gestrichen (Lukas, 07.12.2026); die alten
Hero-Entwürfe A bis C liegen nur noch als Archiv in `entwurf-hero/` (nicht
öffentlich).
- **„hell“**: Creme/Elfenbein als Grundton, Schwarz nur als Bühne
  (Manifest, Kunde, Live Events, Abschluss, Footer), Gold nur als Akzent.
  Überschriften Geist eng gesetzt, Akzentwörter Instrument Serif kursiv.
  **Live auf now-consulting.at seit 14.11.2026.**

So ist es gebaut (der Variantenbau bleibt, auch wenn es nur eine gibt):
- `index.html` im Repo-Ordner ist die **eine Textquelle**. Texte nur dort
  ändern.
- `varianten/<name>/`: nur das, was die Variante anders macht (`hero.html`
  mit Platzhaltern, eigenes CSS/JS, Schriften).
- `python3 werkzeuge/variante.py hell` baut die ganze Webseite samt
  Unterseiten nach `_ausgabe/hell/` (nicht im Git). Ausliefern aus diesem
  Ordner, QA mit einem lokalen Server auf diesem Ordner.
- Welche Sektionen dunkle Bühnen sind, steht in `werkzeuge/variante.py`
  (`DUNKEL`).

## Inhaltliche Regeln (aus der alten Seite übernommen, gelten weiter)

- **Programme:** keine Programmnamen („Salesforce“, „Leadership Mastery“),
  sondern Phasen: Stabilisierungsphase, Skalierungsphase. Rahmen „Wir holen
  dich dort ab, wo du gerade stehst“, kein „Wähle deinen Pfad“, keine
  Selbst-Diagnose.
- **Cross-Sell** (Money Mind, Dubai Mastermind, Retreat) gehört in
  „Erfahrungen“, nie in Programme. Die Formate verlinken nicht auf alte
  Landingpages, der Knopf führt zum Erstgespräch.
- Abgrenzen: Darko-Sektion = Philosophie, „Wer ist unser Kunde“ =
  Avatar-Spiegel, sieben Schritte = Methodik, Programme = Angebots-Phasen.
- Ton: keine Marketing-Slogans, keine generischen Coaching-Phrasen, konkrete
  Pain-Points, Darkos und Lukas' eigene Vertriebssprache wo möglich.
- Bei Geschmacksfragen offen fragen und eine eigene These nennen, nicht
  vier Optionen zum Anklicken.

## Fehler, die nicht wieder passieren sollen

| Datum | Fehler | Wie vermieden |
|---|---|---|
| 12.11.2026 | Beim Zusammensetzen von `seite.css` ein `/*` ohne `*/` und ein leerer `@media`-Block: alles danach wurde ignoriert, die Seite sah unformatiert aus | Nach jedem Schnitt in CSS: Klammern und Kommentare zählen (Befehl in NOW-DESIGNSYSTEM.md, Abschnitt 12), dann Bildschirmfoto ansehen |
| 12.11.2026 | Beim Design-Upgrade auch Texte umgeschrieben und Sektionen umgestellt. Gewünscht war nur das Design. | Bei "schöner machen" / "neuer Stand": Texte und Reihenfolge 1:1 übernehmen. Inhaltliche Änderungen nur auf ausdrücklichen Wunsch. |
| 13.11.2026 | Manifest-Titel: Goldverlauf (`background-clip: text`) lag auf der Zeile UND auf jedem Wort; beim Hereinfahren zeichnete Chrome „Dein“ und „Kontostand“ übereinander | Verlauf nur auf einer Ebene. Einblendungen Bild für Bild prüfen (Screenshots im Abstand von 150 ms), nicht nur den Endzustand |
| 13.11.2026 | Ruckler: CSS-Filter und Masken auf drehenden Flächen, Glas-Unschärfe hinter undurchsichtigen Karten, Lichtrand über animierte Farb-Variable, 24 Vimeo-Player im Laufband | Vor jedem Deploy `qa/fluessig.mjs`; Regeln dazu in der README |
| 07.12.2026 | Trailer: das Vimeo-iframe war auf 124 % (Handy 148 %) vergrößert, um Vimeos „Unmute“-Hinweis zu verstecken; dadurch lag auch die Leiste (Pause, Spulen, Vollbild) außerhalb der Karte | Vergrößern nur im stummen Hintergrundmodus; sobald ein Video mit Ton läuft, 100 % und die Leiste im Bild prüfen (Rechner und Handy) |
| 07.12.2026 | Hände in „Wer ist unser Kunde“: `filter: drop-shadow` auf einem Bild mit `mask-image` wird an der Bildkante abgeschnitten, um jede Hand stand ein dunkleres Rechteck | Kein Schatten auf maskierten Bildern. Dunkle Bühnen mit verstärktem Kontrast ansehen (Pixelwerte × 6), dann sieht man solche Kanten |
| 07.12.2026 | Am iPhone ließ sich die Startseite seitlich wischen. Geschützt war sie nur per `overflow-x: clip` am html; Safari hält sich nicht daran, das Mandala hinter den 7 Schritten (1500 px, nur `contain: paint`) machte die Seite bis 945 px breit. Chrome-Tests sahen nichts | body, main und Footer schneiden zusätzlich waagrecht ab (`seite.css`). `qa/pruefen.mjs` Test 2s stellt Safari nach (html-clip und contain aus) und misst die Breite. Breite Deko immer in einer Sektion mit `overflow: clip` |
| 10.12.2026 | Eigener Kalender: verstecktes Honigtopf-Feld „Firma“ gegen Bots. Chrome füllte es beim automatischen Ausfüllen mit dem Firmennamen, die Funktion sagte „ok“ und buchte nichts. Lukas' Testbuchung kam nie an, Besucher hätten auf /danke/ gestanden ohne Termin | Kein verstecktes Eingabefeld (`qa/pruefen.mjs` 3h8b), eine Buchung nie still verwerfen. Nach jeder Änderung an der Buchung eine echte Testbuchung live machen und in Calendly nachsehen, dann absagen |
| 10.12.2026 | Vorwahl-Liste kannte nur +43, +49, +41. Das iPhone stellt beim automatischen Ausfüllen die Vorwahl links ein und setzt rechts nur die Nummer ein; bei Lukas' Dubai-Nummer (+971) fehlte das Land, +43 blieb stehen, gebucht worden wäre eine falsche Nummer | Liste hat alle Länder (libphonenumber), AT/DE/CH oben. `qa/pruefen.mjs` 3h12c2–c6 stellen Einfügen und getrenntes Ausfüllen nach |
