# ATLAS Semesterzugang

Vorgesehen ist ein Zugang zum aktuellen Semester für **5 CHF** mit Stripe Checkout. Die Freischaltung erfolgt erst nach bestätigter Zahlung. Der Kauf wird jedes Semester neu ausgelöst und verlängert sich nicht automatisch.

| Kauf | Verkaufszeitraum, Schweizer Zeit | Zugang bis und mit |
| --- | --- | --- |
| Herbstsemester | 1. August bis 31. Januar | 31. Januar |
| Frühjahrssemester | 1. Februar bis 31. Juli | 31. August |

Der Frühjahrszugang gilt im August parallel zum neu buchbaren Herbstsemester. Wer im August noch einen gültigen Frühjahrszugang hat, erhält keine Zahlungsaufforderung. Das Ende eines Semesterzugangs wird um Mitternacht in Europe/Zurich berechnet.

Close Circle und Administrator:innen haben mit ihrem bestehenden ATLAS-Konto kostenlosen Zugang. Der Server prüft den Status aus Supabase, auch beim direkten Checkout-Aufruf. Mitgliedschaften und Tastendaten aus dem Browser erteilen keine Zugriffsrechte. Die separate Altfragen-Freigabe bleibt massgeblich.

## Test vorbereiten

- Produktionswerte bei `ATLAS_BILLING_MODE=off` und `NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL=false` belassen.
- `supabase/semester-billing.sql` in einer separaten Testdatenbank mit dem ATLAS-Schema ausführen.
- Ein lokales oder zugangsgeschütztes Test-Deployment mit `ATLAS_BILLING_MODE=test` einrichten. `ATLAS_BILLING_ORIGIN` ist die HTTPS-Adresse dieses Deployments oder `http://localhost:3000` lokal. `STRIPE_SECRET_KEY` und `STRIPE_WEBHOOK_SECRET` aus Stripe Test sowie den serverseitigen Supabase-Schlüssel hinterlegen. Der Preis von 5 CHF wird im Testmodus ohne separate Price-ID eingebaut.
- Die Event-Zieladresse lautet `/api/billing/webhook` und muss im Stripe-Dashboard zum gewählten Test- oder Live-Modus passen. Ereignisse `checkout.session.completed`, `checkout.session.async_payment_succeeded` und `charge.refunded` abonnieren. Lokal geht das auch mit Stripe CLI über `stripe listen --forward-to localhost:3000/api/billing/webhook`.
- `npm run billing:test` und `npm run membership:test` decken die Rollengrenzen, die August-Übergänge, Checkout, Signaturen und Rückerstattungen mit simulierten Schnittstellen ab. Ein echter Stripe-Testcheckout mit regulärem und mit Close-Circle-Konto prüft den gesamten Ablauf einschliesslich Rückkehr zur App.

## Vor dem Verkauf

- Der öffentliche Verkauf bleibt ausgeschaltet. Ohne freigegebene Kontaktadresse sind Live-Checkout und Bezahlschranke auch bei versehentlicher Aktivierung gesperrt. Webhooks für früher ausgelöste Bestellungen bleiben verarbeitbar.
- Erst nach Freigabe eine vollständige, zustellfähige Anbieteradresse als `ATLAS_PUBLIC_CONTACT_ADDRESS` eintragen. Diese Angabe erscheint öffentlich auf beiden Rechtstexten und vor dem Kauf. Sichtbarkeit und geltende Fassung auf allen drei Seiten prüfen. Keine Privatadresse ins Repository eintragen.
- Bei Änderungen der Bedingungen `TERMS_VERSION` und `LEGAL_DATE` in `lib/legal.ts` anpassen und den Text im zugehörigen Git-Stand archivieren. Der Server vergleicht die Bestellangaben mit dem aktuellen Angebot und speichert die bestätigte Version bei Stripe als Metadatum zur Session und Zahlung.
- Vor dem ersten Verkauf Preis, Laufzeit, Altfragen-Berechtigung, Anbieteridentität, Steuern und Rückerstattungen fachlich prüfen. Im Testmodus die Fehlerfälle durchspielen. Bei der später ausdrücklich freigegebenen Live-Prüfung den tatsächlichen Bestelleingang per E-Mail samt Anbieter, Leistung, Betrag und Enddatum kontrollieren. Falls der Stripe-Beleg dafür nicht ausreicht, die Bestellbestätigung separat versenden. Auch den Zugang nach verspäteter Bestätigung und nach Erstattung prüfen.
- Anbietervereinbarungen, konkreten Supabase-Standort, weitere Empfängerstaaten, Garantien und tatsächliche Löschfristen mit der Datenschutzerklärung abgleichen. Den Zugriff auf Bewertungen mit `supabase/review-privacy.sql` einschränken und mit zwei getrennten Konten prüfen. Beim Löschen eines Kontos zuvor die Pflichtbelege getrennt sichern.

## Bei einer späteren Aktivierung

Für eine interne Live-Prüfung den Produktiv-Checkout mit `ATLAS_BILLING_MODE=live` und `NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL=false` deployen. `ATLAS_BILLING_PREVIEW_USER_ID` enthält die Supabase-ID des regulären Testkontos. Für dieses Konto ist `/abo` nach der Anmeldung direkt erreichbar. Die Ankündigung zum Frühjahrssemester hat einen eigenen Schalter. `NEXT_PUBLIC_ATLAS_SEMESTER_NOTICE_FROM` bleibt bis zur Freigabe leer und erhält beim Start einen ISO-8601-Zeitpunkt.

1. Den ausführbaren SQL-Stand in Supabase einspielen. Die Migration legt private Zahlungsdaten und zusätzliche Leseprüfungen an. Ohne die Einstellung `semester_download_access` greifen die bisherigen Dateiberechtigungen.
2. In Stripe Live ein Produkt «ATLAS Semesterzugang» mit einem aktiven **Einmalpreis von CHF 5.00** erstellen und `STRIPE_SEMESTER_PRICE_ID` setzen. Live-Schlüssel und Webhook-Geheimnis in Netlify als serverseitige Werte speichern. `ATLAS_BILLING_ORIGIN=https://atlas-app.ch` verwenden. Checkout übernimmt das ATLAS-App-Symbol, Inter, den hellen Hintergrund und die blaue Hauptaktion aus der Session. Bei der Checkout-Vorschau Apple Pay und Kartenzahlung auf einem kompatiblen Gerät prüfen.
3. Die für den Semesterzugang vorgesehenen Dateien prüfen, insbesondere etwaige öffentlich verlinkte externe Dateien, bestehende öffentliche Deploys und ein allenfalls öffentliches Repository. Ein öffentlich veröffentlichter Inhalt lässt sich durch eine neue App-Bezahlschranke nicht nachträglich privat machen. Nur Inhalte mit geklärter Berechtigung für das kostenpflichtige Angebot einbeziehen.
4. Die Bezahlschranke mit `ATLAS_BILLING_MODE=live` und `NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL=true` deployen. Für Supabase-Downloads den Bucket `summary-downloads` im Storage-Dashboard auf **privat** stellen und folgende Einstellung setzen. Der Client erstellt dann für zugelassene Konten kurzlebige Downloadlinks.

   ```sql
   insert into public.app_settings (key, value, updated_at)
   values ('semester_download_access', '{"mode":"live"}'::jsonb, now())
   on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
   ```

5. App und direkte Assessment-/Storage-URLs mit einem Gast, einem regulären Konto ohne Kauf und einem Close-Circle-Konto prüfen. Einen Stripe-Testkauf in der separaten Testumgebung abschliessen, den Webhook bestätigen und eine vollständige Rückerstattung testen. Die App akzeptiert produktiv ausschliesslich Live-Zahlungen.

Bei einer Rücknahme zuerst die Bezahlschranke in Netlify ausschalten und die Supabase-Einstellung auf `{"mode":"off"}` zurücksetzen. Bei Bedarf den vorherigen Bucket-Status wiederherstellen. Stripe-Sitzungen können bis zu ihrem Ablauf offen bleiben. Müssen laufende Käufe gestoppt werden, die offenen Checkout-Sitzungen in Stripe ablaufen lassen.

## Freiwillige Unterstützung ab 5.1

Der Beitrag für die Nutzung von ATLAS ist einmalig und unabhängig vom Zugang. Der angemeldete Nutzer entscheidet über den Betrag ab CHF 0.50. Nur die Produktionsseite verwendet den Live-Schlüssel. `ATLAS_SUPPORT_ENABLED=false` stoppt neue Support-Checkouts unabhängig vom Semesterverkauf. Die E-Mail-Adresse kommt aus der bestätigten Anmeldung. Bei Stripe tragen Checkout und Zahlung den Verwendungszweck `atlas_support`. Weder der Rückkehrlink noch ein Stripe-Ereignis hierzu darf eine Semesterberechtigung ändern.

## ATLAS+ nach der Lernphase · Planung ohne Aktivierung

Erst nach der Lernphase gemeinsam mit der Preisfreigabe einführen. Vorher bleiben die vorhandenen Rechte bestehen. Das Zahlungsmodell und der Rhythmus sind vor der Aktivierung festzulegen.

- Gratis ist täglich eine frei gewählte Übungsrunde möglich. Im Tab «Trainieren» gibt es zusätzlich fünf Kurzrunden mit je fünf zufälligen Fragen aus dem gewählten Block.
- Das Angebot bleibt sichtbar. Geschützte Inhalte zeigen ein Schloss. Der Altfragen-Tab erfordert für reguläre Konten sowohl einen gültigen ATLAS+-Zugang als auch die individuelle Freigabe durch die Administration. Ein Kauf erteilt niemals automatisch eine Freigabe. Freiwillige Beiträge verleihen keine Rechte.
- Vor dem Start Server, Direktlinks, Downloads und lokale Caches auf dieselben Berechtigungen prüfen. Tageskontingente kontoweise in Schweizer Ortszeit zählen und eine Fortsetzung derselben Runde nicht nochmals verrechnen.
