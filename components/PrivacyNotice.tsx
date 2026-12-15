"use client";

export function PrivacyNotice() {
  return (
    <div className="card p-4 text-sm text-[var(--muted)]">
      <strong className="text-[var(--text)]">Datenschutz:</strong>{" "}
      Dein Lernstand wird lokal gespeichert und mit deinem Konto synchronisiert.
      Notizen im Fehlerjournal bleiben in diesem Browser. <a href="/datenschutz">Mehr erfahren</a>
    </div>
  );
}
