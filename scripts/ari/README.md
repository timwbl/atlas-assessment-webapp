# ARI lokal prüfen

Der lokale Branch übernimmt die Versionsnummer seiner Integrationsbasis. Es gibt keinen öffentlichen Testzugang. Die Übungsdaten der Vorschau sind fiktiv.

## Konten

Die Mitgliedsroute prüft nach der Anmeldung die Auth-UUID anhand der beiden bestätigten SHA-256-Werte im Servermodul. Nur diese beiden Konten erhalten die Figur und den Schalter. Rolle, Akzentfarbe, Name und Profildaten erteilen keine Freigabe.

Ohne Konfiguration gilt der Pilotmodus. Nur `ATLAS_ARI_MODE=pilot` ist zulässig. Jeder andere Wert, auch `all`, sperrt ARI in diesem Release. Eine spätere allgemeine Freigabe erfordert eine bewusste Änderung im Servermodul.

Eine bewusste Wahl in `user_metadata.atlas_ari` hat Vorrang. Die Speicherung nutzt denselben Auth-Profil-Endpunkt wie die Studienwahl. Der getrennte Eintrag verhindert, dass ein früherer Studienentwurf den Schalter zurücksetzt. Das alte automatisch gesetzte `ariEnabled: false` zählt nicht als Wahl.

## Testablauf

Im Anwendungsverzeichnis unter Node 22 ausführen. Die Vorschau hat eigene Entwicklungsabhängigkeiten unter `scripts/ari`.

- `npm run ari:test` prüft unter anderem Mitgliedsentscheidung, Speicherausfälle, Kontowechsel, Platzierung, Gang und die Zustandswechsel mit einer steuerbaren Uhr.
- `npm ci --prefix scripts/ari` installiert die isolierten Testwerkzeuge.
- `npm run ari:dom` baut die Offline-Vorschau und prüft Direktstart, Zeigerabbruch, Tastatur, 20 Antworten, Auswertung und den automatischen Ablauf. Das simulierte DOM verwendet künstliche Rechtecke und Pointer Capture. Damit sind keine Aussagen über Browserlayout oder echte Touchgeräte möglich.
- `npm run ari:preview` erzeugt `.atlas-build/ari/ATLAS-ARI.html`. Mit «Ablauf zeigen» startet eine rund 31 Sekunden lange Tour. Dashboard, ARI, Einstellungen und Quiz verwenden die App-Komponenten. Navigation, Konten, Wartezeiten und Datenzugriff sind lokal ersetzt. Antworten werden ausschliesslich im Arbeitsspeicher gehalten.
- «Ballonflug» startet einen Flug in einer freien Landschaft. Ein weiterer Klick startet ihn mit einer anderen Farbe. Danach hüpft und läuft ARI selbstständig. Die Vorschau verkürzt Pausen und vergrössert ARI in der Landschaft auf grossen Bildschirmen.
- In der App beginnt der erste Ausflug nach 3 bis 6 Sekunden im Freilauf. ARI nutzt für Sprünge und Flüge nur freie Wege. Nach 8,5 bis 15 Sekunden Schlaf wacht er von selbst auf. Ein manuell gewählter Platz bleibt bis «Freilaufen» fixiert. Bei reduzierter Bewegung und im Training entfallen die Ausflüge.
- `node scripts/ari/poses.cjs` rendert Bewegungsphasen und alle Gesichtsausdrücke mit dem echten SVG und dem gleichen Bewegungsmodell. Die Bilddateien liegen unter `.atlas-build/ari/`.
- `npm run ari:browser` ist für eine reguläre Testsitzung oder CI vorgesehen. Der zentrale Browserstartschutz bleibt aktiv. In der eingeschränkten macOS-Sitzung keine Browser starten oder wiederholt versuchen.

Vor einer Veröffentlichung in der App mit verifizierten Testkonten zusätzlich Rotation und Zoom, die native Bildschirmtastatur, Kontowechsel während eines offenen Speichervorgangs, eine fortgesetzte Prüfung und die Lesbarkeit einer kompletten Runde am Gerät prüfen.
