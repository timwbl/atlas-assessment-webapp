"use client";

import Image from "next/image";
import { CONTACT_EMAIL } from "@/lib/legal";
import { AtlasIcon } from "@/components/AtlasIcon";
import { AtlasDialog } from "@/components/ui/AtlasDialog";
import styles from "./SemesterAnnouncementDialog.module.css";

type Props = {
  closeCircle: boolean;
  freePlus: boolean;
  onDismiss: () => void;
};

export function SemesterAnnouncementDialog({ closeCircle, freePlus, onDismiss }: Props) {
  return (
    <AtlasDialog className={styles.panel} label="ATLAS ab dem Frühjahrssemester 2027" onDismiss={onDismiss}>
      {(dismiss) => (
        <>
          <header className={styles.header}>
            <Image src="/icons/atlas-192.png" alt="" width={42} height={42} />
            <h2>ATLAS ab dem<br />Frühjahrssemester 2027</h2>
          </header>

          <div className={styles.price}>
            <strong>ATLAS+ · CHF 5 pro Semester</strong>
            <span>Einmalzahlung ohne automatische Verlängerung</span>
          </div>
          <p className={styles.intro}>
            Ab 1. Februar 2027 kannst du täglich eine Übung deiner Wahl und fünf Kurzrunden mit je fünf Fragen kostenlos lösen.
            Mit ATLAS+ trainierst du unbegrenzt und unterstützt den Betrieb und die Weiterentwicklung von ATLAS.
          </p>

          {freePlus && !closeCircle && (
            <aside className={styles.closeCircle} aria-label="Kostenloser ATLAS+-Zugang">
              <AtlasIcon name="check" size={19} aria-hidden />
              <div>
                <strong>ATLAS+ ist für dich freigeschaltet</strong>
                <p>Solange deine Freigabe aktiv ist, kannst du ohne Semesterbeitrag unbegrenzt trainieren.</p>
              </div>
            </aside>
          )}
          {closeCircle && (
            <aside className={styles.closeCircle} aria-label="Close Circle">
              <AtlasIcon name="heart" size={19} aria-hidden />
              <div>
                <strong>Für dich bleibt ATLAS kostenlos</strong>
                <p>Als Teil des Close Circle kannst du auch im Frühjahrssemester die neuen Funktionen ohne Semesterbeitrag nutzen.</p>
              </div>
            </aside>
          )}

          <ul className={styles.features}>
            <li><AtlasIcon name="check" size={16} aria-hidden /><span><strong>Altfragen.</strong> Für reguläre Konten sind ATLAS+ und eine persönliche Freigabe erforderlich.</span></li>
            <li><AtlasIcon name="check" size={16} aria-hidden /><span><strong>Anki.</strong> Die neue Anki-Funktion ist ab dem Frühjahrssemester verfügbar.</span></li>
            <li><AtlasIcon name="check" size={16} aria-hidden /><span><strong>Übungsfragen.</strong> Alle Fragen werden redaktionell auf fachliche Korrektheit und Prüfungsrelevanz geprüft.</span></li>
          </ul>

          <footer className={styles.footer}>
            <p>Bei Fragen kannst du dich jederzeit an den <a href={`mailto:${CONTACT_EMAIL}?subject=ATLAS%20Support`}>ATLAS-Support</a> wenden.</p>
            <button className="btn-primary" onClick={dismiss} type="button">Verstanden</button>
          </footer>
        </>
      )}
    </AtlasDialog>
  );
}
