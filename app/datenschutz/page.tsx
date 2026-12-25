import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Datenschutzerklärung · ATLAS",
  description: "Welche Daten ATLAS beim Lernen, beim Support und bei einem Semesterkauf bearbeitet und wie du deine Rechte ausübst."
};

export default function PrivacyPage() {
  return <LegalPage privacy title="Datenschutzerklärung"
    intro="ATLAS speichert deinen Lernstand im Konto und auf deinem Gerät. Hier erfährst du, wer welche Daten sieht, wie deine Empfehlungen entstehen und wie du Auskunft oder Löschung verlangst."
    sections={[
      {
        id: "konto", title: "Konto und Anmeldung",
        body: [
          "Die Lernfunktionen setzen ein persönliches Konto voraus. ATLAS bearbeitet deine Kontokennung, deinen Anzeigenamen, deine E-Mail-Adresse, die Anmeldeart, Sitzungsdaten und Zeitpunkte der Registrierung und Nutzung.",
          "Supabase verwaltet die Anmeldung per E-Mail und Passwort. Wählst du Google, erhält der Anmeldedienst von Google deine Kennung und freigegebene Profilangaben wie Name und E-Mail-Adresse. Google erfährt dabei, dass du dich bei ATLAS anmeldest.",
          "Studienjahr, Semester, Prüfungsauswahl, Einstellungen und bestätigte Hinweise steuern, was du siehst. Rollen und Freigaben bestimmen, welche Inhalte und Funktionen du aufrufen darfst."
        ]
      },
      {
        id: "lernen", title: "Antworten und Lernempfehlungen",
        body: [
          "ATLAS speichert für Übungen, Altfragen und Selbsttests unter anderem den Katalog, Fragen, Antworten, Markierungen, ausgeschlossene Optionen, Selbsteinschätzungen, Bearbeitungszeiten, Zwischenstände und Ergebnisse. Auch in Zufallsrunden werden Antworten der einzelnen Frage zugeordnet. So kannst du Versuche vergleichen und auf einem anderen Gerät weiterlernen.",
          "Sobald die täglichen Gratisrunden gelten, speichert ATLAS für die kontoweite Zählung eine aus deiner Kontokennung berechnete Kennung, den Schweizer Kalendertag, die gewählten Kataloge und Blöcke, Fragenkennungen sowie Start- und Abschlussstatus in Netlify Blobs in Deutschland. Das Tageskontingent wird beim nächsten Rundenstart an einem neuen Tag ersetzt. Der separate Lernverlauf bleibt im Konto.",
          "Aus deinen Antworten und den Zeitabständen leitet ATLAS ab, welche Fragen du wiederholen solltest. Für jede Fragenart gewichtet der Lernindikator den Anteil gefestigter Fragen mit 50 %, die Trefferquote der letzten bis zu 100 Antworten mit 30 % und die der auswertbaren Erstversuche mit 20 %. Die Skala reicht von 1 bis 100. Die Trefferquoten fliessen mit den ersten 20 verschiedenen Fragen pro Fragenart schrittweise ein, bei kleineren Katalogen bis zur verfügbaren Fragenzahl. Sind beide Fragenarten verfügbar, zählen Altprüfungsfragen zu 65 % und Übungsfragen (bei der EKP die Selbsttestfragen) zu 35 %. Andernfalls zählt allein die verfügbare Fragenart.",
          "Die Empfehlungen entscheiden weder über deinen Zugang noch über eine Prüfungszulassung. ATLAS übermittelt deine Ergebnisse nicht zur Benotung an die Universität."
        ]
      },
      {
        id: "aktivitaet", title: "Wer deine Lernaktivität sehen kann",
        body: [
          "Wenn du ATLAS angemeldet nutzt, erfasst ATLAS die Nutzung für alle Konten. Damit erkennt der Betreiber, wann besonders viele Personen gleichzeitig lernen, welche Angebote genutzt werden und wo Übungen offen bleiben. Die Auswertung dient der Kapazitätsplanung, der Verbesserung der Lernangebote und dem Support. Sie hat keinen Einfluss auf Noten, Prüfungszulassung oder Zugangsrechte.",
          "Berechtigte Administratoren können deinen Namen, dein Studienjahr, den aktuellen Lernbereich und die zuletzt bestätigte Aktivität in einer Live-Ansicht sehen. Sie können auch deinen Verlauf nach Tagen aufrufen. ATLAS protokolliert solche Zugriffe mit Zeitpunkt, Admin-Konto und Ansicht sowie bei einem Einzelaufruf mit dem aufgerufenen Konto. Andere Lernende erhalten keinen Zugriff.",
          "Dazu speichert ATLAS bei Supabase deine Kontokennung, eine zufällige Kennung pro geöffneter Seite, Zeitintervalle und Lernereignisse. Bei Übungen kommen Rundenkennung, Katalog, Studienjahr, Semester, Block, Prüfung und Modus hinzu, soweit zuordenbar. Beginn, Neustart, Fortsetzung und Abgabe werden getrennt erfasst. Eine offene Übung bleibt offen. Auch bereits gespeicherte Versuche können mit Start und Abgabe im Profil erscheinen.",
          "Die Anmeldung allein zählt nicht als Lernaktivität. Nach einer Interaktion oder einem Übungsstart sendet die sichtbare Seite in der Regel alle 30 Sekunden ein kurzes Lebenszeichen. Beim Ausblenden endet die Anzeige möglichst sofort. Ohne weitere Interaktion endet sie nach spätestens fünf Minuten, bei fehlender Verbindung normalerweise nach 75 Sekunden. Lernzeit und Sitzungsende sind Schätzungen. Für diese Auswertung speichert ATLAS keine Tasten, Mausbewegungen, Antwortinhalte oder Notizen und setzt keine externen Trackingdienste ein.",
          "Die persönlichen Aktivitätsdaten und Zugriffsprotokolle sind auf 30 Tage begrenzt. Ein Bereinigungslauf entfernt abgelaufene Einträge alle 15 Minuten. Bei einer Kontolöschung werden sie direkt entfernt. Noch nicht übermittelte Lernereignisse können lokal zwischengespeichert werden. Nach 24 Stunden werden sie nicht mehr berücksichtigt und beim nächsten Start bereinigt. Dein separat gespeicherter Lernfortschritt bleibt davon unberührt."
        ],
        links: [["Auskunft und Widerspruch", "#rechte"]]
      },
      {
        id: "geraet", title: "Was auf deinem Gerät bleibt",
        body: [
          "ATLAS nutzt Cookies, Browser- und Sitzungsspeicher sowie Zwischenspeicher für Anmeldung, Zugriffskontrolle, Einstellungen, Lernstand und schnelleres Laden. «Eingeloggt bleiben» hält die Anmeldung auch nach dem Schliessen des Browsers aufrecht. ATLAS setzt keine eigenen Werbetracker ein.",
          "Persönliche Notizen im Fehlerjournal bleiben in diesem Browser und sind dem Konto zugeordnet. Sie werden nicht mit dem Lernfortschritt synchronisiert. Abmelden allein entfernt nicht alle lokalen Daten.",
          "Auf gemeinsam benutzten Geräten solltest du dich abmelden und die Websitedaten löschen. Sichere vorher Notizen und noch nicht synchronisierte Änderungen. Heruntergeladene Dateien musst du separat löschen. Blockierst du notwendigen Speicher, können Anmeldung und Lernfunktionen ausfallen."
        ]
      },
      {
        id: "downloads", title: "Downloads von Unterlagen",
        body: [
          "Wenn du angemeldet bist und unter «Unterlagen» eine Zusammenfassung oder einen Anki-Stapel herunterlädst, erfasst ATLAS deine Kontokennung, die Dateikennung, den Titel, den Dateinamen, die Version und den Zeitpunkt. Erfasst wird die Übergabe der vollständigen Datei an den Browser. Ob du sie danach speicherst oder öffnest, erfährt ATLAS nicht.",
          "Nur berechtigte Administratoren können diese Abrufe deinem Namen und deiner E-Mail-Adresse zuordnen. Der Verlauf hilft ihnen, Rückfragen zu Dateiversionen und Probleme beim Bezug von Unterlagen zu klären. Gastdownloads werden keinem Konto zugeordnet.",
          "Der Verlauf liegt bei Supabase und ist 30 Tage einsehbar. Danach löscht ein stündlicher Bereinigungslauf die Einträge. Bei Löschung deines Kontos werden die zugehörigen Einträge direkt entfernt."
        ]
      },
      {
        id: "verwaltung", title: "Freigaben, Administration und Support",
        items: [
          "Berechtigte Administratoren können für Kontoverwaltung, Support und Qualitätssicherung Namen, E-Mail-Adresse, Anmeldeart, Aktivität, Studienjahr, Zugriffsrechte und Lernstatistiken einsehen. Dazu zählen Versuche und Ergebnisse einzelner Kataloge. Diese Ansicht ist anderen Lernenden nicht zugänglich.",
          "Zur Prüfung der Fragenqualität wertet ATLAS gespeicherte Antworten nach Aufgabe, Fassung und Lernmodus aus. Die Redaktion sieht zusammengefasste Werte erst ab zehn unterschiedlichen Konten mit vollständig beantworteter Aufgabe. Sie kann damit zum Beispiel erkennen, welche Antwort häufig verwechselt wird. Diese Auswertung ändert weder deine Bewertung noch deine Zugangsrechte.",
          "Für Support und Qualitätssicherung können berechtigte Administratoren deine Lernübersicht bis zu 15 Minuten lang schreibgeschützt ansehen. Die Vorschau zeigt deine synchronisierte Studienauswahl, das Design, Freigaben und zusammengefasste Lernwerte wie die Readiness. Einzelne Antworten und persönliche Notizen werden in der Vorschau nicht angezeigt. Dein Konto bleibt unverändert.",
          "Für jeden Aufruf protokolliert ATLAS die Kontokennungen der Administration und des aufgerufenen Profils sowie den Zeitpunkt in Netlify Blobs in Deutschland. Einträge, die älter als 30 Tage sind, werden beim nächsten Aufruf bereinigt. Du erhältst keine separate Benachrichtigung pro Aufruf.",
          "Bei Anfragen für Altfragen werden Kontodaten, Studienjahr und der Entscheid über die Freigabe bearbeitet. Bei aktiviertem Entscheidungsverlauf sieht die Redaktion die Begründungen zu früheren Entscheidungen während 30 Tagen. Die Administration kann darüber per E-Mail benachrichtigt werden. Dafür nutzt ATLAS je nach Konfiguration den eingerichteten Mailserver oder Resend (USA).",
          "Bei Bewertungen erhält die Administration auch deine Kontokennung, E-Mail-Adresse und deinen Anzeigenamen. Nach Freigabe werden Sterne und Kommentar anderen Lernenden angezeigt. Vermeide Angaben im Text, über die man dich oder andere erkennen kann.",
          "Bei einer Fragenmeldung speichern wir die betroffene Frage, den Meldegrund, deinen Text, Zeit und Bearbeitungsstand. Eine aus Konto und Frage berechnete Kennung ordnet weitere Meldungen zu. Die Meldung ist damit pseudonymisiert und kann deinem Konto zugeordnet werden.",
          "Beim Support per E-Mail erhalten wir deine Absenderadresse, den Inhalt und allfällige Anhänge. Bitte sende keine Passwörter, Kartendaten, echten Patientendaten oder vertraulichen Prüfungsunterlagen."
        ]
      },
      {
        id: "unterstuetzung", title: "Freiwillige Unterstützung",
        body: [
          "Wenn du ATLAS freiwillig unterstützt, prüft der Server deine Anmeldung und übermittelt den gewählten Betrag in CHF, den Verwendungszweck, eine technische Vorgangskennung und deine bestätigte Konto-E-Mail-Adresse an Stripe. Wir verwenden diese Angaben zur Zahlungsabwicklung, zur Vermeidung doppelter Anfragen und zum Versand des Belegs. Deine Lernantworten, Ergebnisse und Notizen werden dafür nicht übermittelt.",
          "Du gibst deine Zahlungsdaten auf der Seite von Stripe ein. Beim Zurückkehren prüft ATLAS die Zahlungsreferenz, den Betrag, die E-Mail-Adresse und den Status bei Stripe. Der Beitrag wird nicht als Semesterkauf in deinem Lernkonto gespeichert. Der Anbieter sieht die Zahlung in Stripe und verwendet die Belege zur Abrechnung und für Rückfragen. Für Zahlungsdienstleister und Aufbewahrung gelten auch die Angaben weiter unten.",
          "Für ein persönliches Dankeschön per E-Mail und im Profil kann der Anbieter deinen Namen, deine bestätigte E-Mail-Adresse und den Betrag verwenden. Nur du kannst die Nachricht in deinem Profil abrufen. Sobald ATLAS das Schliessen registriert, löscht es die Profilnachricht. Die Administration kann dir ein blaues Herz als Auszeichnung zuweisen und es auf Wunsch wieder entfernen. Den Status sehen nur du und die Administration. Deine Zugriffsrechte bleiben gleich."
        ],
        links: [["Freiwilliger Beitrag", "/nutzungsbedingungen#unterstuetzung"], ["Datenschutz bei Stripe", "https://stripe.com/ch/privacy"]]
      },
      {
        id: "zahlungen", title: "Daten bei einem Semesterkauf",
        body: [
          "Bei einem befristeten Vorverkauf speichert ATLAS für dein Konto die Tage der automatischen Einblendungen und eine kurzzeitige Sperre, damit sich Dialoge auf mehreren Geräten nicht wiederholen. Zur Begrenzung der Plätze speichern wir auch Reservierungen und deren Status.",
          "Dieser Abschnitt betrifft dich nur, wenn du einen angebotenen Bezahlvorgang nutzt. ATLAS prüft deine Zugangsrechte. Beim Wechsel zur Zahlungsseite erhält Stripe deine Kontokennung und E-Mail-Adresse, die Bestellkennung, Semester, Betrag und die bestätigte Fassung der Nutzungsbedingungen. Lernantworten und Notizen gehören nicht dazu.",
          "Auf der Zahlungsseite bearbeitet Stripe Zahlungs-, Geräte- und Verbindungsdaten zur Abwicklung und Betrugsprävention. Je nach Zahlungsart sind Banken, Kartennetzwerke und beispielsweise Apple Pay beteiligt. Vollständige Kartennummer und Kartenprüfcode gibst du nicht bei ATLAS ein.",
          "ATLAS verarbeitet Bestell- und Zahlungsreferenzen, Zeitangaben, Semester, Test- oder Echtbetrieb sowie Zahlungs- und Erstattungsstatus. Damit ordnen wir den Zugang zu, verhindern Doppelkäufe, bearbeiten Rückfragen und erfüllen allfällige Buchführungspflichten. Stripe kann für eigene gesetzliche Pflichten und Betrugsprävention selbst verantwortlich sein."
        ],
        links: [["Bedingungen für den Semesterzugang", "/nutzungsbedingungen#semesterzugang"], ["Datenschutz bei Stripe", "https://stripe.com/ch/privacy"]]
      },
      {
        id: "ausland", title: "Dienstleister und Daten im Ausland",
        body: [
          "ATLAS wird von der Schweiz aus betrieben. Auch beim blossen Seitenaufruf erhalten die beteiligten Server etwa IP-Adresse, aufgerufenen Pfad, Zeitpunkt, Browserangaben und technische Fehlerdaten. Diese dienen der Auslieferung, Sicherheit und Störungsbehebung.",
          "Daten können im Ausland gespeichert oder von dort aus bearbeitet werden. Die verlinkten Anbieterinformationen beschreiben Standorte und weitere Dienstleister. Für Länder ohne angemessenen Datenschutz kommen insbesondere an die Schweiz angepasste Standardvertragsklauseln und erforderlichenfalls ergänzende Schutzmassnahmen infrage. Das Swiss-U.S. Data Privacy Framework gilt nur für erfasste, zertifizierte US-Empfänger. Auskunft zu einer konkreten Übermittlung erhältst du über den Kontakt oben."
        ],
        items: [
          "Netlify liefert die App über ein weltweites Netzwerk aus und betreibt Serverfunktionen. Fragenmeldungen sind für die Region Frankfurt am Main in Deutschland konfiguriert. Ein Zugriff aus den USA ist möglich.",
          "Supabase betreibt Anmeldung, Datenbank und Dateispeicher. Die primäre Datenbank von ATLAS liegt in Irland. Für Support und weitere Dienstleistungen können auch Zugriffe aus den USA hinzukommen.",
          "Bei Google-Anmeldung, E-Mail über Apple iCloud und Zahlungen über Stripe kommen insbesondere Irland und die USA als Bearbeitungsorte infrage.",
          "Weitere Empfänger können Behörden oder Gerichte sein, wenn eine rechtliche Verpflichtung besteht oder die Durchsetzung von Ansprüchen dies rechtfertigt."
        ],
        links: [["Netlify", "https://www.netlify.com/pdf/netlify-dpa.pdf"], ["Supabase", "https://supabase.com/legal/subprocessors"], ["Resend", "https://resend.com/legal/privacy-policy"], ["Google", "https://policies.google.com/privacy?hl=de"], ["Apple", "https://www.apple.com/legal/privacy/de-ww/"], ["Stripe", "https://stripe.com/en-ch/legal/dpa"]]
      },
      {
        id: "dauer", title: "Schutz und Aufbewahrung",
        body: [
          "ATLAS beschränkt Zugriffe über Anmeldung, Rollen und Freigaben. Melde verdächtige Zugriffe möglichst rasch und ändere bei einem Verdacht dein Passwort.",
          "Für Konto und Lernverlauf ist die Dauer der Nutzung massgebend. Bei Meldungen, Freigaben, Supportfällen und technischen Protokollen hängen die Fristen vom Abschluss des Falls, der nötigen Fehleranalyse und noch offenen Ansprüchen ab. Entfällt der Zweck, sind die Daten zu löschen oder zu anonymisieren, soweit keine Aufbewahrungspflicht entgegensteht. Sicherungskopien können bis zur nächsten Überschreibung fortbestehen.",
          "Soweit Buchungsbelege der gesetzlichen Aufbewahrungspflicht unterliegen, beträgt diese zehn Jahre ab Ende des betreffenden Geschäftsjahrs. Das betrifft keine Lernantworten. Für selbst gespeicherte Kopien auf deinem Gerät bestimmst du die Dauer."
        ]
      },
      {
        id: "rechte", title: "Auskunft, Berichtigung und Löschung",
        body: [
          "Schreibe möglichst von deiner Konto-E-Mail-Adresse an den Kontakt oben. Nenne dein Anliegen und bei Bedarf den betroffenen Katalog. Wir prüfen deine Identität verhältnismässig und beantworten Auskunftsgesuche in der Regel kostenlos innerhalb von 30 Tagen. Bei einer Verzögerung informieren wir dich.",
          "Du kannst unrichtige Daten berichtigen lassen, die Löschung oder Einschränkung verlangen, einer Bearbeitung widersprechen und unter den gesetzlichen Voraussetzungen Daten herausverlangen oder übertragen lassen. Eine erteilte Einwilligung kannst du für die Zukunft widerrufen. Gesetzliche Pflichten und überwiegende Interessen können einzelne Rechte begrenzen.",
          "Das Zurücksetzen des Lernfortschritts löscht weder dein Konto noch Bestellbelege. Für eine Kontolöschung melde dich ausdrücklich per E-Mail. Lokale Kopien auf weiteren Geräten musst du selbst entfernen.",
          "Du kannst dich an den Eidgenössischen Datenschutz- und Öffentlichkeitsbeauftragten (EDÖB) wenden oder den Rechtsweg beschreiten. Bei wesentlichen Änderungen der Datenbearbeitung informieren wir dich in ATLAS."
        ],
        links: [["Datenschutzanfrage", "#kontakt"], ["Deine Rechte beim EDÖB", "https://www.edoeb.admin.ch/de/meine-rechte-kennen-und-durchsetzen"]]
      }
    ]}/>;
}
