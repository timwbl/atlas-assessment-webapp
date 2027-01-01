# ATLAS 7.0.0 · Administration und Redaktion

## Im Alltag

Unter `/admin` öffnet «Nächsten Fall prüfen» die erste Frage der priorisierten Arbeitsliste. Meldungen, Hinweise, Original, Lösung und Quellen gehören zum selben Prüffall. Eine reine Notiz ändert den Katalog nicht. Der Editor speichert Entwürfe getrennt vom ausgelieferten Set. Die Freigabe prüft das ganze Set, zeigt zusätzliche Anforderungen an ältere Fragen und vergleicht die ausgelieferte Version mit dem freigegebenen Stand. Eine Wiederherstellung im Verlauf benötigt eine Begründung. Laufende Runden beziehen weiter die referenzierten Fassungen.

«Frageneinstellungen» zeigt vor einer Änderung die betroffenen Fragen, geerbten Werte und Ausnahmen. «System» zeigt die tatsächlich geladenen Quellen. Fehlende Messdaten bleiben als solche erkennbar. ⌘K bzw. Strg+K öffnet die Suche. Die Arbeitsliste speichert Auswahl und Position pro Sitzung. Frühere lokale Reviews lassen sich nach dem Vergleich mit dem aktuellen Serverstand übernehmen.

## Betrieb

- Die Produktionskonfiguration in `netlify.toml` setzt den Build-Schalter `ATLAS_EDITORIAL=1`. `next.config.ts` übernimmt diesen öffentlichen Schalter für Middleware und Serverfunktionen. Nach einer Änderung ist ein neuer Build erforderlich. Keine Zugangsschlüssel über diese Konfiguration veröffentlichen.
- Die Redaktion verlangt ein angemeldetes Admin-Konto mit geprüfter Rolle und gültiger signierter Admin-Sitzung. Die persönliche Altfragen-Freigabe, die Semesterberechtigung und der EKP-Selbsttest behalten getrennte Prüfungen. Statische JSON-Direktzugriffe auf Übungsdateien werden bei aktiver Redaktion gesperrt.
- Der private Netlify-Speicher `atlas-editorial` in `eu-central-1` enthält die aktive Zuordnung und referenzierte Versionen. Die erste Änderung legt den Stand bedingt an. Spätere Änderungen erfordern die zuletzt gelesene Versionskennung. Bei einem Konflikt den neuen Stand vergleichen. Den aktiven Verweis und die zugehörigen Daten immer zusammen sichern. Die Veröffentlichung einer App-Version verändert keine Fragen.
- Für die Datenbank zuerst bestehende Sicherung, Admin-Rollen, Aktivität, Lernfortschritt, Unterlagen, Empfehlungen und Bestelltabellen prüfen. Nach Freigabe zuerst `supabase/editorial.sql`, dann `supabase/editorial-operations.sql` einspielen. Die Statistik aggregiert vorhandene Ergebnisse und weist Quoten erst bei mindestens zehn verschiedenen Konten aus. Die zweite Migration legt vier private Tabellen mit RLS, zwei Trigger und eine Rollenprüfung für die neuen Betriebsfunktionen an.
- Die App kann vor der Datenbank freigegeben werden. In diesem Fall fehlen Antwortstatistik, Zuordnung von Kommentaren, Entscheidungsverlauf, Buchungsabgleich sowie Verlauf und Planung von Dateien und Empfehlungen. Nur bei einer explizit fehlenden Betriebsfunktion bleiben Altfragen-Entscheide über die bestehende Tabelle möglich. Sie prüfen Admin-Rolle, Sitzung, Zugriffsrichtlinien und Änderungszeit. Ein Berechtigungsfehler oder eine Zeitüberschreitung löst keinen zweiten Schreibversuch aus.
- Die Migration richtet keinen Zeitdienst ein. Fragefassungen werden beim Abruf anhand ihres Gültigkeitszeitraums ausgewählt. Erst der ausdrücklich bestätigte erste Zeitplan für Dateien oder Empfehlungen kann den Minutenlauf `atlas-editorial-minute` mit `select atlas_editorial.tick()` einrichten. Vor der Nutzung die Verfügbarkeit von pg_cron und die Zeitzone Europe/Zurich prüfen.
- Die Betriebsfunktion und der optionale Minutenlauf entfernen Entscheidungen, abgeschlossene Pläne und unreferenzierte Dateiversionen nach 30 Tagen. Bei älteren Einträgen im Regel-, Abschluss- und Setverlauf werden Name und Begründung beim nächsten Schreiben nach 90 Tagen ersetzt. Originaldateien, Entwürfe, Belege und referenzierte Fragefassungen bei Sicherung und Löschung gesondert berücksichtigen.

## Lokale Prüfung

Mit Node 22 und `npm ci` arbeiten. Für die Browserprüfungen Chromium und WebKit für Playwright bereitstellen. `npm run editorial:preview` startet die getrennte Vorschau mit Beispieldaten. `sh scripts/editorial/run-local.sh check` prüft den Start bis zum ersten Fall. Keine echten Umgebungsdateien oder Produktionsschlüssel in die Testkopie übernehmen.

Für die vollständige Integration in einer separaten Testkopie zuerst `sh scripts/editorial/run-local.sh build` ausführen. Dann in getrennten Terminals `sh scripts/editorial/run-local.sh db` und `sh scripts/editorial/run-local.sh app` starten. Die Dienste verwenden ausschliesslich die lokalen Ports 47961 und 47960. `sh scripts/editorial/run-local.sh verify` prüft Datenbank, API, Browser, Aktivität und Kataloge. Mit `OUT` lässt sich der Ausgabeordner wählen. Im freizugebenden Arbeitsverzeichnis alle regulären Testreihen, `npm run editorial:test` und den Produktionsbuild mit den vorgesehenen Schaltern ausführen.

Nach dem Deployment die sichtbare Version, Anmeldung, Zugriffsschutz, Katalogzahlen, gemeldeten Quellen, Auslieferung einer Übung und die unveränderten geschützten Kataloge prüfen. Schreibvorgänge mit Testkonten nur in der getrennten Umgebung erproben.

## Wiederherstellung

1. Bei einer einzelnen Frage im Verlauf die letzte freigegebene Fassung vergleichen, einen betroffenen Zeitplan prüfen und mit Grund wiederherstellen. Die Ausgabe in einer frischen Runde nachprüfen.
2. Vor einer Rücknahme des gesamten Moduls Änderungen anhalten, laufende Pläne geordnet beenden und den privaten Stand samt Fassungen, Dateien und Nachweisen sichern. Nur im privaten Speicher veröffentlichte Fassungen werden bei deaktivierter Redaktion ausgeblendet.
3. Den letzten passenden App-Stand wiederherstellen. Der Ausgangsstand dieser Version war 6.0.1 im Commit `b3b8604`. Falls die Migrationen aktiviert wurden und ebenfalls zurückgenommen werden sollen, zuerst `supabase/editorial-operations-rollback.sql`, danach `supabase/editorial-rollback.sql` verwenden. Bei laufenden Plänen stoppt der erste Rückweg. Die privaten Tabellen bleiben erhalten.
4. Anschliessend Anmeldung, Zugriffsschutz, Kataloge, Lernansicht und bestehende Versuche prüfen.

## J3 · Herbst 2026

Ab 6.10.0 beginnen 42 Vorlesungsübungen mit je fünf Grundlagenfragen. Die übrigen 70 Übungen bleiben bei 20 Fragen. `plugins/atlas-j3/introductions.json` verknüpft jedes ergänzte Set mit der geprüften Revision aus 6.9.0. Der Build prüft die Reihenfolge, die Verteilung auf drei Typ-A- und zwei Kprim-Fragen sowie die Übereinstimmung der nachfolgenden 20 Aufgaben mit der früheren Fassung. Bei gespeicherten Runden rekonstruiert der Server die frühere Fassung aus derselben Datei und prüft die angefragte Revision. Künftige Änderungen am Altbestand müssen daher die gespeicherten Fassungen erhalten.

Die 112 Ausgangsdateien liegen im privaten Speicher der ATLAS-Site. In Git stehen nur Dateinamen und SHA-256-Werte in `plugins/atlas-j3/files.json`. Der Produktionsbuild lädt die komprimierten Dateien mit dem Netlify-Build-Plugin aus dem Store `atlas-exercise-releases` in `eu-central-1`. Der Schlüssel ist jeweils `j3-hs26/<SHA-256 der JSON-Datei>.gz`. Das Plugin liest den Bestand und prüft die entpackten Bytes. Fehlende oder abweichende Dateien stoppen den Build. Die Dateien gelangen ausschliesslich in das Serverpaket. Die Redaktion wendet wie bisher aktive Fassungen, Pausen und Zugriffsregeln an.

Die Serverfunktion enthält die 112 privaten Dateien komprimiert mit der Endung `.json.gz`. Der Build vergleicht die Prüfsummen mit den entpackten JSON-Daten. Die Lernstände und Revisionskennungen bleiben so unabhängig von der Kompression. Lokal ist pro Set genau eine der beiden Formen `.json` oder `.json.gz` zulässig.

Ein öffentlicher Checkout kann ohne die Kursunterlagen gebaut werden. Für die lokale J3-Prüfung die freigegebenen Originaldateien unter `.atlas-build/j3-hs26/` hinterlegen und `ATLAS_PRIVATE_J3=1 npm run build` ausführen. Keine privaten Inhalte unter `public/` ablegen. Frühere Versionen im Speicher für einen Rückweg erhalten. Bei einer neuen Freigabe die Datei unter ihrem neuen Schlüssel ablegen, den Inhalt zurücklesen, die Prüfsumme in der Liste aktualisieren und die Abnahme wiederholen. Eine App-Veröffentlichung verändert den aktiven Redaktionsstand nicht.

## J3 · Altfragen eMC1

Am 1. Januar 2027 wurden für das dritte Studienjahr fünf geschützte Kataloge mit 272 Altfragen freigegeben. Der [Einstieg in ATLAS](https://atlas-app.ch/altfragen?year=year3&exam=eMC1) setzt die persönliche Altfragen-Freigabe voraus.

| Block | Typ A | KPRIM | Gesamt |
| --- | ---: | ---: | ---: |
| 1 · Pathologie | 78 | 19 | 97 |
| 2 · Störungen des Atemapparates | 37 | 13 | 50 |
| 3 · Herz, Kreislauf, Blut | 50 | 33 | 83 |
| 4 · Störungen der Homöostase durch die Niere | 21 | 9 | 30 |
| 5 · Klinische Epidemiologie | 12 | 0 | 12 |
| **Gesamt** | **198** | **74** | **272** |

Die fünf Kataloge der Familie `j3mc1` liegen in der geschützten Redaktion. Die Mischrunde greift auf dieselben Fragen zu. Für Ergänzungen die aktive Fassung und offene Entwürfe des jeweiligen Blocks vergleichen. Unveränderte Fragen und Optionen behalten ihre Kennungen. Quellenbelege bleiben im internen Freigabeverlauf.

Bei einer nötigen Rücknahme im Prüffall «Set archivieren» wählen und den Grund erfassen. Danach die Blockauswahl und eine neue Mischrunde prüfen. «Set wieder aktivieren» macht die freigegebene Fassung erneut verfügbar. Ein Rollback der App allein ändert den Katalogbestand nicht.
