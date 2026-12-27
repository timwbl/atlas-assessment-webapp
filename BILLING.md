# ATLAS Semesterzugang

ATLAS+ kostet einmalig **CHF 5.– pro Semester**. Der Server schaltet den Zugang erst nach bestätigter Zahlung frei. Der Kauf verlängert sich nicht automatisch.

| Kauf | Verkaufszeitraum, Schweizer Zeit | Zugang bis und mit |
| --- | --- | --- |
| Herbstsemester | 1. August bis 31. Januar | 31. Januar |
| Frühjahrssemester | 1. Februar bis 31. Juli | 31. August |

Der Frühjahrszugang gilt im August parallel zum neu buchbaren Herbstsemester. Wer im August noch einen gültigen Frühjahrszugang hat, erhält keine Zahlungsaufforderung. Das Ende eines Semesterzugangs wird um Mitternacht in Europe/Zurich berechnet.

Close Circle und Administrator:innen haben mit ihrem bestehenden ATLAS-Konto kostenlosen Zugang. Der Server prüft den Status aus Supabase, auch beim direkten Checkout-Aufruf. Mitgliedschaften und Tastendaten aus dem Browser erteilen keine Zugriffsrechte. Die separate Altfragen-Freigabe bleibt massgeblich.

## Test vorbereiten

- Lokale Tests mit separaten Testschlüsseln durchführen. Für die Vorschau vor dem Stichtag im Testmodus `ATLAS_PLUS_PREVIEW=true` und `NEXT_PUBLIC_ATLAS_PLUS_PREVIEW=true` setzen. Beide in Produktion weglassen.
- `supabase/semester-billing.sql` und `supabase/plus-grants.sql` in einer separaten Testdatenbank mit dem ATLAS-Schema ausführen.
- Ein lokales oder zugangsgeschütztes Test-Deployment mit `ATLAS_BILLING_MODE=test` einrichten. `ATLAS_BILLING_ORIGIN` ist die HTTPS-Adresse dieses Deployments oder `http://localhost:3000` lokal. `STRIPE_SECRET_KEY` und `STRIPE_WEBHOOK_SECRET` aus Stripe Test sowie den serverseitigen Supabase-Schlüssel hinterlegen. Der Preis von 5 CHF wird im Testmodus ohne separate Price-ID eingebaut.
- Die Event-Zieladresse lautet `/api/billing/webhook` und muss im Stripe-Dashboard zum gewählten Test- oder Live-Modus passen. Ereignisse `checkout.session.completed`, `checkout.session.async_payment_succeeded` und `charge.refunded` abonnieren. Lokal geht das auch mit Stripe CLI über `stripe listen --forward-to localhost:3000/api/billing/webhook`.
- `npm run billing:test` und `npm run membership:test` decken die Rollengrenzen, die August-Übergänge, Checkout, Signaturen und Rückerstattungen mit simulierten Schnittstellen ab. Ein echter Stripe-Testcheckout mit regulärem und mit Close-Circle-Konto prüft den gesamten Ablauf einschliesslich Rückkehr zur App.

## Geplanter Start am 1. Februar 2027 um 00.00 Uhr in Zürich

- Im Live-Modus werden der Verkauf und die Limits erst ab dem Stichtag gemeinsam aktiv. Vorher liefert `GET /api/plus` den Modus `off` und `scheduled` als Konfigurationsprüfung. Dies ersetzt keinen Zahlungstest.
- Die freigegebene Anbieteradresse steht nur in der Produktionsvariable `ATLAS_PUBLIC_CONTACT_ADDRESS`. Beide Rechtstexte und die Bestellseite zeigen sie öffentlich. Änderungen dort mit einem neuen Deployment veröffentlichen.
- Bei Änderungen der Bedingungen `TERMS_VERSION` und `LEGAL_DATE` in `lib/legal.ts` anpassen und den Text im zugehörigen Git-Stand archivieren. Der Server vergleicht die Bestellangaben mit dem aktuellen Angebot und speichert die bestätigte Version bei Stripe als Metadatum zur Session und Zahlung.
- Vor dem ersten Verkauf Preis, Laufzeit, Altfragen-Berechtigung, Anbieteridentität, Steuern und Rückerstattungen fachlich prüfen. Im Testmodus die Fehlerfälle durchspielen. Bei der später ausdrücklich freigegebenen Live-Prüfung den tatsächlichen Bestelleingang per E-Mail samt Anbieter, Leistung, Betrag und Enddatum kontrollieren. Falls der Stripe-Beleg dafür nicht ausreicht, die Bestellbestätigung separat versenden. Auch den Zugang nach verspäteter Bestätigung und nach Erstattung prüfen.
- Anbietervereinbarungen, konkreten Supabase-Standort, weitere Empfängerstaaten, Garantien und tatsächliche Löschfristen mit der Datenschutzerklärung abgleichen. Den Zugriff auf Bewertungen mit `supabase/review-privacy.sql` einschränken und mit zwei getrennten Konten prüfen. Beim Löschen eines Kontos zuvor die Pflichtbelege getrennt sichern.

## Betrieb

- `ATLAS_BILLING_MODE=live`, `ATLAS_BILLING_ORIGIN=https://atlas-app.ch`, die freigegebene Adresse, der Supabase-Serverschlüssel und die drei Stripe-Variablen für Live-Schlüssel, Einmalpreis und Webhook müssen gesetzt sein. Die Migration `supabase/semester-billing.sql` muss installiert sein.
- `ATLAS_PLUS_PAUSED=true` mit erneutem Deployment pausiert Verkauf und Limits gemeinsam. Webhooks für frühere Bestellungen bleiben aktiv. `NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL` ist kein Live-Schalter für ATLAS+ und bleibt für die bisherigen Download-Regeln auf `false`.
- Direkte Aufrufe und Zugang mit einem kostenlosen, einem zahlenden und einem Close-Circle-Konto im Testsystem prüfen. Die Freigabe für Altfragen separat prüfen.


## Freiwillige Unterstützung ab 5.1

Der Beitrag für die Nutzung von ATLAS ist einmalig und unabhängig vom Zugang. Der angemeldete Nutzer entscheidet über den Betrag ab CHF 0.50. Nur die Produktionsseite verwendet den Live-Schlüssel. `ATLAS_SUPPORT_ENABLED=false` stoppt neue Support-Checkouts unabhängig vom Semesterverkauf. Die E-Mail-Adresse kommt aus der bestätigten Anmeldung. Bei Stripe tragen Checkout und Zahlung den Verwendungszweck `atlas_support`. Weder der Rückkehrlink noch ein Stripe-Ereignis hierzu darf eine Semesterberechtigung ändern.

## ATLAS+ nach der Lernphase

Der Stichtag wird in `lib/semesterBilling.ts` geprüft. Die Tageskontingente gelten pro Konto und Schweizer Kalendertag, auch während der Sommerzeit.

- Gratis ist täglich eine frei gewählte Übungsrunde möglich. Im Tab «Trainieren» gibt es zusätzlich fünf Kurzrunden mit je fünf zufälligen Fragen aus dem gewählten Block.
- Das Angebot bleibt sichtbar. Geschützte Inhalte zeigen ein Schloss. Der Altfragen-Tab erfordert für reguläre Konten sowohl einen gültigen ATLAS+-Zugang als auch die individuelle Freigabe durch die Administration. Ein Kauf erteilt niemals automatisch eine Freigabe. Freiwillige Beiträge verleihen keine Rechte.
- Vor dem Start Server, Direktlinks, Downloads und lokale Caches auf dieselben Berechtigungen prüfen. Tageskontingente kontoweise in Schweizer Ortszeit zählen und eine Fortsetzung derselben Runde nicht nochmals verrechnen.

## Manuelle Freigaben

`profiles.atlas_plus_free` gewährt ATLAS+ bis zum Widerruf. Die Freigabe erzeugt keine
Bestellung und sperrt neue Semester-Checkouts für das Konto. Ein Widerruf löscht keine
Zahlung. Anschliessend gelten wieder die regulären Zugangsregeln. Eine separate
Altfragen-Freigabe bleibt erforderlich. Die Einrichtung ist in `README.md` beschrieben.

## Freiwilliger Weihnachtsvorverkauf für das FS 2027

Der Vorverkauf ist standardmässig ausgeschaltet. Die öffentliche Freigabe erfolgt separat. Das Angebot beginnt sofort nach der Einrichtung und Freigabe ab dem 23. Dezember 2026 um 22.23 Uhr und endet zum Jahreswechsel in Zürich. ATLAS berechnet die exklusive Obergrenze als 31. Dezember 2026 um 23.00 Uhr UTC. Der bestehende Verkauf für CHF 5.– und die bestehenden Tageskontingente bleiben an den 1. Februar 2027 gebunden.

### Voraussetzungen vor der Freigabe

1. In einer separaten Testumgebung die bestehende Profil- und Semesterstruktur prüfen. Nach `profile-membership.sql`, `semester-billing.sql` und `plus-grants.sql` die Migration `supabase/christmas-fs27.sql` einspielen. Die interne RPC ist nur für `service_role` freigegeben. Ein zweiter Durchlauf ist zulässig. Die Tabellen für Bestellungen und Einblendungen bleiben für das Frontend gesperrt.
2. Prüfen, dass `atlas_xmas27_changes` zur Publikation `supabase_realtime` gehört. Diese Tabelle meldet Kontoänderungen und den Ausverkauf. Eine eigene RLS-Regel begrenzt den Lesezugriff auf das eigene Konto und die anonyme Meldung für alle. Ohne Realtime dienen BroadcastChannel, Storage, erneuter Fokus und eine Statusabfrage nach 20 Sekunden als Rückfall. Verifizieren, dass ein zweites Konto ausschliesslich seine eigenen Änderungen und den Ausverkauf erhält.
3. In Stripe einen separaten aktiven Einmalpreis für 400 Rappen in CHF und eine Zahlungsartenkonfiguration für dieses Angebot einrichten. Karten und zugehörige Wallets mit direkter Bestätigung bevorzugen. Die Standardkonfiguration der Sandbox bietet weitere Zahlungsarten an. Keine Abos, Aktionscodes, nachträglichen Zuschläge oder automatische Währungsumrechnung. Den unveränderten Gesamtbetrag im Checkout kontrollieren. Der reguläre Preis bleibt in `STRIPE_SEMESTER_PRICE_ID`.
4. Für `/api/billing/webhook` die folgenden sechs Ereignisse im passenden Modus abonnieren. Vorhandene Abonnements beibehalten.

   - `checkout.session.completed`
   - `checkout.session.expired`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `payment_intent.succeeded`
   - `charge.refunded`

5. Den eingeschränkten Schlüssel serverseitig für Checkout-Sessions einschliesslich Lesen und Schliessen, Preis- und Zahlungsartenkonfiguration, lesenden Zugriff auf PaymentIntents und Charges sowie Rückzahlungen einrichten. Webhook-Geheimnis je Umgebung trennen. Die freigegebene Anbieteradresse, die aktualisierten Nutzungsbedingungen und den Datenschutztext vor dem Verkauf prüfen.
6. In Netlify die vorhandenen Variablen für Supabase, `ATLAS_BILLING_MODE`, `ATLAS_BILLING_ORIGIN`, `ATLAS_PUBLIC_CONTACT_ADDRESS`, `STRIPE_SECRET_KEY` und `STRIPE_WEBHOOK_SECRET` prüfen. Für das Sonderangebot `STRIPE_XMAS_FS27_PRICE_ID` und `STRIPE_XMAS_FS27_PMC` mit den bestätigten IDs der jeweiligen Umgebung setzen. Keine Sandbox-ID für Produktion verwenden. Die Vorschau- und Paywall-Schalter bleiben unverändert.
7. `npm run christmas:test`, `npm run billing:test`, `npm run membership:test`, `npm run typecheck` und `npm run build` ausführen. Das erste Skript verwendet die echte Migration in PGlite mit einer isolierten Uhr, simulierte Stripe-Antworten und Komponententests. Die Requests starten parallel. PGlite arbeitet intern mit einer Datenbankverbindung. Den letzten freien Platz zusätzlich mit getrennten PostgreSQL-Verbindungen in der Testumgebung prüfen.
8. In der Sandbox mit zwei Browsern und einem mobilen Gerät prüfen, dass der Weihnachtsgruss Vorrang hat, der Countdown keine Inhalte überdeckt und der Kauf in allen Tabs verschwindet. Testkauf mit signiertem Webhook, Abbruch, vollumfänglicher Rückzahlung, verspäteter Zustellung und den Admin-Zahlen abgleichen. Dem produktiven Endpunkt dürfen keine Sandbox-Ereignisse zugestellt werden.
9. Die geplante Netlify-Funktion `christmas-close` auf Zeitplan, Laufzeit und Fehler prüfen. Sie läuft in UTC minütlich vom 23. bis 31. Dezember, einschliesslich der ersten Stunde des neuen Schweizer Jahres. Die Funktion ist nur im Aktionszeitraum und während dieser Nachlaufstunde tätig. In Vorschau-Deployments muss sie separat mit Testdaten aufgerufen werden. Der Datenbank- und API-Stopp um Mitternacht funktioniert unabhängig vom Scheduler.
10. Erst nach ausdrücklicher Freigabe `ATLAS_XMAS_FS27_ENABLED=true` setzen und veröffentlichen. Zur Pause des Angebots nur diesen Schalter deaktivieren. Webhooks und Abgleich für bereits begonnene Zahlungen weiterlaufen lassen. Offene Sitzungen im Stripe-Dashboard kontrollieren.

### Verhalten im Betrieb

- Das Profiljahr muss mit den zentral gespeicherten Studienangaben übereinstimmen. Für das FS sind aktuell Jahr 1 und 2 freigeschaltet. ATLAS führt selbst deklarierte Studienjahre. Bei einer späteren Freischaltung von Jahr 3 die fachliche Entscheidung und beide Prüfungen in SQL und UI gemeinsam aktualisieren.
- Der Countdown bleibt nach der dritten automatischen Einblendung manuell nutzbar. Jede automatische Einblendung verlangt eine 30 Sekunden gültige, exklusive Reservierung. Erst die Sichtbestätigung speichert den Schweizer Tag. Zwischen Gerät und Server kann bei einem abrupten Verbindungsabbruch die Bestätigung verloren gehen. Eine ausgefallene Bestätigung wird einmal wiederholt.
- Eine Bestellung hält einen von insgesamt 50 Plätzen. Bestehende Verkäufe zählen mit. Für die Umstellung zuerst prüfen, dass in beiden Modi keine Platznummer über 50 existiert. Dann `supabase/christmas-fs27.sql` und `supabase/editorial-operations.sql` aktualisieren. Bei einer höheren Platznummer bricht die Änderung der Datenbankgrenze ohne Datenverlust ab. Für einen bestätigten Abbruch endet die Stripe-Session zuerst. Unklare Antworten halten die Reservierung aufrecht. Eine ungebundene Session wird nie an Nutzende ausgeliefert. Bei einer ausgebliebenen Zuordnung bleibt der Platz mindestens bis zum fest vorgegebenen Ablauf gesperrt.
- Stripe akzeptiert eine neue Checkout-Session erst ab 30 Minuten Laufzeit. Die normale Reservierung dauert bis zu 35 Minuten. In den letzten 32 Minuten vor Aktionsende übernimmt zusätzlich die geplante Funktion die Schliessung. Bei Verzögerung kann eine bereits ausgehändigte Zahlungsseite kurz weiter erreichbar sein. Ein nach dem Stichtag bestätigter Betrag führt zur automatischen Rückzahlung. Der signierte Zeitpunkt des erfolgreichen PaymentIntent entscheidet, falls erst nach Ende ein Zahlungseingang bekannt wird. Eine früher signierte, bereits bezahlte Session genügt ebenfalls.
- Bei verspätetem Webhook, fehlender Bestätigung oder einer ausstehenden Rückzahlung die Zustellungen in Stripe kontrollieren. Fehlgeschlagene Zustellungen nach Behebung erneut senden. Die internen Zustände `processing` und `reversing` gezielt nachverfolgen. Plätze bei unklarem Stripe-Status nie anhand der Uhr allein freigeben.
- `paid` gewährt ausschliesslich den üblichen FS2027-Zugang vom 1. Februar bis und mit 31. August. Eine vollständige Erstattung widerruft diesen Zugang. Eine Teilerstattung bleibt separat im Adminbericht sichtbar. Das Brutto enthält die ursprünglichen Verkäufe vor Erstattungen. Auch erstattete Verkäufe zählen dauerhaft gegen das Limit. Ein späteres Löschen des Kontos darf die Obergrenze ebenfalls nicht verändern.
- Nach Abschluss die nicht mehr benötigten Einblendungstage und technischen Änderungssignale gemäss freigegebenem Löschkonzept bereinigen. Bestellnachweise und die für Rückzahlungen benötigten Referenzen berücksichtigen.

Technische Referenzen sind die [Stripe-Sessionparameter](https://docs.stripe.com/api/checkout/sessions/create), [das vorzeitige Schliessen](https://docs.stripe.com/api/checkout/sessions/expire), [Stripe-Webhooks](https://docs.stripe.com/webhooks), [Supabase Realtime](https://supabase.com/docs/guides/realtime/postgres-changes) und [Netlify Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/).
