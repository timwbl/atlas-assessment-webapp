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
