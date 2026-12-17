# ATLAS WebApp Versionierung

Aktuelle sichtbare WebApp-Version: `5.1.2`

Die sichtbare Nummer wurde nach 5.7.3 auf 5.1.0 zurückgesetzt. Für die Reihenfolge von Deployments und Datenmigrationen gilt der Git-Stand.

- Patch und Mini-Bugfix: dritte Zahl erhöhen, z. B. `3.1.1` → `3.1.2`.
- Kleines bis mittleres Feature-Update: zweite Zahl erhöhen und Patch zurücksetzen, z. B. `3.1.2` → `3.2.0`.
- Grosses Funktions- oder Architekturupdate: erste Zahl erhöhen und die übrigen Zahlen zurücksetzen, z. B. `3.2.0` → `4.0.0`.
- Die sichtbare und technische Version verwenden immer vollständig das Schema `Major.Minor.Patch`.
- Bei jedem veröffentlichten Update müssen `package.json`, `package-lock.json` und die sichtbare WebApp-Version gemeinsam aktualisiert werden.
