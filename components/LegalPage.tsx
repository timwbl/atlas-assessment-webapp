import Link from "next/link";
import { CONTACT_EMAIL, LEGAL_DATE, PRIVACY_DATE, PROVIDER, publicContactAddress } from "@/lib/legal";
import styles from "./LegalPage.module.css";

type LegalSection = {
  id: string;
  title: string;
  body?: string[];
  items?: string[];
  links?: [string, string][];
};

export function LegalPage({ intro, sections, title, privacy = false }: {
  title: string;
  intro: string;
  sections: LegalSection[];
  privacy?: boolean;
}) {
  const address = publicContactAddress();
  return (
    <main className={`shell atlas-subpage-shell legal-page-shell ${styles.document}`} id="top">
      <nav className={styles.nav} aria-label="ATLAS">
        <Link href="/">‹ ATLAS</Link>
        <Link href={privacy ? "/nutzungsbedingungen" : "/datenschutz"}>
          {privacy ? "Nutzungsbedingungen" : "Datenschutz"}
        </Link>
      </nav>
      <header className="legal-page-hero">
        <div>
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
        <div className="legal-page-meta">
          <span>Stand</span>
          <strong>{privacy ? PRIVACY_DATE : LEGAL_DATE}</strong>
        </div>
      </header>
      <section className="legal-page-note" id="kontakt" aria-label="Kontakt">
        <strong>{privacy ? "Verantwortlich" : "Anbieter"}</strong>
        <address>
          {PROVIDER}{address && <span> · {address}</span>}
          <br/><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </address>
      </section>
      <details className={styles.contents}>
        <summary>Inhalt</summary>
        <ol>{sections.map(section => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol>
      </details>
      <section className="legal-page-content" aria-label={title}>
        {sections.map((section, index) => (
          <article className="legal-section" key={section.id} id={section.id}>
            <h2>{index + 1}. {section.title}</h2>
            {section.body?.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            {section.items && <ul>{section.items.map(item => <li key={item}>{item}</li>)}</ul>}
            {section.links && <div className={styles.links}>{section.links.map(([label, href]) =>
              <a key={href} href={href} rel="noreferrer">{label}</a>)}</div>}
          </article>
        ))}
      </section>
      <nav className="legal-page-links" aria-label="Weitere Informationen">
        <a href="#top">Nach oben</a>
        <a href="#kontakt">Kontakt</a>
        <Link href={privacy ? "/nutzungsbedingungen" : "/datenschutz"}>
          {privacy ? "Nutzungsbedingungen" : "Datenschutz"}
        </Link>
      </nav>
    </main>
  );
}
