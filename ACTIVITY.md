# ATLAS · Aktivität und Nutzerverwaltung

Seit Version 6.0.0 enthält ATLAS eine Aktivitätsübersicht für die Administration. Bei einer Neuinstallation ist die Messung zunächst ausgeschaltet. Der tatsächliche Beginn steht im Dashboard unter «Messung und Datenstand». Die Messung setzt eine freigegebene App-Version und die Aktivierung in der Datenbank voraus.

## Orientierung

Der rote **Admin**-Button in der Kopfzeile öffnet `/admin`. Er erscheint, sobald der Server die Rolle `admin` bestätigt, auch auf dem Handy. Bei Admin-Konten entfällt «Unterstütze ATLAS». Die Admin-Sitzung und die Datenbankberechtigung werden separat geprüft. Im Quiz bleibt die Kopfzeile wie bisher reduziert.

| Bereich unter Nutzer:innen | Was sich dort prüfen lässt |
| --- | --- |
| **Übersicht** · `/admin#users` | Tages-, Wochen- und Spitzenwerte, Übungsstarts, Abschlüsse und Verteilung über die Woche. Den markierten Höchstwert öffnen, um die zu diesem Zeitpunkt aktiven Personen und Lernbereiche zu sehen. |
| **Live-Aktivität** · `/admin#users/live` | Aktuelle Präsenz, aktive Dauer der laufenden Sitzung, letzter bestätigter Kontakt und die jüngsten Lernereignisse. |
| **Nutzungsverlauf** · `/admin#users/history` | Entwicklung nach Tagen und Stunden, Kataloge, einzelne Runden, Fortsetzungen und Abschlussquote. |
| **Nutzerverwaltung** · `/admin#users/manage` | Kontosuche, Freigaben, Bestellungen, Downloads, Vorschau und Aktivität im Profil. Die Liste lässt sich auch nach letzter Aktivität, aktiven Tagen oder Starts sortieren. |

Im Diagramm einen Zeitpunkt antippen oder einen Zeitraum ziehen. Per Tastatur den Fokus mit Tab ins Diagramm bewegen, mit den Pfeiltasten wechseln, mit Umschalt erweitern und mit Eingabe öffnen. Auch die Stunden und Kalendertage im Profil dienen als Filter. Escape schliesst die jeweils oberste Ansicht.

### Was genau gezählt wird

- **Aktiv** ist ein angemeldetes Konto mit sichtbarer Lernseite und einer tatsächlichen Interaktion oder einem Lernereignis. Alleinige Anmeldung, Datensynchronisation, Einblenden und Wiederherstellen einer Runde reichen nicht. Die Seite verarbeitet lokal nur das Stattfinden einer Eingabe. Die aktive Seite meldet sich alle 30 Sekunden. Ausblenden beendet die Präsenz nach Möglichkeit sofort. Sie läuft spätestens 75 Sekunden nach der letzten Meldung oder fünf Minuten nach der letzten Interaktion aus, je nachdem, was zuerst eintritt.
- **Inaktiv** bedeutet, dass die gemessene Präsenz seit weniger als 15 Minuten beendet ist. **Zuletzt aktiv** zeigt die übrigen Personen mit Aktivität in den vergangenen 24 Stunden. Das Einzelprofil nutzt für die letzte Aktivität das verfügbare Messfenster. Die Live-Liste aktualisiert sich im Vordergrund alle 20 Sekunden, die Übersicht alle zwei Minuten. Das Alter der Anzeige kommt zur Meldefrist hinzu.
- **Geschätzte Zeit** summiert die vereinigten Intervalle eines Kontos über alle Tabs und Geräte. Lücken zählen nie zur Dauer. Ab 15 Minuten Abstand zwischen zwei Intervallen beginnt eine neue Sitzung. Mittelwert und Median beziehen sich auf die aktiven Anteile der Sitzungen im Filterzeitraum. «In Übungen» umfasst nur Anteile mit Rundenkennung. Eine Person kann gleichzeitig in mehreren Bereichen vorkommen. Die Gesamtzeit zählt sie einmal.
- **Gleichzeitigkeit** ergibt sich aus den Start- und Endpunkten der vereinigten Intervalle. Der Beginn zählt mit, das Ende ist exklusiv. Der Höchstwert zeigt den ersten Abschnitt mit dem höchsten Stand und gleicher Personengruppe. Die Kurve zeigt je nach Zeitraum das Maximum pro zehn Minuten, Stunde oder vier Stunden. Bei den drei Intervallen 18.00–18.10, 18.05–18.20 und 18.15–18.30 ergeben sich drei unterschiedliche Personen und höchstens zwei gleichzeitig.
- **Aktive Konten** zählen je einmal pro Zeitfenster. Tages-, Sieben- und Dreissigtageswerte enden am letzten gewählten Tag, heute zur Abfragezeit. «Jetzt aktiv» und die Live-Liste gelten immer für jetzt. Der Vergleich eines laufenden Zeitraums endet zur gleichen Ortszeit im Vorzeitraum. Zeiten werden als UTC-Zeitpunkte gespeichert, Kalender und Tagesgrenzen folgen `Europe/Zurich`.
- **Heatmap** zeigt je Wochentag und Stunde entweder aktive Personensekunden geteilt durch gemessene Sekunden oder den Mittelwert der eindeutigen Personen bzw. Starts pro erfasstem Tag. Tage ohne Treffer zählen als null. Die doppelte Herbststunde zählt als ein Kalendertag mit ihrer tatsächlichen Dauer. Die ausgefallene Frühlingsstunde trägt keinen Wert bei. Unvollständige Zellen sind markiert.
- **Regelmässig** bedeutet hier mindestens drei verschiedene aktive Kalendertage im gewählten Zeitraum. «Neu» zählt in diesem Zeitraum registrierte und aktive Konten. «Wiederkehrend» setzt zwei verschiedene aktive Tage innerhalb der verfügbaren Messung voraus, davon mindestens einen im gewählten Zeitraum. Beide Gruppen können sich überschneiden. Die Registrierungen beziehen sich auf heute noch bestehende Konten, bei Inhaltsfiltern auf die Gruppe mit entsprechender Aktivität. Das Studienjahr im Personenfilter kommt aus dem aktuellen Profil, das Inhaltssemester nach Möglichkeit aus dem Katalog.
- **Runden** bekommen beim Start eine ID, die mit der offenen Runde synchronisiert wird. Ein Neustart erhält eine neue ID. Tagesrunden verwenden die zugewiesene Kennung, einzelne Journalfragen den Verlaufseintrag im Browser. Ereignis-ID und Kombination aus Konto und Runde verhindern doppelte Starts und Abgaben. Eine Fortsetzung zählt erst nach Aktivität. Die Zahl der Abgaben bezieht sich auf den Abgabezeitpunkt. Die Quote teilt die inzwischen abgeschlossenen Runden einer Startgruppe durch alle Starts dieser Gruppe. Offene Runden bleiben im Nenner. Ein Sitzungsende bedeutet keinen Abbruch.
- **Messbeginn** begrenzt den Verlauf zusammen mit der rollenden Frist von 720 Stunden. Ein Strich oder eine leere Zeitspanne zeigt fehlende Messung, eine Null einen erfassten Zeitraum ohne Treffer. Einzelne Verbindungsabbrüche, abweichende Geräteuhren, ältere App-Versionen und blockierter Speicher können die tatsächliche Nutzung unterschätzen. Vor Messbeginn kann ein Profil bis zu acht zeitlich plausible Einträge aus synchronisierten Versuchen und offenen Runden zeigen. Diese begründen keine Präsenz, Dauer oder historischen Spitzen.

## Daten und Zugriff

Die Messung gilt nach der Aktivierung für **alle angemeldeten Konten** im Lernbereich. Es gibt keinen individuellen Einschalter. Admin- und markierte Testkonten sind in den Statistiken zunächst ausgeblendet. Über den Filter lassen sie sich einbeziehen. In der Kontoverwaltung sind sie immer erreichbar. Die dortigen Nutzungswerte übernehmen den Zeitraum und bleiben unabhängig von Inhaltsfiltern, damit auch Konten ohne Aktivität auffindbar bleiben.

`ActivityBridge` und `QuizEngine` arbeiten getrennt von der Antwortspeicherung. Ein Ausfall der Messung blockiert keine Abgabe. Bei aktivierter Messung können pro Client bis zu 96 ausstehende Lernereignisse mit Kontozuordnung lokal warten. Die Datenbank nimmt Meldungen maximal 24 Stunden rückwirkend und frühestens ab Messbeginn an. Der Browser bereinigt abgelaufene Einträge beim nächsten Abgleich. Heartbeats werden nie nachgesendet. Eine abweichende Aktivierungskennung verwirft alte Meldungen. Die Admin-Oberfläche, die Profilvorschau und die Editorvorschau erzeugen keine Lernereignisse.

Die Schreibfunktion `atlas_activity_record` bestimmt das Konto aus `auth.uid()`. Sie beschränkt Datenfelder, Grösse, Zeit und Reihenfolge der Meldungen und aktualisiert laufende Intervalle direkt. Sie speichert keine Rohfolge der Heartbeats. Erfasst werden Kontokennung, zufällige Seitenkennung, Zeitpunkte, Lernbereich und je nach Runde ID, Katalog/Titel, Format, Modus, Studienjahr, Semester, Block und Prüfung. Die Auswertung enthält weder ausgewählte Antworten noch Tastencodes, Texteingaben, Mausbewegungen oder Notizen. Die Daten stammen vom Client und sind kein Nachweis über Aufmerksamkeit oder Leistung.

Die Tabellen liegen im privaten Schema `atlas_activity` mit RLS und entzogenem direktem Zugriff. Dieses Schema darf nicht als API-Schema veröffentlicht werden. Die alte Tabelle `public.online_presence` wird für Clients gesperrt. Die geschützten Funktionen prüfen die Admin-Rolle in PostgreSQL. Das lokale Admin-Passwort allein gibt keine Nutzungsdaten frei. Die personenbezogenen Zugriffe protokollieren Zeitpunkt, Admin-Konto und Ansicht, bei Einzelaufrufen auch die Zielkennung. Die Listen liefern Seiten mit höchstens 25 Zeilen, die persönliche Timeline 20 Einträge. Die App lädt keine Gesamtliste der Ereignisse. [Supabase zu RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) und [Datenbankfunktionen](https://supabase.com/docs/guides/database/functions).

Die Grenze von 720 Stunden gilt bei der Abfrage. Der Löschauftrag bereinigt Aktivitätsdaten und Zugriffsprotokolle viertelstündlich und schneidet überlappende Intervalle ab. Die Datenbank entfernt zugehörige Daten bei Kontolöschung per Fremdschlüssel. Es gibt keine zusätzliche dauerhafte Statistik. Der separate Lernstand, Downloadverlauf und die bestehende Protokollierung der Profilvorschau behalten ihre eigenen Regeln.

### Prüfung der Verhältnismässigkeit

Für Auslastungsplanung und Produktentwicklung reichen die aggregierten Auswertungen. Die Zuordnung zu einer Person hilft bei konkreten Supportfällen, etwa bei einer nicht fortgesetzten Runde auf einem zweiten Gerät. Die namentliche Live-Liste und individuelle Tagesverläufe gehen weiter und lassen Rückschlüsse auf Gewohnheiten zu. Deshalb sollten nur die für den Betrieb zuständigen Personen Admin-Rechte erhalten. Die Auswertung dient weder der Benotung noch Entscheidungen über Zugänge. Die Begrenzung auf 30 Tage, der Verzicht auf Eingabeinhalte und die Protokollierung reduzieren dieses Risiko.

Vor dem Messbeginn müssen die [Datenschutzerklärung](app/datenschutz/page.tsx) und [Nutzungsbedingungen](app/nutzungsbedingungen/page.tsx) erreichbar sein. Auch bisherige Nutzer:innen sollen von der Änderung erfahren. Beim Betreiber bleiben die Prüfung des konkreten Einsatzes, der Empfänger, eines allfälligen Widerspruchs und der Frage, ob ein hohes Risiko eine Folgenabschätzung erfordert. Diese technische Einschätzung stellt keine behördliche Genehmigung dar. [EDÖB zur Informationspflicht](https://www.edoeb.admin.ch/de/informationspflicht), [zu Nutzungsprofilen](https://www.edoeb.admin.ch/de/aus-belanglosen-daten-koennen-persoenlichkeitsprofile-entstehen) und [zur Datenschutz-Folgenabschätzung](https://www.edoeb.admin.ch/de/datenschutz-folgenabschaetzung).

## Betrieb nach Freigabe

1. In der Zielumgebung die bestehende Version und ein geeignetes Backup prüfen. Voraussetzung sind PostgreSQL ab 14 mit Multiranges, Supabase Auth, `pg_cron` sowie die bestehenden Migrationen `schema.sql`, `profile-membership.sql`, `semester-billing.sql`, `plus-grants.sql` und `admin-insights.sql`. Vorhandene Tabellen bleiben bestehen. Die Testdaten aus `scripts/activity` gehören ausschliesslich in die isolierte lokale Testumgebung.
2. Zuerst [activity.sql](supabase/activity.sql), dann [activity-reports.sql](supabase/activity-reports.sql) mit der Migrationsrolle ausführen. Beide Dateien verwenden Transaktionen. Die erste Installation setzt `started_at` auf `null`. Wiederholungen setzen eine bestehende Konfiguration nicht zurück. Die zweite Migration kapselt die bisherige `atlas_admin_person`-Funktion mit der Zugriffsprotokollierung. Bei künftigen Änderungen an `admin-insights.sql` auch die gekapselte Projektion und zuletzt die öffentliche Funktion in `activity-reports.sql` berücksichtigen.
3. Den Auftrag `atlas-activity-retention` und seine Ausführung kontrollieren. Die lokale Datenbank prüft die Löschfunktion selbst, der Zeitplan muss auf dem Zielsystem laufen. [Supabase Cron](https://supabase.com/docs/guides/cron).
4. Die veröffentlichte Version gemäss [VERSIONING.md](VERSIONING.md) setzen. Die Anwendung mit `NEXT_PUBLIC_ATLAS_ACTIVITY=1` bauen und die aktualisierten Rechtstexte bereitstellen. Für Produktionsbuilds setzt [netlify.toml](netlify.toml) diesen öffentlichen Schalter. Lokale Builds und Vorschauen bleiben standardmässig ausgeschaltet. Die Steuerung der Erfassung liegt zusätzlich in der Datenbank. Mit einem Testkonto den Zugriffsschutz und die neue Navigation prüfen.
5. Erst nach Freigabe der Erfassung den Messbeginn in der Zielumgebung setzen. Danach mit einem gekennzeichneten Testkonto Start, Fortsetzung, Abgabe, Abmeldung und Rollenprüfung kontrollieren. Für diese Stichprobe im Filter die Testkonten einblenden.

```sql
-- Status und Zeitplan
select started_at, heartbeat, grace, idle, session_gap from atlas_activity.policy;
select jobname, schedule, active from cron.job where jobname = 'atlas-activity-retention';
select r.start_time, r.end_time, r.status, r.return_message
from cron.job_run_details r join cron.job j using (jobid)
where j.jobname = 'atlas-activity-retention' order by r.start_time desc limit 5;
```

```sql
-- Nur zur freigegebenen Erstaktivierung
update atlas_activity.policy
set deployment = gen_random_uuid(), started_at = clock_timestamp()
where singleton and started_at is null;
```

```sql
-- Separater Notstopp. Bewahrt den automatischen Löschlauf.
update atlas_activity.policy
set started_at = null, deployment = gen_random_uuid()
where singleton;
```

Beim Notstopp lehnt die Datenbank weitere Meldungen ab. Das Dashboard zeigt keine Aktivitätswerte mehr. In der nächsten App-Version zusätzlich in `netlify.toml` den Produktionsschalter `NEXT_PUBLIC_ATLAS_ACTIVITY` auf `0` setzen. Eine spätere Aktivierung eröffnet einen neuen Messzeitraum. Die Nutzerverwaltung und der Lernfortschritt bleiben unabhängig nutzbar. Änderungen an den Zeitgrenzen in `atlas_activity.policy` in Sekunden vornehmen und die Angaben im Datenschutztext nachführen.

## Aufwand und Kapazität

Die Erfassung nutzt die bestehende Supabase-Datenbank. Es gibt keinen zusätzlichen Analysedienst, keine Abrechnung pro Sitzungsereignis und keine eigene Serverfunktion pro Heartbeat. Die Mehrkosten können bei **0 CHF pro Monat** liegen, solange Datenbank, Datenübertragung und Rechenleistung im bestehenden Tarif Platz haben. Massgebend sind die aktuelle Auslastung des Projekts und der gebuchte Tarif.

| Synthetischer Testlauf | 320 Konten | 1’920 Konten |
| --- | ---: | ---: |
| Runden | 6’593 | 37’360 |
| Aktivitätsintervalle | 13’243 | 75’530 |
| Lernereignisse | 17’407 | 98’516 |
| Aktivitätstabellen mit Indizes | 14,1 MB | 77,9 MB |
| Wochenübersicht | 194 ms | 1’071 ms |
| Live-Liste | 55 ms | 333 ms |
| Einzelprofil | 23 ms | 84 ms |
| Monatsverlauf | 310 ms | 1’899 ms |

Einzelmessungen mit PGlite auf dem Entwicklungsgerät, ohne Netzwerk. Die beiden Testdatensätze enthalten unterschiedliche Verteilungen. Sie zeigen die Grössenordnung der Abfragen und der gespeicherten Tabellen. Bei echten Schreiblasten kommen insbesondere geänderte Zeilen, Datenbankprotokolle, Wartung und weitere Zugriffsprotokolle hinzu. Diese Messung ist keine Lastgarantie für das Zielsystem.

Bei 100 aktiven Browserstunden pro Tag ergeben sich rechnerisch etwa 360’000 periodische Meldungen in 30 Tagen, zusätzlich zu Konfiguration, Bereichswechseln, Ereignissen und Ausblendungen. Mehrere Geräte senden einzeln. Eine Stunde offene Live-Ansicht pro Tag ergibt bei 20 Sekunden Intervall rund 5’400 Aktualisierungen im Monat. Mit den unkomprimierten Antworten des kleinen Datensatzes von rund 8 kB wären das etwa 43 MB Nutzdaten. Eine täglich eine Stunde offene Übersicht mit jeweils rund 91 kB ergäbe weitere 82 MB. Protokollanteile, manuelle Abfragen und andere Funktionen sind separat zu berücksichtigen.

Supabase führt für Free 500 MB Datenbankgrösse und 5 GB ausgehenden Datenverkehr auf. Bei Pro sind 8 GB Speicherplatz pro Projekt und 250 GB ausgehender Datenverkehr enthalten. Darüber liegen die ausgewiesenen Sätze für zusätzlichen allgemeinen Datenbankspeicher bei 0.125 USD pro GB und Monat und für unzwischengespeicherten Datenverkehr bei 0.09 USD pro GB. Vor der Freigabe Tarif, tatsächliche Belegung und Rechenlast abgleichen. [Aktuelle Supabase-Preise](https://supabase.com/pricing).

## Lokale Prüfung

Node 22 und die Abhängigkeiten aus `package-lock.json` verwenden. `npm run activity:test` prüft den echten Messclient mit kontrollierter Zeit und beide SQL-Migrationen in PGlite. Auth, Grundtabellen und Cron-Aufruf sind lokal nachgebildet. Die Tests verwenden eine eigene leere Datenbank. Sie prüfen die SQL-Rollen, eine doppelte Installation, Mehrfachzustellungen, Inaktivität, überlappende Tabs, Netzunterbrüche, Tageswechsel, beide Zeitumstellungen, Filter, historische Einträge, Löschung und den Messstopp.

```sh
npm ci
npm run typecheck
npm run lint
npm run activity:test
node scripts/activity/fixture.cjs 1
node scripts/activity/fixture.cjs 6
```

Für die Oberflächentests in einer separaten Arbeitskopie ohne echte Umgebungsdateien mit installierten Playwright-Browsern einen lokalen Build starten. Playwright fängt alle Anfragen an die lokale Testadresse auf Port 47961 ab. Die Option für die Plus-Vorschau macht im Test auch die Tagesrunden erreichbar.

```sh
export NEXT_PUBLIC_ATLAS_ACTIVITY=1
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:47961
export NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture
export NEXT_PUBLIC_ATLAS_PLUS_PREVIEW=true
export ATLAS_ADMIN_PASSWORD=local-only-fixture
export ADMIN_SESSION_SECRET=atlas-local-integration-test
npm run build
npm run start -- --hostname 127.0.0.1 --port 47960
```

In einem zweiten Terminal die Tests im selben Projektverzeichnis ausführen.

```sh
npm run activity:browser
node scripts/activity/shortcut-browser.cjs --webkit
node scripts/activity/quiz-browser.cjs --webkit
node scripts/activity/browser.cjs --webkit
```

Die Screenshots landen in `../outputs/ATLAS-Activity` oder im Ordner aus `ACTIVITY_OUTPUT`. Geprüft werden unter anderem Rollenwechsel, der Admin-Button, die Navigation zu den Datenschutzhinweisen, der Abgleich auf einem zweiten Gerät, eine ausgefallene Erfassung während der Abgabe, der exakte Peak, die Filter, die Tastaturbedienung und die Scrollposition im Live-Verlauf. Ein absichtlich verweigerter Zugriff mit HTTP 403 muss die Anzeige leeren. Der Chromium-Durchlauf prüft zusätzlich die dargestellten Zustände mit axe. Die Bildschirmgrössen sind im Browser simuliert. Ein zusätzlicher Abgleich mit 7’200 unabhängigen Sekundenwerten prüft die Personenlisten, aktiven Zeiten und Spitzenwerte bei 108 überlappenden Intervallen.

Nach dem Test den lokalen Server beenden. Für den normalen Build in einer frischen Shell ohne die Testvariablen `npm run build` ausführen.
