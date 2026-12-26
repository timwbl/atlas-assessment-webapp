# ATLAS · UX und Performance

## Ladezeiten in 6.2.0

Die Messbasis ist der veröffentlichte Stand `21e13b8` vom 25. Dezember 2026. Die Startanimation bleibt einmal pro Tab erhalten. Währenddessen darf ATLAS den passenden Semesterindex und in der Prüfungsphase die für das Konto verfügbare Prüfung laden. Ein Klick auf eine Vorlesung lädt die benötigten Daten parallel zum Seitenwechsel. Hover und Fokus lösen keinen Abruf aus.

Ein gemischter Score braucht die vollständigen Quellen. Für den Ring liest ATLAS über `/api/altfragen/kataloge?family=mc1&view=readiness` nur die Angaben zur Zuordnung, Anzahl und Kennungen der aktiven Fragen. Der Server prüft das Konto und die Freigabe vor jedem Zugriff. Ein bestätigter fehlender Zugang erlaubt einen Übungswert. Ein Zeitüberschritt, eine fehlgeschlagene Freigabeprüfung oder ein unvollständiger Index führt zu einer Wiederholungsmöglichkeit. Der letzte vollständige Wert bleibt dabei geschützt. Ein Wechsel von Konto, Berechtigung oder Semester entwertet ausstehende Antworten. Das Gewicht der Fragenarten und die Punkteberechnung bleiben gleich.

Der Server liest für eine gewählte Kurzrunde nur die betroffenen unveränderlichen Übungsdateien. Für Tagesrunden und Prüfungen berücksichtigt er ausserdem redaktionell geänderte und neue Zuordnungen. Bei jeder Anfrage gelten die aktuelle Veröffentlichung, geplante Zeitfenster und pausierte Fragen. Private Antworten und Berechtigungen gehören nicht in den Offline-Speicher.

### Vergleich wiederholen

Für die lokalen Tests die unten beschriebene Testumgebung mit dem vorherigen Stand auf Port 49380, dem Testdienst auf 49381 und der neuen Version auf 49382 verwenden. `UX_BASE` ist das gebaute Referenzverzeichnis, `UX_OUTPUT` das Ziel für die Messdaten. Die beiden Zeitmessungen nacheinander ohne parallele Builds ausführen.

```sh
node scripts/ux/worker.cjs
node scripts/ux/index-check.cjs
node scripts/ux/round-timing.cjs
for engine in "" "--webkit"; do
  node scripts/ux/readiness.cjs --after $engine
  node scripts/ux/loading.cjs --after $engine
  UX_RUNS=9 node scripts/ux/score-timing.cjs $engine
done
```

Der Browsertest misst den ersten sichtbaren Zahlenwert, den frisch berechneten Wert und das Ende der Ringbewegung getrennt. Er verwendet ein lokales Testkonto mit vorhandenem Verlauf, 185 synthetischen Altfragen und festen Antwortzeiten. Die Startanimation ist hier bereits gelaufen. `intro.cjs` prüft sie unabhängig. Die Zahlen aus diesen Versuchen beschreiben keine Live-Latenz.

## Ausgangsversion 6.0.0

Stand vom 25. Dezember 2026. Der Zweig `release/atlas-ux-600` übernimmt die Lernoberfläche aus `feature/atlas-ux-performance` auf die veröffentlichte Redaktion `ee7ad6e` (7.0.0). Die sichtbare Version 6.0.0 ist ausdrücklich gewünscht. Die Reihenfolge der Veröffentlichungen ergibt sich aus Commit und Netlify-ID. Ein späteres Deployment aus `main` kann diese Änderungen überschreiben, solange sie nur im Release-Zweig vorliegen.

## Was die Studierenden sehen

- Beim ersten Aufruf eines Tabs erscheint das originale ATLAS-Logo für 1,8 Sekunden. Admin mit EKG hat Vorrang, danach folgen Close Circle mit Herz oder Ring, ATLAS+ und Standard. Eine deckende Fläche bleibt von der Kontoabfrage bis zum Ausblenden der Wortmarke bestehen. Erst in den letzten 160 ms wird der Startbildschirm sichtbar. Die Daten laden währenddessen. Ein Tipp überspringt die Animation, ohne darunterliegende Aktionen auszulösen. Direkte Lernrunden, die Rückkehr vom Bezahlen und reduzierte Bewegung überspringen sie. Ist der Kontostatus nach 900 ms weiterhin unbekannt, bleibt die Oberfläche sichtbar und die Animation entfällt.
- Auf der Übersicht führt «Fortsetzen» bei einer offenen Runde zur gespeicherten Frage. Darunter stehen Suche und mehrere Einstiege mit der tatsächlichen Auswahl. Bei einem leeren Verlauf beginnen Studierende mit dem eigenen Semester. Prüfungstermin, Readiness und Berechnung bleiben erreichbar.
- Die Suche in den Übungen kennt Codes, Schreibvarianten, Doppelvorlesungen und Fachbegriffe. Block und Thema unterscheiden die beiden KV16. Der Ring um das Fachsymbol zeigt die Readiness des Blocks. Sein Zahlenwert und der Hinweis «Startwert» bleiben lesbar. Beim Tippen machen die Blöcke den Treffern Platz.
- Im Detail sind Umfang, Auswahl und Feedback getrennt. Prüfung, Training, offene Runde und Wiederholungen behalten ihre Bedeutung vom Einstieg bis zur Abgabe. Das Fehlerjournal verlinkt die betroffenen Fragen.
- Der Lernbereich nutzt gemeinsame Daten und kleinere Antworten. Lokale Sicherung und Cloud-Bestätigung haben getrennte Zustände. Die App erzwingt bei einer ungesicherten Runde kein Neuladen. Der Service Worker trennt den Cache des Releases von früheren Oberflächen. Die Datei `public/_headers` hält den Service Worker auf Netlify aktuell und lässt den Browser das öffentliche, versionierte Logo eine Stunde wiederverwenden. Lokale Lernstände und fremde Caches bleiben erhalten.

## Bedienung und Daten beim Öffnen

Die Kopfzeile und die mobile Navigation sind beim Scrollen deckend. Auf schmalen Anzeigen stehen Training und Prüfung untereinander, der Lernstand folgt direkt darunter. Auf breiten Anzeigen steht er daneben. Die Zusammenfassung führt bei einer hinterlegten Seitenzahl direkt dorthin. Escape schliesst in der Übungsansicht den aktiven Abschnitt und gibt den Fokus an dessen Überschrift zurück. Nach einem Seitenwechsel bekommt die Anzahl der Übungen den Fokus vor dem ersten Bild. Beim Zurückgehen bleiben Suchbegriff, Filter, Seite, vorherige Position und Übung erhalten.

Beim direkten Öffnen von Startseite, Übungen, Training, Fortschritt und Prüfungsübersicht lädt ATLAS die Semesterliste bereits während des Seitenaufbaus, sofern das Profil eindeutig ist. Nur eine aktive lokale Sitzung und eine bekannte Zuordnung aus dem Studienprogramm ermöglichen diesen Abruf. URL-Parameter, eine abweichende Tab-Auswahl, unklare Konten oder ein fehlendes Semester bleiben der regulären Auflösung vorbehalten. Die Antwort ist nur einmal und nur im selben Konto, Pfad und Semester nutzbar. Für Konten mit absichtlich ausgewählten mehreren Studienjahren bleibt die vollständige Liste erreichbar. EKP und zugriffsgeschützte Altfragen behalten ihre getrennten Prüfungen. Persönlicher Fortschritt, Authentifizierung und die bereits vorhandenen Kontofunktionen bleiben aktiv. In der Prüfungsphase beginnt der Abruf für die Readiness bereits vor dem Scrollen. Ausserhalb dieser Zeit lädt die Startseite den zusätzlichen Prüfungshinweis erst in der Nähe des sichtbaren Bereichs. Öffentliche Bewertungen warten weiterhin auf ihren Abschnitt. Beim Zurückscrollen bleiben die Bedienelemente erhalten.

Sichtbare Links, Mausbewegung und Tastaturfokus starten keinen Abruf eines Ziels. Nach einer tatsächlichen Wahl lädt ATLAS die Seite und deren Daten parallel. Für eine reguläre Vorlesung liefert `?view=menu` die Angaben zur Auswahl. Fragen und Erklärungen kommen erst beim Öffnen der Runde. Bei einer gespeicherten Runde startet die Wiederaufnahme direkt. In der Runde beginnt die Suche nach zugehörigen Unterlagen mit dem ersten Öffnen von «Modus und Optionen». Die Links im Fortschrittsverlauf und beim Verlassen des Quiz lösen erst mit der Auswahl eine Navigation aus. Versionierte und private Antworten werden weiterhin aktuell geprüft. Für öffentliche Sätze ohne Ausgabenkennung bleiben die Semester im lokalen Speicher voneinander und vom vollständigen Katalog getrennt.

`npm run prebuild` erstellt aus den mitgelieferten Dateien einen nicht öffentlichen Index unter `.atlas-build/`. Nur der integrierte Zweig enthält die Redaktionsanbindung. Er liest die aktuellen Freigaben bei jeder Anfrage, prüft Zeitfenster und Ausschlüsse und bestimmt nötigenfalls die geänderte Ausgabe neu. Für lokale Redaktionsdaten, den Entwicklungsserver oder einen fehlenden Index steht der vollständige Leseweg bereit. Die Versionsnummer der App entscheidet weder über Sichtbarkeit noch über die Ausgabe einer Lernrunde.

Beim ersten Anzeigen der Übersicht prüft das Weihnachtsangebot für berechtigte Studierende den Status einmal. Ein spät geladenes Bild löst über das erste Ereignis `pageshow` keine weitere Abfrage aus. Beim Wiederherstellen aus dem Vor-/Zurück-Cache aktualisiert ATLAS den Status weiterhin. Fokus, Sichtbarkeit, Kontowechsel und Kaufbestätigung behalten ihre bisherigen Auslöser. Der Test «spaetes-seitenende» in `scripts/ux/demand.cjs` prüft beide Fälle mit dem lokalen Kontodienst.

## Abgleich mit der Redaktion

Der Vergleich mit `ee7ad6e` ab `b3b8604` ergibt 24 gemeinsam geänderte Dateien. Bei 22 davon berühren sich dieselben oder benachbarte Zeilen. Der erste Abgleich hatte 23 Dateien und 17 manuell zusammengeführte Konflikte. Hinzu kommt die gemeinsame Zählroute. Der getrennte Worktree `release/atlas-ux-600` hält die Redaktion aus `ee7ad6e` und die angepasste Lernoberfläche zusammen. Adminseiten, Admin-APIs, Redaktionskomponenten, Redaktionsspeicher, Migrationen und Originalkataloge bleiben unverändert.

In `scripts/ux/compat.cjs` vergleicht Codex die Git-Stände lesend. Die Prüfung schliesst direkte Änderungen an Adminseiten, Admin-APIs, Admin-Komponenten, Redaktion, Migrationen und Originalkatalogen aus. 244 CSS-Regeln mit explizitem Admin- oder Redaktionsbezug blieben mitsamt Medienbedingungen und Reihenfolge gleich (220, 21 und 3 in den drei globalen Dateien). Geprüft sind zusätzlich zwölf Fälle mit markierten und gemischten Optionen sowie synthetische Versions- und K-prim-Fälle. Für die integrierte Fassung laufen zusätzlich die ursprünglichen Redaktions- und Aktivitätstests auf einer separaten lokalen Kopie. Ausschliesslich in der Testkopie sind die Loopback-Ports der Testskripte und des lokalen Speicheradapters auf 49400 bis 49402 umgelegt.

### Die 24 gemeinsamen Dateien

| Datei | Was beim Zusammenführen zu erhalten und zu prüfen ist |
| --- | --- |
| `app/api/assessments/[id]/route.ts` | Berechtigung, aktive Ausgabe und historische Auswahl aus 7.0.0 zuerst auflösen. Bei Mischrunden jede Quelle binden. Fehlende Ausgabe als Konflikt melden. Erst anschliessend die öffentliche Antwort aufbereiten und komprimieren. |
| `app/api/assessments/counts/route.ts` | Zähler aus der gleichen veröffentlichten Übersicht ableiten. Pausen, Zeitfenster, neue Sätze und ausgeblendete Sätze auch nach dem Build beachten. |
| `app/api/assessments/summaries/route.ts` | Nach dem Freigabeabgleich auf das angefragte Semester einschränken. Ungültige Semester ablehnen. Versionierte Antworten privat halten, auch für leere Semester. |
| `components/AssessmentDetailClient.tsx` | Beim vereinfachten Start optionale Angaben zur Ausgabe und angepassten Runde bis zum Quiz mitführen. |
| `components/CompletedAssessmentPdfExport.tsx` | Export für die konkrete abgeschlossene Ausgabe anfordern. Punkte, PDF-Abbildungen, Lösungen und Herkunft auf Übereinstimmung prüfen. |
| `components/FastQuizClient.tsx` | Bei Wiederholung und Fortsetzung gemischter Runden die Versionen der einzelnen Quellen mitgeben. |
| `components/QuestionRenderer.tsx` | Markierte Option über die stabile Original-ID bestimmen. Tastatur, Abwahl, K-prim, Erklärung und gesperrte Vorschau nach dem Mischen testen. |
| `components/QuizEngine.tsx` | Für die Abgabe nur eine Aktion und einen gespeicherten Versuch zulassen. Historische Ausgabe und Meldeziel mitführen. Vorschauen dürfen keinen Lernfortschritt oder Bericht erzeugen. |
| `components/QuizPageClient.tsx` | Historischen Abruf aus 7.0.0 in die gemeinsame Ladeansicht `StudyAssessment` einbinden. Vor Fortsetzung Konto, Ausgabe, Fragen, Position, Optionen und Antwort-IDs prüfen. |
| `components/ResultsPage.tsx` | Meldeziel der absolvierten Ausgabe verwenden. Sofortige Fehlerdurchsicht auch bei ausstehender Readiness erhalten. |
| `components/TrainingChoices.tsx` | Optionale Vorauswahl aus 7.0.0 erhalten. Fragenzahl am Pool begrenzen und Feedbackzeitpunkt vor dem Start zeigen. |
| `lib/altfragenAccess.ts` | Rollenregeln aus 7.0.0 übernehmen. Keine entfallenen Sonderrollen reaktivieren. Alte Anfrage oder Freigabe beim Kontowechsel verwerfen. |
| `lib/assessmentClient.ts` | Versionsanforderung und Zugriff vor dem Cache prüfen. Nur geeignete öffentliche Daten offline verwenden. Historische oder geschützte Antworten dürfen nicht in den allgemeinen Cache gelangen. |
| `lib/assessmentSummary.ts` | Versionskennung und Prüfstatus neben den kurzen Lernfeldern erhalten. Herkunft und Fachzuordnung dürfen beim Normalisieren alter Einträge nicht verloren gehen. |
| `lib/assessmentValidator.ts` | Strenge Prüfung von 7.0.0 vor der Konvertierung beibehalten. Vier ausdrücklich falsche K-prim-Aussagen einer versionierten Ausgabe von fehlenden Wahrheitswerten unterscheiden. Warnungen erhalten. |
| `lib/practicePool.ts` | Für jede ausgewählte Frage die Vorlesung und ihre Ausgabe speichern. Teilrunde und Gesamtbestand getrennt ausweisen. |
| `lib/serverAssessments.ts` | Den unveränderten Grundbestand über den Index lesen. Aktuelle Freigaben, Pausen, Zeitfenster und neue Sätze nachschlagen. Für Redaktionsvorschau und Prüfsummen die Originale erhalten. |
| `lib/sessionQuestions.ts` | Ursprüngliche Reihenfolge, deaktiviertes Mischen und stabile Options-IDs bei Wiederaufnahme respektieren. |
| `lib/summaryDownloads.ts` | Beide Aufrufformen `true` und `{ strict: true }` unterstützen. Ein Dienstfehler darf keine leere Bibliothek vortäuschen. |
| `lib/types.ts` | Optionale Ausgaben einzelner und gemischter Runden mit den Redaktionstypen abgleichen. Bestehende, unversionierte Verläufe weiterhin lesen. |
| `next.config.ts` | Den generierten Index in die Serverfunktionen aufnehmen. `ATLAS_EDITORIAL`, die geschützten JSON-Pfade sowie Schriften und Bilder für PDF-Exporte erhalten. |
| `package.json` | Die sichtbare 6.0.0 und das Skript `prebuild` für den serverseitigen Fragenindex übernehmen. Build, Abhängigkeiten und Prüfsuiten der Redaktion beibehalten. |
| `package-lock.json` | Hier nur die beiden Root-Versionsfelder. Lockfile auf Basis der integrierten Abhängigkeiten prüfen. |
| `VERSIONING.md` | Die lokale 6.0.0 von der bereits bestehenden Versionsgeschichte trennen. Produktive 7.0.0 und Freigabehistorie bewahren. |

### Indirekte Berührungen und Reihenfolge

1. **Datenverträge zuerst.** `contentVersion` pro Satz, `sourceVersions` für Mischrunden, `X-Atlas-Version` und `X-Atlas-Sources` sind von der sichtbaren App-Version unabhängig. Die Tests verwenden fiktive Versionswerte für simulierte Fehler und echte Revisionswerte aus dem lokalen Redaktionsspeicher für den integrierten Ablauf. Keine neue Ausgabe unter die alten Antworten legen. Eine fehlende Ausgabe, abgelaufene Sitzung und fehlende Freigabe getrennt behandeln.
2. **Meldungen und Bewertung.** `QuestionReports` und `lib/score.ts` sind unverändert. Die UX liefert über `reportTarget` den Bezug zur Originalfrage. Das Meldeformular und die serverseitige Zuordnung aus dem Redaktionsstand bleiben erhalten. In Vorschauen keine echten Meldungen absenden. Bestehende Rundenergebnisse mit gemischten Optionen und K-prim-Teilpunkten vergleichen.
3. **Bereitstellung.** Unter Next wird ein direkter Pfad wie `/assessments/<datei>.json` vor statischer Auslieferung zur gefilterten Route umgeschrieben. Bei aktiver Redaktion bleibt der Rohpfad wie bisher mit HTTP 404 gesperrt. Die bytegleichen Originaldateien liegen weiter im Repository. In einer isolierten Umgebung mit dem tatsächlichen Hosting-Adapter vor einer Freigabe nachweisen, dass weder CDN noch statische Auslieferung diese Regel umgehen. Bei Umgehung die Rohdateien aus der statischen Ausgabe ausschliessen und als reine Servereingabe verpacken.
4. **Gemeinsame Oberfläche.** Kopfzeile, Anmeldung, Zugriffsprüfung, Menüs, CSS-Vererbung, Navigation, Ladezustände und Service Worker betreffen auch angemeldete Admins. Den separaten Admin-Login, Studentenansicht, Rollenentzug, Redaktionsvorschau und Rückkehr zum Konto mit Redaktion aus und an prüfen. Die bestehende Prüfung des Admin-Kurzbefehls erwartet jetzt einen direkt nutzbaren Einstieg ohne blockierenden Dialog.
5. **Versionswechsel am Schluss.** Mit offenen Runden eine ältere, die gleiche und eine neuere gespeicherte App-Nummer simulieren. Cachewechsel, lokale Antwort, absichtlich fehlenden JavaScript-Baustein, spätere Synchronisation und aufrufbare Exportausgabe prüfen. Keine produktive Datenbank, echten Bestellungen oder E-Mails für diese Tests verwenden.

## Vorschau und Wiederholung

Die Vorschau ist auf diesen Worktree begrenzt. Sie benötigt Node 22, die installierten Lockfile-Abhängigkeiten und freie Ports auf 127.0.0.1. In diesem Verzeichnis keine produktive Umgebung hinterlegen. `node scripts/ux/local.cjs` kontrolliert den Branch, leere Ports und fehlende lokale Umgebungsdateien. Es baut mit ausschliesslich lokalen Testwerten, startet die drei Prozesse und beendet seine eigenen Kinder mit Ctrl+C. Falls die Vorschau bereits läuft, direkt die Links verwenden.

- [Übersicht mit zwei offenen Runden](http://127.0.0.1:49383/demo) · [Übungen](http://127.0.0.1:49383/demo?seite=suche) · [Ohne Verlauf](http://127.0.0.1:49383/demo?konto=leer) · [Aktuelles Testkonto](http://127.0.0.1:49383/)
- Jeder Aufruf von `/demo` setzt einen neuen fiktiven Kontokontext. Die Daten bestehen nur im Arbeitsspeicher und im lokalen Testprofil. Ein Wechsel zu einem realen Konto ist nicht Teil der Demo.
- 49380 ist die archivierte Referenz. 49381 ist der simulierte Dienst, 49382 die UX-App und 49383 der geschützte Zugang zur Vorschau. 49384 und 49385 stehen beim Profiling für die getrennten Profil-Builds zur Verfügung. Während der interaktiven Kontrolle dient 49385 der lokalen Demo des Zweitbuilds. Diese Betriebsarten getrennt nutzen. 49386 ist ein isolierter Zweitbuild für Vergleiche. SafariDriver auf 49387 und die kurzzeitig an die USB-Schnittstelle gebundene Testvorschau auf 49389 dienten ausschliesslich dem iPad. Der Browserzugang über 49383 ist nur auf dem Mac erreichbar.

### Prüfungen

Die Tests verwenden lokales Chrome und das zu Playwright passende WebKit. Für PDF-Prüfungen stehen Python mit pdfplumber und pypdfium2 bereit. Ausgaben liegen standardmässig in `../outputs/ATLAS-UX`. Zum Wiederholen ein neues `UX_OUTPUT` festlegen, damit die Abnahmedaten erhalten bleiben. Die Schalter `--after` und `--webkit` bezeichnen UX und WebKit. Ohne `--webkit` läuft Chrome.

```sh
export UX_OUTPUT="$(mktemp -d)"
export UX_BASE="../tmp/atlas-ux-lab/base"
npm run prebuild
node scripts/ux/index-check.cjs
node scripts/ux/regression.cjs
# Nur im separaten UX-Worktree ausführen
(cd ../atlas-ux-performance && UX_COMPARE=ee7ad6e node scripts/ux/compat.cjs)
for task in feedback:test preview:test progress:test client:test membership:test downloads:test billing:test christmas:test activity:test quality:test readiness:test catalog:test typecheck lint
do
  npm run "$task" || exit 1
done
node scripts/run-summary-link-tests.cjs

# Mit lokal laufender Vorschau
for suite in intro home blocks paths quiz workflows states secondary editions accessibility demand interaction demo
do
  node "scripts/ux/$suite.cjs" --after || exit 1
  node "scripts/ux/$suite.cjs" --after --webkit || exit 1
done
node scripts/ux/activity.cjs
node scripts/ux/activity.cjs --webkit
node scripts/ux/public.cjs --after
python3 scripts/ux/pdf.py
node scripts/ux/audit.cjs --after
```

### Vergleichsmessung

Eine frische Kopie aus `git archive b3b8604` mit ihren Lockfile-Abhängigkeiten unter `UX_BASE` verwenden. Für beide Stände die Testumgebung aus `scripts/ux/local.cjs` ohne zusätzliche Zugangsdaten übernehmen. Regulär mit `npm run build` bauen, die Referenz über `node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 49380` anbieten. Für React zwei separate Kopien mit `node node_modules/next/dist/bin/next build --profile` erstellen und auf 49384 bzw. 49385 starten. Die regulären Builds unverändert lassen. Für belastbare Vergleiche keine weiteren Browserläufe oder Buildprozesse gleichzeitig ausführen.

```sh
node scripts/ux/styles.cjs
node scripts/ux/audit.cjs
for phase in vorher nachher
do
  if [ "$phase" = nachher ]; then set -- --after; else set --; fi
  node scripts/ux/load.cjs "$@" || exit 1
  node scripts/ux/actions.cjs "$@" || exit 1
  node scripts/ux/store.cjs "$@" || exit 1
  node scripts/ux/profile.cjs "$@" || exit 1
  node scripts/ux/load.cjs "$@" --main-thread || exit 1
done
node scripts/ux/metrics.cjs
```

Die Profile haben einen Messaufschlag. Die Zeiten bis zur Aktion stammen aus den regulären Builds. Die separate zweite CPU-Reihe vermeidet negative Differenzen zwischen zwei Dokumenten. Das erzeugte `ATLAS-Messprotokoll.md` nennt Messpunkte, Stichproben und Ausreisser. Anfragen an echte Dienste, eine echte Bestellung, Änderungen an Produktivdaten sowie ein Test der zusammengeführten 7.0.0 gehören nicht zu diesem Lauf.
