# Gipfelblick

Web-App für Safari am iPhone, die Gipfelnamen live über das Kamerabild legt.

**Stand:** Schritt 1, Sensortest. Noch keine Gipfelnamen. Die Rechnung ist automatisch geprüft, am iPhone ist noch nichts getestet.

- `index.html`, `app.js`, `stil.css`: Sensortest-Seite
- `lage.js`: Blickrichtung aus den Sensorwinkeln
- `simulation.js`: künstliche Sensordaten, Aufruf mit `?sim`
- `test/`: automatische Tests, Start mit `npm test`
- `CHECKLISTE.md`: Ablauf für den Test im Freien

Es gibt keine fremden Bibliotheken und keinen Upload. Die Seite unterbindet Verbindungen zu anderen Servern.
Zum Ausprobieren am Rechner: `python3 -m http.server`, dann `http://localhost:8000/?sim` öffnen.

Kein Ersatz für Karte oder GPS-Track.
