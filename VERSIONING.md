# ATLAS WebApp Versionierung

Aktuelle sichtbare WebApp-Version: `6.0.0`

Am 26.12.2026 wurde die Versionsnummer von 6.3.0 auf 6.0.0 zurückgesetzt. Die bisherigen Funktionen und Inhalte bleiben erhalten. Diese Fassung enthält die überarbeiteten Ladeansichten. Weihnachtsmütze und Lichterkette enden mit dem 25. Dezember (Schweizer Zeit).

6.3.0 ergänzt im 4. Studienjahr den öffentlichen EKP-Übungskatalog mit eigenen Lernverläufen und übernimmt private Nachweise beim Import neuer Übungen.

6.2.0 baut auf der UX-Fassung 6.0.0 auf. Das Update beschleunigt den Prüfungsfortschritt, den Katalog und den Start einer Runde. Die Berechnung der Readiness bleibt gleich.

Die UX-Fassung trägt auf ausdrücklichen Wunsch die Nummer 6.0.0. Sie baut auf dem veröffentlichten Stand 7.0.0 auf. Die Administration, die Redaktionsfunktionen und die Inhalte von 6.0.1 bleiben erhalten. Der Git-Stand und die Netlify-Deployment-ID unterscheiden diese Fassung von der älteren 6.0.0.

Die sichtbare Nummer wurde nach 5.7.3 auf 5.1.0 zurückgesetzt. Für die Reihenfolge von Deployments und Datenmigrationen gilt der Git-Stand.

- Patch und Mini-Bugfix: dritte Zahl erhöhen, z. B. `3.1.1` → `3.1.2`.
- Kleines bis mittleres Feature-Update: zweite Zahl erhöhen und Patch zurücksetzen, z. B. `3.1.2` → `3.2.0`.
- Grosses Funktions- oder Architekturupdate: erste Zahl erhöhen und die übrigen Zahlen zurücksetzen, z. B. `3.2.0` → `4.0.0`.
- Die sichtbare und technische Version verwenden immer vollständig das Schema `Major.Minor.Patch`.
- Bei jedem veröffentlichten Update müssen `package.json`, `package-lock.json` und die sichtbare WebApp-Version gemeinsam aktualisiert werden.
