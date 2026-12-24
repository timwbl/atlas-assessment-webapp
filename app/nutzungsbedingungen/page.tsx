import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Nutzungsbedingungen · ATLAS",
  description: "Bedingungen für das persönliche Lernen mit ATLAS, Freigaben, Semesterzugang und Rückerstattungen."
};

export default function TermsPage() {
  return <LegalPage title="Nutzungsbedingungen"
    intro="ATLAS ist eine unabhängige Lernplattform für Medizinstudierende. Mit der Registrierung entsteht keine Zahlungspflicht. Ein kostenpflichtiger Semesterzugang erfordert immer einen eigenen Kauf."
    sections={[
      {
        id: "lernen", title: "Wofür du ATLAS nutzen kannst",
        body: [
          "Diese Bedingungen gelten zwischen dir und dem oben genannten Anbieter für die Nutzung von ATLAS. Das Angebot richtet sich an Studierende in der Schweiz. ATLAS ist kein offizielles Angebot der Universität Bern.",
          "Mit ATLAS kannst du üben, Antworten auswerten und deinen Lernstand einschätzen. Fragen, Lösungen und Erklärungen können Fehler enthalten oder veraltet sein. Rekonstruierte Fragen können von Originalen abweichen. Massgeblich für deine Prüfung sind die aktuellen Vorgaben deiner Hochschule.",
          "Der Lernindikator ist keine Bestehensprognose. ATLAS garantiert weder eine bestimmte Note noch den Prüfungserfolg. Die Inhalte dienen dem Studium und eignen sich nicht für medizinische Entscheidungen über einzelne Personen."
        ]
      },
      {
        id: "konto", title: "Dein Konto und geschützte Inhalte",
        body: [
          "Verwende eine erreichbare E-Mail-Adresse und nutze dein Konto persönlich. Gib Zugangsdaten, Sitzungen oder geschützte Downloadlinks nicht weiter. Informiere uns bei Verdacht auf Fremdzugriff.",
          "Welche Inhalte verfügbar sind, hängt von deinem Studienjahr, den vorhandenen Katalogen und deinen Freigaben ab. Bei «Inhalte folgen» ist noch kein Inhalt zugesichert. Für Altfragen und geschützte Selbsttests ist eine separate Berechtigung nötig. Eine Anfrage allein gibt dir keinen Anspruch auf Freischaltung.",
          "Bei angemeldeter Nutzung erfasst ATLAS die Aktivität aller Konten. Berechtigte Administratoren sehen, wer gerade lernt, welche Angebote genutzt werden und wie lange eine Sitzung ungefähr dauert. Der persönliche Aktivitätsverlauf umfasst bis zu 30 Tage. Die Datenschutzerklärung erläutert die Auswertung, den getrennten Lernfortschritt und deine Rechte."
        ],
        links: [["Lernaktivität und Datenschutz", "/datenschutz#aktivitaet"]]
      },
      {
        id: "semesterzugang", title: "Semesterzugang und Gesamtpreis",
        body: [
          "ATLAS+ ist frühestens ab dem 1. Februar 2027 verfügbar. Ab der Umstellung steht regulären Konten ohne ATLAS+ täglich eine frei gewählte Übungsrunde sowie fünf Kurzrunden mit je fünf zufälligen Fragen aus einem gewählten Block zur Verfügung. Der Start zählt. Eine offene Runde kann am selben Schweizer Kalendertag fortgesetzt werden. Ungenutzte Runden verfallen um Mitternacht.",
          "ATLAS+ ermöglicht unbegrenzte Übungsrunden, Prüfungsmodus und gezielte Wiederholungen. Altfragen erfordern zusätzlich eine persönliche Freigabe. Konten mit gesondertem kostenlosem Zugang behalten ihre bisherigen Berechtigungen.",
          "Die folgenden Kaufbedingungen gelten nur, wenn ATLAS dir einen kostenpflichtigen Zugang anbietet und du ihn kaufst. Eine Ankündigung oder ein Wechsel deines Lernsemesters löst keine Bestellung aus.",
          "Der reguläre Gesamtpreis beträgt einmalig CHF 5.00 für den angezeigten Zeitraum, einschliesslich allfälliger Steuern und obligatorischer Zuschläge. Bei einem freiwilligen Vorverkauf gelten der vor der Bestellung angezeigte reduzierte Gesamtpreis und der angezeigte Gültigkeitszeitraum. Du erhältst nach bestätigter Zahlung frühestens ab Beginn dieses Zeitraums Zugang zu den für dein Konto verfügbaren Lernfunktionen. Der Kauf erteilt keine zusätzliche Altfragen-Freigabe. Prüfe vor dem Kauf, ob die gewünschten Inhalte verfügbar sind.",
          "Massgebend ist das im Bestellfenster angezeigte Kalendersemester, unabhängig von deinem Lernfilter. Bei einem späteren Kauf bleiben Preis und Enddatum gleich. Der Zugang endet automatisch. Es gibt kein Abo und keine automatische Abbuchung für das nächste Semester."
        ],
        items: [
          "Herbstsemester. Kauf von August bis Januar, Zugang bis und mit 31. Januar.",
          "Frühjahrssemester. Regulärer Kauf von Februar bis Juli, Zugang für Nachprüfungen bis und mit 31. August. Mit gültigem Frühjahrszugang brauchst du im August keinen weiteren Kauf.",
          "Alle Datumsgrenzen richten sich nach der Schweizer Ortszeit."
        ],
        links: [["Daten bei der Zahlung", "/datenschutz#zahlungen"]]
      },
      {
        id: "bestellung", title: "Bestellung und Vertragsschluss",
        body: [
          "Kontrolliere vor dem Wechsel zu Stripe dein Konto, den Preis und das Enddatum. Falls etwas falsch ist, brich den Vorgang ab und korrigiere die Angaben oder kontaktiere uns. Du kannst diese Bedingungen über die Druckfunktion deines Browsers speichern.",
          "Mit der Bestätigung der Bedingungen und dem Wechsel zu Stripe wird noch kein Betrag belastet. Wähle dort die Zahlungsart und prüfe die Angaben. Vor der verbindlichen Zahlungsbestätigung kannst du die Zahlungseingaben korrigieren oder die Seite verlassen.",
          "Mit der abschliessenden Zahlungsbestätigung bei Stripe gibst du eine verbindliche Bestellung ab. ATLAS nimmt sie mit erfolgreicher Zahlung an. Die Zahlungsbestätigung geht per E-Mail an die angezeigte Adresse. ATLAS schaltet den Zugang nach technischer Bestätigung der Zahlung zum angegebenen Beginn frei. Bei einem zeitlich begrenzten Vorverkauf wird eine erst nach Ende des Angebots erfolgreiche Zahlung zurückerstattet.",
          "Fehlt der Beleg oder bleibt der Zugang gesperrt, prüfe den Status in ATLAS und deinen Spamordner. Zahle bei unklarem Status kein zweites Mal. Wende dich mit Kontoadresse, Zeitpunkt und Zahlungsreferenz an den Support. Sende keine Kartendaten."
        ],
        links: [["Support kontaktieren", "#kontakt"]]
      },
      {
        id: "erstattung", title: "Fehler, Rücktritt und Rückerstattung",
        body: [
          "Im Schweizer Onlinehandel besteht grundsätzlich kein allgemeines gesetzliches Widerrufsrecht. Bei einem korrekt bereitgestellten Zugang begründen blosse Nichtnutzung oder ein Meinungswechsel keinen vertraglichen Anspruch auf Rückerstattung. Zwingende Rechte bleiben gewahrt.",
          "Melde Doppelbelastungen, falsche Beträge oder fehlenden Zugang bitte möglichst rasch. Wir prüfen die Zahlung und korrigieren Fehler. Bei einer bestätigten Doppelbelastung erstatten wir den zu viel bezahlten Betrag. Können wir den vereinbarten Zugang nicht bereitstellen, prüfen wir eine angemessene Erstattung bis hin zum vollen Kaufpreis.",
          "Rückerstattungen erfolgen in der Regel auf das ursprüngliche Zahlungsmittel. Bei vollständiger Rückerstattung des Kaufs endet der daraus entstandene Zugang. Andere gültige Freigaben bleiben bestehen."
        ]
      },
      {
        id: "unterstuetzung", title: "Freiwillige Unterstützung von ATLAS",
        body: [
          "Du kannst die Nutzung der Lernplattform mit einem einmaligen, selbst gewählten Beitrag ab CHF 0.50 unterstützen. Er hilft bei Betrieb, Lerninhalten und Weiterentwicklung. Der Beitrag begründet kein Abo, keinen Semesterzugang und keine Freigabe von Altfragen. Du kannst ATLAS ohne Beitrag im selben Umfang nutzen.",
          "Prüfe den Betrag und die angezeigte E-Mail-Adresse vor der Zahlung. Du kannst den Betrag in ATLAS ändern oder den Vorgang abbrechen. Erst mit der abschliessenden Bestätigung bei Stripe veranlasst du die Zahlung. Stripe sendet den Zahlungsbeleg per E-Mail.",
          "ATLAS stellt keine steuerliche Spendenbescheinigung aus. Bei einer Fehl- oder Doppelzahlung melde dich bitte über den Kontakt oben mit Datum und Zahlungsreferenz. Wir prüfen die Rückerstattung. Gesetzliche Ansprüche bleiben vorbehalten."
        ],
        links: [["Datenschutz bei Beiträgen", "/datenschutz#unterstuetzung"], ["Kontakt", "#kontakt"]]
      },
      {
        id: "inhalte", title: "Urheberrechte und faire Nutzung",
        body: [
          "Rechte an Fragen, Abbildungen, Texten, Dateien und Software verbleiben bei den jeweiligen Rechteinhabern. Du darfst freigegebene Inhalte im vorgesehenen Umfang für dein persönliches Studium verwenden. Ein Kauf überträgt keine Verwertungsrechte. Gesetzlich erlaubte Nutzungen bleiben vorbehalten.",
          "Veröffentliche oder verkaufe geschützte Inhalte nicht ohne Erlaubnis. Umgehe keine Zugriffsbeschränkungen. Automatisiertes Auslesen ganzer Kataloge, Eingriffe in fremde Konten und die Nutzung als unerlaubtes Hilfsmittel in Prüfungen sind untersagt.",
          "Übermittle nur Inhalte, die du weitergeben darfst. Melde Fehler oder mögliche Rechtsverletzungen unter Angabe des Katalogs und der betroffenen Frage. Teile dabei keine echten Patientendaten, fremden Personendaten oder vertraulichen Prüfungsinhalte mit."
        ],
        links: [["Problem melden", "#kontakt"]]
      },
      {
        id: "verfuegbarkeit", title: "Verfügbarkeit, Sperrung und Kontoende",
        body: [
          "Wartung, Störungen oder Rechte Dritter können den Zugriff zeitweise einschränken. Inhalte können korrigiert oder aus rechtlichen Gründen entfernt werden. Bei erheblichen Einschränkungen eines gekauften Zugangs gilt Abschnitt 5.",
          "Bei konkretem Missbrauchsverdacht können wir den Zugang im nötigen Umfang vorübergehend sperren. Wir informieren dich über den Grund, soweit zulässig, und geben dir Gelegenheit zur Stellungnahme. Schwere oder wiederholte Verstösse können zur Beendigung des Kontos führen.",
          "Du kannst die Nutzung jederzeit beenden und die Kontolöschung per E-Mail verlangen. Sichere vorher benötigte Daten. Mit der Löschung verlierst du den Zugriff auf das Konto. Bestehende Ansprüche aus einem Kauf bleiben davon unberührt."
        ]
      },
      {
        id: "recht", title: "Haftung, Änderungen und anwendbares Recht",
        body: [
          "Für Schäden gelten die gesetzlichen Haftungsregeln. Diese Bedingungen schliessen insbesondere die Haftung für Absicht oder grobe Fahrlässigkeit sowie andere zwingende Ansprüche nicht aus.",
          "Über wesentliche Änderungen informieren wir dich vor ihrem Inkrafttreten. Preis und Laufzeit eines bereits gekauften Zugangs bleiben unverändert. Neue Kaufbedingungen gelten für künftige Käufe. Soweit eine Zustimmung erforderlich ist, holen wir sie gesondert ein.",
          "Es gilt Schweizer Recht unter Vorbehalt zwingender Schutzvorschriften. Für Streitigkeiten gelten die gesetzlichen Gerichtsstände. Bei Fragen oder Reklamationen erreichst du uns über die oben angegebene E-Mail-Adresse."
        ]
      }
    ]}/>;
}
