# ATLAS-Übungsfragen

Prüfe bei neuen und fachlich überarbeiteten Übungsfragen den aktuellen ATLAS-Anki-Unterstapel derselben Vorlesung oder den letzten verfügbaren Export. Vergleiche Lernziel, konkrete Entscheidung und Lösungsweg, bei K-prim für jede Aussage. Zwei Aufgaben dürfen dasselbe Konzept vertiefen. Prüfe dabei unterschiedliche Mechanismusschritte, Befunde oder Anwendungen. Wiederhole den Abgleich vor der Freigabe, wenn Fragen und Karten gleichzeitig entstehen. Halte fest, wenn der passende Stapel für den Abgleich fehlt.

Der vollständige Fragenworkflow liegt im ATLAS-Projekt unter `../skills/atlas-uebungsfragen/SKILL.md`.

## Lokale Browsertests

ATLAS verwendet für Playwright `launchBrowser` aus `scripts/test-browser.cjs`. In der eingeschränkten macOS-Testsitzung können Chromium und WebKit bereits bei der Systemregistrierung abstürzen. Dort keine direkten Browserstarts oder automatischen Wiederholungen versuchen. `npm run loading:test` prüft die Ladekomponenten und den Startschutz ohne Browser. Echte Layouttests in einer regulären lokalen Testsitzung oder in CI ausführen und separat ausweisen.
