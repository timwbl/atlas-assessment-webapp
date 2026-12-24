# ATLAS Assessment WebApp

Separate read-only Assessment-WebApp für Mitstudierende.

## Abbildungen in Übungen

Im Frageneditor lassen sich pro Frage Bilddateien anhängen oder Bildadressen eintragen. Der Export speichert sie im optionalen Feld `images` der Frage. Jede Abbildung hat einen `src`, einen beschreibenden `alt` und optional eine sichtbare `caption`. Eingebettete JPG-, PNG- und WebP-Dateien bleiben im JSON. Verlinkte Bilder liegen auf ATLAS oder an einer HTTPS-Adresse. Quiz, Schnellquiz und Auswertung verwenden denselben Betrachter.


## Eigenschaften

- Keine KI-Generierung
- Kein PDF-Upload
- Accounts sind optional
- Ohne Login bleibt Fortschritt lokal im Browser
- Mit Supabase-Konfiguration kann Fortschritt freiwillig synchronisiert werden
- Assessments werden aus `public/assessments/*.json` geladen
- Zusammenfassungen können im eigenen Downloadbereich nach Semester und Block bereitgestellt werden
- Fortschritt bleibt lokal im Browser
- Admin-Modus mit Rollenprüfung, Nutzerverwaltung und JSON-Export

## Start

```bash
npm install
npm run dev
```

Dann `http://localhost:3000` öffnen.

## Assessments hinzufügen

Lege kompatible Assessment-JSONs in:

```text
public/assessments/
```

Die App listet JSON-Dateien automatisch über die lokale Next.js Route `/api/assessments`.

## Admin-Modus

Wer mit einem bestätigten Supabase-Admin-Konto angemeldet ist, erreicht das Menü über den roten Button **Admin** rechts in der Kopfzeile. Auf dem Handy steht der Button neben dem Profil. Der Tastaturzugang `Ctrl + Alt + A` bleibt erhalten.

Für lokale Installationen `.env.local.example` nach `.env.local` kopieren und `ADMIN_SESSION_SECRET` serverseitig konfigurieren. Bei Bedarf `ATLAS_ADMIN_PASSWORD` für den ergänzenden Passwortzugang setzen. Die App nach Änderungen neu starten. Die personenbezogenen Ansichten setzen immer die Datenbankrolle `admin` voraus. Der lokale Passwortzugang allein reicht dafür nicht.

Für den Dateiexport im Editor `Export Assessment JSON` verwenden. Geschützte Inhalte bleiben ausserhalb des öffentlichen Verzeichnisses.

## Zusammenfassungen / Downloads

Der Tab `Zusammenfassungen` zeigt Block-Zusammenfassungen nach `HS2025` und `FS2026`. Im Admin-Modus kannst du Dateien hochladen, bearbeiten, löschen und einem Semester plus Block zuordnen.

Ohne Supabase werden Uploads lokal im Browser gespeichert. Für eine öffentlich geteilte Netlify-Seite solltest du Supabase konfigurieren und das aktuelle `supabase/schema.sql` ausführen. Dann speichert die App Dateien bis 300 MB in einem öffentlichen Supabase-Storage-Bucket `summary-downloads` und nur die Metadaten in der Tabelle `summary_downloads`. Grosse Dateien werden automatisch in kleine Storage-Teile zerlegt und beim Download wieder zusammengesetzt, damit das Bucket-Limit nicht mehr blockiert.

Unter `/downloads/anki` sind veröffentlichte Anki-Pakete auch für Gäste verfügbar. ATLAS schlägt Stapel für das gewählte Fachsemester und die Prüfungsauswahl vor. Mit «Alle Stapel» lässt sich das gesamte Angebot öffnen. Supabase-Admins veröffentlichen oder ersetzen .apkg-Dateien unter «Dateien verwalten → Anki-Stapel». Pakete nutzen denselben Bucket und dieselbe Metadatentabelle wie die übrigen Unterlagen.

Beim Speichern wird `Copyright: Tim Weibel` verpflichtend in den App-Metadaten hinterlegt und im Downloadbereich angezeigt.

## Block-Empfehlungen

Im Admin-Modus kannst du für jeden Semester-Block eine interne MC-Fragen-Bewertung von 1 bis 10 und einen kurzen Kommentar speichern. Mit Supabase werden diese Empfehlungen zentral in `assessment_block_recommendations` gespeichert und nur im Admin-Bereich angezeigt.

## Altfragen

Im 2. Semester gibt es einen geschützten Assessment-Block `Altfragen` mit grauer Blockfarbe. Assessments erscheinen dort, wenn ihr JSON-Feld so gesetzt ist:

```json
{
  "block": "Altfragen"
}
```

Im Admin-Editor gibt es dafür den Button `Als Altfragen markieren`. Der Zugriff ist für Admins automatisch offen. Eingeloggte User können eine Freigabe mit Name und Studienjahr 1 bis 6 anfragen; du siehst diese Anfragen im Admin-Modus unter `Altfragen Zugriff` und kannst sie freigeben oder ablehnen.

Optional kannst du zusätzlich ein direktes Altfragen-Passwort setzen:

```text
NEXT_PUBLIC_ALTFRAGEN_PASSWORD=dein-altfragen-passwort
```

Führe das aktuelle `supabase/schema.sql` erneut im Supabase SQL Editor aus, damit `altfragen_access_requests` und die Zugriffspolicies vorhanden sind.

Neue Altfragen-Anfragen werden nach erfolgreichem Speichern serverseitig per Resend an die konfigurierte Admin-Adresse gemeldet. Der Mailversand ist bewusst vom Speichern entkoppelt: Ein Providerfehler verwirft keine Anfrage.

```text
ATLAS_ADMIN_EMAIL=deine-private-admin-adresse@example.com
ATLAS_APP_URL=https://atlas-app.ch
ATLAS_EMAIL_FROM="ATLAS <support@atlas-app.ch>"
RESEND_API_KEY=re_...
```

`ATLAS_EMAIL_FROM` muss bei Resend als Absender erlaubt sein. Der Link in der Mail führt ohne unsicheren Zugriffstoken zur bestehenden geschützten Adminübersicht.

Alternativ kann ATLAS direkt über iCloud Mail versenden. Sobald `SMTP_HOST`, `SMTP_USER` und `SMTP_PASSWORD` gesetzt sind, hat SMTP Vorrang vor Resend:

```text
ATLAS_ADMIN_EMAIL=deine-private-admin-adresse@example.com
ATLAS_APP_URL=https://atlas-app.ch
SMTP_HOST=smtp.mail.me.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=dein-icloud-login@example.com
SMTP_PASSWORD=dein-apple-app-spezifisches-passwort
SMTP_FROM="ATLAS <support@atlas-app.ch>"
```

`SMTP_USER` dient der Anmeldung bei iCloud. `SMTP_FROM` ist die verifizierte öffentliche Absenderadresse. `ATLAS_ADMIN_EMAIL` bestimmt, wer interne Benachrichtigungen erhält. Für `SMTP_PASSWORD` wird ein Apple-App-spezifisches Passwort verwendet.

Supabase Auth versendet Kontobestätigungen und Passwort-Resets separat. In `Authentication > Emails > SMTP Settings` den Absender `ATLAS` mit `support@atlas-app.ch` verwenden.

## User-Bewertungen

Angemeldete User können nach Abschluss eines Assessments 1 bis 5 Sterne und optional einen Kommentar abgeben. Bewertungen werden in `assessment_reviews` gespeichert. Kommentare sind standardmässig nicht freigegeben und erscheinen erst öffentlich, wenn du sie im Admin-Modus moderierst.

## Assessment PDF-Export

Eingeloggte User sehen in jeder Assessment-Karte einen kleinen `PDF`-Button. Darüber können sie getrennt ein Fragen-PDF und ein Lösungen-PDF herunterladen. Die API-Routen prüfen serverseitig die Supabase-Session und bei `Altfragen` zusätzlich die Freigabe:

- `GET /api/assessments/[id]/export/questions-pdf`
- `GET /api/assessments/[id]/export/solutions-pdf`

Die PDF-Erstellung läuft serverseitig mit `pdfkit`.

## Aktivität und Nutzerverwaltung

Unter **Admin → Nutzer:innen** liegen Übersicht, Live-Aktivität, Nutzungsverlauf und Nutzerverwaltung. Die bisherige Tabelle `online_presence` ist gesperrt. Die Messung startet erst mit der Aktivierung im Build und in der Datenbank. Sie gilt dann für alle angemeldeten Konten im Lernbereich. Admin- und Testkonten lassen sich in den Statistiken einblenden.

[Einrichtung, Kennzahlen, Datenschutz, Kosten und Tests](ACTIVITY.md)

## Optionaler Account-Sync

Die App funktioniert weiterhin komplett ohne Account. Wenn du Fortschritte zentral speichern willst:

1. Supabase-Projekt erstellen.
2. SQL aus `supabase/schema.sql` im Supabase SQL Editor ausführen.
3. In Supabase unter `Authentication` -> `Providers` -> `Email` die Option `Confirm email` ausschalten. Sonst blockiert Supabase neue Sessions weiterhin mit `Email not confirmed`.
4. Falls bereits Accounts erstellt wurden, einmalig `ATLAS_confirm_existing_supabase_users.sql` im Supabase SQL Editor ausführen oder folgendes SQL verwenden:

```sql
update auth.users
set
  email_confirmed_at = coalesce(email_confirmed_at, now()),
  updated_at = now()
where email_confirmed_at is null;
```
5. In `.env.local` und Netlify setzen:

```text
NEXT_PUBLIC_SUPABASE_URL=https://dein-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
NEXT_PUBLIC_SITE_URL=https://deine-netlify-seite.netlify.app
```

`NEXT_PUBLIC_SUPABASE_URL` muss die Project URL sein, nicht die API-Unterseite. Richtig ist also
`https://...supabase.co`, ohne `/auth/v1`, ohne `/rest/v1` und ohne Dashboard-Pfad.

In Supabase unter `Authentication` → `URL Configuration`:

- `Site URL`: deine Netlify-URL, z. B. `https://deine-netlify-seite.netlify.app`
- `Redirect URLs`: zusätzlich dieselbe URL und optional `https://deine-netlify-seite.netlify.app/**`

6. App neu starten oder neu deployen.
7. In der Library mit E-Mail und Passwort einen Account erstellen.
8. Deinen Account in Supabase einmalig zum Admin machen:

```sql
update public.profiles
set role = 'admin'
where email = 'deine-email@example.com';
```

Normale User können ohne Login weiter lernen. Mit Login wird ihr lokaler Fortschritt mit Supabase synchronisiert. Im Admin-Modus erscheint zusätzlich ein Cloud-Progress-Dashboard für synchronisierte Accounts.

### Externe Logins

ATLAS unterstützt Google über Supabase Auth. Google wird als Standard-Provider in Supabase aktiviert.

## Globaler Umbau-Modus

1. `supabase/maintenance-mode.sql` einmal im Supabase SQL Editor ausführen.
2. Danach kann der Status im Adminbereich unter `System` umgeschaltet werden.
3. Für einen Supabase-Admin-Account sind keine weiteren Secrets nötig.
4. Soll auch der lokale Passwort-Admin den Status ändern können, im selben Supabase-Projekt
   unter `Settings` → `API Keys` einen Secret Key (`sb_secret_…`) kopieren und in Netlify als
   `SUPABASE_SECRET_KEY` speichern. Nur den Wert einfügen, nicht `SUPABASE_SECRET_KEY=…`.

Der Status wird in `public.app_settings` gespeichert und bleibt dadurch über Reloads
und Deploys erhalten. `MAINTENANCE_MODE=true` bleibt als Notfall-Fallback verfügbar.

### ATLAS+ kostenlos freigeben (5.3)

In **Admin → Nutzer:innen** das Konto öffnen und unter **Zugang und Freigaben** den Schalter
**ATLAS+ kostenlos** setzen. Der Filter **Zugang → ATLAS+ kostenlos** zeigt diese Konten.
In Supabase lässt sich derselbe Wert unter **Table Editor → profiles → atlas_plus_free** bearbeiten.
Vor der Änderung die Konto-ID kontrollieren. Die Freigabe gilt bis zum Widerruf und bleibt
über Semesterwechsel erhalten. Bestehende Bestellungen, Close Circle, Wartungszugang
und die persönliche Altfragen-Freigabe bleiben unverändert.

Für bestehende Datenbanken zuerst `supabase/plus-grants.sql` und danach
`supabase/admin-insights.sql` ausführen. Das Profilfeld ist standardmässig ausgeschaltet.
Die Datenbank prüft Änderungen an diesem Feld auch bei direkten Profilanfragen.

### Studienjahr und Close Circle (4.1)

Für bestehende Datenbanken `supabase/profile-membership.sql` einmal im SQL Editor ausführen;
Neuinstallationen verwenden `supabase/schema.sql`. Die Migration übernimmt Studienjahre
aus den bestehenden Auth-Profilen und hält sie bei Profiländerungen synchron.

Unter **Admin → Nutzer:innen** lassen sich Personen nach Name/E-Mail/User-ID, Studienjahr,
Rolle, E-Mail-Bestätigung und Close Circle filtern. Die Liste liefert 25 Konten pro Seite.
Die Detailansicht zeigt Anmeldearten, Freigaben, Semesterbestellungen und den synchronisierten Lernfortschritt.

Für die Übersicht und Kontodetails `supabase/admin-insights.sql` nach den Migrationen
für Profile und Semesterbestellungen ausführen. Die Datenbankfunktionen erfordern ein
angemeldetes Supabase-Admin-Konto. Diese Rolle verwaltet weiterhin auch den Close Circle.
Danach `supabase/activity.sql` und `supabase/activity-reports.sql` in dieser Reihenfolge anwenden.
Die Aktivierung ist in [ACTIVITY.md](ACTIVITY.md) separat beschrieben.

Unter **Admin → Downloads → Downloadverlauf** können Admins nach Name, E-Mail,
Titel oder Dateiname suchen. **Admin → Nutzer:innen → Konto → Downloadverlauf**
zeigt die Abrufe einer Person. Beide Ansichten verwenden das gleiche Zeitfenster von
30 Tagen und zeigen Uhrzeiten für die Schweiz.

Für den Verlauf nach `schema.sql` und `semester-billing.sql` die Migration
`supabase/download-history.sql` ausführen. Der Auftrag `atlas-download-retention`
in Supabase Cron bereinigt abgelaufene Einträge stündlich. Eine Kontolöschung entfernt
zugehörige Einträge direkt. Die App meldet die Übergabe der vollständigen Datei an den
Browser. Gastabrufe, Testdownloads, Vorschauen und Altfragen-Dokumente bleiben ausgenommen.
Die Rückmeldung kann bei Netzproblemen fehlen und belegt keine lokale Speicherung.
`npm run downloads:test` prüft die entsprechenden Abläufe ohne echte Konten.

Close Circle (golden) und Admin (rot) werden neben dem ATLAS-Logo angezeigt. Beide erhalten
Zugang während des Wartungsmodus. Die Wartungsseite bietet dafür Passwort- und Google-Login.
Der Server prüft den Account und die aktuelle Mitgliedschaft bei jedem Wartungszugriff;
entzogene Mitgliedschaften verlieren den Zugang auch mit vorhandenem Cookie. Altfragenrechte
und E-Mail-Bestätigung bleiben unverändert.

### Redaktion von Fragen

Bei neuen und überarbeiteten Katalogen erhält jede Aufgabe eine belegte Kernbegründung. Jede falsche Option bei Typ A und jede der vier Kprim-Aussagen benötigt eine eigene fachliche Erklärung unter ihrer stabilen Options-ID. Buchstaben im Erklärungstext sind ungeeignet, weil ATLAS die Optionen mischt. Unvollständige Quellen und uneindeutige Schlüssel werden für neue Ausgaben zurückgestellt. Originalstamm und Optionen bleiben wortgetreu. Für abweichende Fassungen wird eine eigene Fragen-ID vergeben.

Vor der Veröffentlichung prüft `node scripts/check-answer-feedback.cjs DATEI.json` die Einzelbegründungen und Quellen. Der Build wendet diese Prüfung auf neue und geänderte Übungskataloge an. Die Prüfsummen in `scripts/legacy-question-files.json` gelten ausschliesslich für den unveränderten Altbestand. Die inhaltliche Freigabe bleibt ein separater Schritt.

Für das erste Studienjahr und die MC1-Erklärungen im zweiten Jahr prüft der geschützte Admin-Import die gemeinsame Ausgabe gegen die unveränderte MC1-Vorlage. Der Abgleich umfasst Fragentyp, Wortlaut, Antwort-IDs, Reihenfolge und Lösungsschlüssel. Geschützte Inhalte gehören weder ins öffentliche Verzeichnis noch ins Repository. Der Integrationstest kann mit zwei lokalen Dateien ausgeführt werden über `node scripts/mc1-altfragen-test.cjs MC1_ORIGINAL.json AUSGABE.json`.
