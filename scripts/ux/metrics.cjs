// Rebuild the tables from saved records. Values are in ms and decimal bytes.
// No server, user account or telemetry service is involved in this step.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const out = path.resolve(process.env.UX_OUTPUT || "../outputs/ATLAS-UX");
const dir = path.join(out, "messungen");
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name + ".json"), "utf8"));
const phases = ["vorher", "nachher"];
const routes = {
  home: "Übersicht",
  library: "Übungen",
  detail: "Vorlesung",
  quiz: "Quiz",
  resume: "Fortsetzen",
  intro: "Übersicht mit neuem Tab",
};
const tests = {
  select: "Wählen",
  deselect: "Abwählen",
  mark: "Merken",
  menu: "Menü",
  next: "Nächste Frage",
  search: "Suche",
  nav: "Navigation",
};
const sizes = [0, 12, 200];
function stats(input) {
  const a = input.slice().sort((x, y) => x - y),
    n = a.length;
  assert.ok(n && a.every(Number.isFinite));
  return { n, min: a[0], p50: (a[(n - 1) >> 1] + a[n >> 1]) / 2, p75: a[Math.ceil(0.75 * n) - 1], max: a[n - 1] };
}
function summarize(samples) {
  const values = {};
  for (const k of [
    "rendered",
    "action",
    "content",
    "total",
    "lcp",
    "cls",
    "ttfb",
    "htmlMs",
    "wire",
    "requests",
    "js",
    "css",
    "ScriptDuration",
    "LayoutDuration",
    "RecalcStyleDuration",
    "TaskDuration",
  ]) {
    values[k] = stats(samples.map((r) => r[k]));
  }
  const byPath = {};
  for (const p of new Set(samples.flatMap((r) => r.api.map((a) => a[0])))) {
    const all = samples.flatMap((r) => r.api.filter((a) => a[0] === p));
    byPath[p] = {
      count: stats(samples.map((r) => r.api.filter((a) => a[0] === p).length)),
      start: stats(all.map((a) => a[1])),
      ttfb: stats(all.map((a) => a[2])),
      duration: stats(all.map((a) => a[3])),
      wire: stats(all.map((a) => a[4])),
    };
  }
  values.api = byPath;
  const names = new Set(samples.flatMap((r) => Object.keys(r.duplicates)));
  values.duplicates = Object.fromEntries(
    [...names].map((name) => [name, stats(samples.map((r) => r.duplicates[name] || 1))]),
  );
  values.long = stats(samples.map((r) => r.long.length));
  values.worstTask = Math.max(0, ...samples.flatMap((r) => r.long.map((entry) => entry[1])));
  values.styleAndLayout = stats(samples.map((r) => r.LayoutDuration + r.RecalcStyleDuration));
  return values;
}
const data = {};
for (const phase of phases) {
  const records = read(phase + "-laden"),
    events = read(phase + "-aktionen"),
    storage = read(phase + "-speicher");
  assert.equal(records.length, 130);
  assert.ok(records.every((r) => r.action > 0 && r.content > 0 && !r.errors.length && !r.unfinished.length));
  const cpuPath = path.join(dir, phase + "-cpu.json");
  const cpu = fs.existsSync(cpuPath) ? read(phase + "-cpu") : null;
  if (cpu) {
    assert.equal(cpu.length, 120);
    for (const r of records.filter((row) => !row.slow)) {
      const measurement = cpu.find(
        (c) => c.i === r.i && c.route === r.route && c.kind === r.kind && c.intro === r.intro,
      );
      assert.ok(measurement?.TaskDuration > 0 && !measurement.errors.length);
      for (const key of ["TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration"])
        r[key] = measurement[key];
    }
  }
  const entries = (data[phase] = {
    loads: {},
    actions: {},
    writes: {},
    store: {},
    profile: {},
    files: read(phase + "-dateien"),
    catalog: read(phase + "-katalog"),
  });
  for (const [id] of Object.entries(routes)) {
    const route = id === "intro" ? "home" : id;
    const rows = (entries.loads[id] = {});
    for (const kind of ["kalt", "warm"]) {
      const group = records.filter((x) => x.route === route && x.intro === (id === "intro") && x.kind === kind);
      const regular = group.filter((x) => !x.slow);
      assert.equal(regular.length, 10);
      rows[kind] = summarize(regular);
      if (id !== "intro") {
        const slow = group.filter((x) => x.slow);
        assert.equal(slow.length, 1);
        rows[kind + "Langsam"] = summarize(slow);
      }
    }
  }
  for (const size of sizes) {
    const group = events[size];
    assert.equal(group.errors.length, 0);
    for (const action of ["select", "deselect", "mark", "menu"]) {
      const rows = group[action];
      assert.equal(rows.length, 30);
      entries.actions[action + size] = stats(rows.map((x) => x.ms));
    }
    entries.writes[size] = {
      writes: group.storage.writes.length,
      events: group.storage.changes,
      reads: group.requests.filter((x) => x[1] === "GET").length,
      changes: group.requests.filter((x) => ["POST", "PATCH", "PUT"].includes(x[1])).length,
      serialization: group.storage.serialization.length,
    };
    const bench = storage[size];
    entries.store[size] = Object.fromEntries(
      Object.entries(bench).map(([k, v]) => [k, k === "chars" ? v : stats(v)]),
    );
  }
  for (const id of ["next", "search", "nav"]) {
    const group = events[id];
    assert.equal(group.length, 30);
    entries.actions[id] = {
      ...stats(group.map((x) => x.ms)),
      hit: group.filter((x) => x.hit).length,
      blank: group.reduce((a, x) => a + (x.blank || 0), 0),
    };
  }
  for (const item of read(phase + "-profil")) {
    const { route, size, commits, initial } = item;
    const total = (rows) => rows.reduce((n, r) => n + r.ms, 0);
    entries.profile[route + size] = {
      route,
      size,
      initial: total(initial),
      initialCount: initial.length,
      commits: commits.length,
      work: total(commits),
      times: commits.length ? stats(commits.map((c) => c.ms)) : null,
    };
  }
}
fs.writeFileSync(path.join(dir, "vergleich.json"), JSON.stringify(data, null, 2) + "\n");
const { vorher: a, nachher: b } = data;
const lines = [],
  line = (s = "") => lines.push(s);
const number = (n, d = 0) =>
  new Intl.NumberFormat("de-CH", { minimumFractionDigits: d, maximumFractionDigits: d })
    .format(n)
    .replaceAll("'", "’");
const triplet = (s, d = 0) => [s.p50, s.p75, s.max].map((v) => number(v, d)).join(" / ");
const pair = (x, y, d = 0) => number(x, d) + " → " + number(y, d);
const row = (cells) => line("| " + cells.join(" | ") + " |");
function table(heads) {
  line();
  row(heads);
  row(heads.map((_, i) => (i ? "---:" : "---")));
}
line("# ATLAS · Messprotokoll");
line();
line(
  "Verglichen wird 6.0.1 auf b3b8604 mit dem separaten UX-Worktree. Alle Angaben sind lokale Labormessungen. Dateigrössen sind Dezimalbytes, alle Zeiten ausser CLS in Millisekunden. Ein Pfeil führt vom Ausgangsstand zum UX-Stand. Drei durch Schrägstriche getrennte Werte sind **Median / P75 / Maximum**. P75 verwendet den nächsten Rang, bei 10 Werten den achten und bei 30 den 23. Wert. Ein Maximum ist ein beobachteter Spitzenwert. Es wurde kein Messwert verworfen.",
);
line();
line("## Bedingungen");
line();
line(
  "Apple M4 Max mit 36 GB, Node 22, Next.js im Produktionsmodus. Chrome " +
    b.catalog.browser +
    ", 390 × 844 CSS-Pixel, Touch emuliert, de-CH, Europe/Zurich. Beide Builds bedienen dieselben Anfragen auf Loopback mit getrennten Ports, ohne externen Dienst. Es gibt ausschliesslich fiktive Konten. Sitzung, Freigaben und Verlauf kommen aus demselben flüchtigen Testdienst. Der Katalog enthält 246 öffentliche Übungsserien und 5’116 Fragen. Die gewöhnliche Messreihe verwendet zwölf Verläufe. Der Browser-Cache bleibt aktiv, der Service Worker ist in der Messreihe blockiert und wurde separat geprüft.",
);
line();
line(
  "Jeder kalte Start hat ein neues Browserprofil. Warm ist das erneute Laden derselben URL im selben Kontext. Ein Serverneustart gehört nicht zum kalten Browserstart. Die fünf Hauptpfade haben je zehn Paare. Hinzu kommen zehn Paare auf der Übersicht mit neuem Tab und ein gedrosseltes Paar pro Hauptpfad. Das ergibt je Stand 130 Aufrufe. In der Intro-Reihe ist der Tab beim Kaltstart neu. Der warme Aufruf hat die bereits gesetzte Tab-Markierung. Die regulären Messreihen liefen ohne parallele Browser-Testreihen. Die Testdaten sind deterministisch, die Anfragezeiten können schwanken.",
);
line();
line(
  "**Messpunkte.** Ab Navigationsbeginn zählt das erste Animationsbild mit einem aktivierten, erreichbaren und durch Hit-Test bestätigten Ziel, ohne blockierenden Dialog. Je nach Seite ist das der passende Link zum Fortsetzen, das Suchfeld, der Quizstart oder ein anwählbares Antwortfeld. Die Inhaltsmessung wartet zusätzlich auf den Vorlesungslink, die Frage, den Detailtitel oder das Status-Element der Übersicht. Die letzte Spalte schliesst den letzten beobachteten Datenabruf im Messfenster ein. Sie ist kein Nachweis, dass sämtliche Bilder oder spätere Hintergrundabgleiche fertig sind. Für die direkte Bedienung gibt es getrennte Funktionstests. Diese Messung ist keine Feldmessung von INP.",
);
line();
line(
  "**CPU-Kontrolle.** Beim Neuladen setzt Chrome die Zeitkonten für das neue Dokument zurück. Eine Differenz zum vorherigen Dokument hätte bei warmen Aufrufen mehrfach null ergeben. Aus diesem Grund gibt es für beide Builds eine zweite, getrennte Reihe mit je 120 ungedrosselten Aufrufen in derselben Konfiguration. Skript-, Layout-, Stil- und Hauptthreadzeiten kommen aus dieser Reihe, die übrigen Werte aus den ursprünglichen 130 Messungen. Die CPU-Dateien enthalten die Zähler beider Dokumente. Die alten Differenzen der vier Zeitkonten in den ersten Rohdateien werden nicht für den Vergleich verwendet.",
);
for (const kind of ["kalt", "warm"]) {
  line();
  line("## " + (kind === "kalt" ? "Kalter Start" : "Warmes Neuladen") + " · je 10 Aufrufe");
  table([
    "Ziel",
    "Aktion vorher",
    "Aktion jetzt",
    "Inhalt vorher",
    "Inhalt jetzt",
    "Mit Abrufen vorher",
    "Mit Abrufen jetzt",
  ]);
  for (const [id, name] of Object.entries(routes)) {
    const x = a.loads[id][kind],
      y = b.loads[id][kind];
    row([name, ...["action", "content", "total"].flatMap((key) => [triplet(x[key]), triplet(y[key])])]);
  }
  line();
  line("### Sichtbarkeit und Stabilität");
  table(["Ziel", "LCP vorher", "LCP jetzt", "CLS vorher", "CLS jetzt", "Angezeigt vorher", "Angezeigt jetzt"]);
  for (const [id, name] of Object.entries(routes)) {
    const x = a.loads[id][kind],
      y = b.loads[id][kind];
    row([
      name,
      triplet(x.lcp),
      triplet(y.lcp),
      triplet(x.cls, 3),
      triplet(y.cls, 3),
      triplet(x.rendered),
      triplet(y.rendered),
    ]);
  }
  line();
  line("### Netz und Hauptthread");
  line();
  line(
    "Die folgende Übersicht nennt P75, jeweils vorher → jetzt. Der Hauptthread umfasst auch die Skriptarbeit. Die Spalten sind nicht additiv. Anzahl und maximale Dauer langer Aufgaben ab 50 ms sind separat ausgewiesen.",
  );
  table([
    "Ziel",
    "TTFB Dokument",
    "Bytes gesamt",
    "Requests",
    "Skript",
    "Stil + Layout",
    "Hauptthread",
    "Lange Aufgaben P75",
    "Längste Aufgabe ab 50 ms",
  ]);
  for (const [id, name] of Object.entries(routes)) {
    const x = a.loads[id][kind],
      y = b.loads[id][kind];
    row([
      name,
      ...["ttfb", "wire", "requests", "ScriptDuration", "styleAndLayout", "TaskDuration", "long"].map((key, i) =>
        pair(x[key].p75, y[key].p75, i > 2 && i < 6 ? 1 : 0),
      ),
      pair(x.worstTask, y.worstTask),
    ]);
  }
}
line();
line("## Gedrosselte Verbindung · ein Paar pro Ziel und Stand");
line();
line(
  "Chromium CDP mit vierfach gedrosselter CPU, 120 ms Latenz, 1,6 Mbit/s Download und 0,75 Mbit/s Upload. Jede Zeile zeigt nur eine Beobachtung je Stand. Das ist keine Perzentilaussage. Die Oberfläche kann später bedienbar sein als der LCP vermuten lässt.",
);
table(["Seite", "Aktion", "Inhalt", "Inkl. Abrufe", "LCP", "CLS", "Bytes", "Lange Aufgaben", "Längste ab 50 ms"]);
for (const kind of ["kalt", "warm"])
  for (const [id, name] of Object.entries(routes).slice(0, 5)) {
    const x = a.loads[id][kind + "Langsam"],
      y = b.loads[id][kind + "Langsam"];
    row([
      name + " · " + kind,
      ...["action", "content", "total", "lcp", "cls", "wire", "long"].map((k) =>
        pair(x[k].p50, y[k].p50, k === "cls" ? 3 : 0),
      ),
      pair(x.worstTask, y.worstTask),
    ]);
  }
line();
line("## Eingaben · 30 je Zeile und Stand");
line();
line(
  "Die Messung beginnt bei der ausgelösten DOM-Aktion und endet im ersten Bild mit überprüfter Zustandsänderung. Die ersten vier Aktionen werden jeweils für einen leeren, mittleren und grossen Verlauf gemessen. Die Suche wechselt zwischen zwei Themen. Zusätzlich wird geprüft, ob der Treffer sichtbar und erreichbar ist. Die alte Zeit beschreibt bei verdeckten Treffern nur deren Vorhandensein im DOM. Die Navigation wechselt 30-mal zwischen Übersicht und Übungen. Der Fragenwechsel wird zweimal über 15 geladene Prüfungsfragen gemessen. Schnelle Doppelbedienung, Tastatur, Touch und verzögerte Antworten sind getrennte Funktionstests.",
);
table(["Aktion", "Vorher", "Jetzt", "Ziel P75", "Befund jetzt"]);
for (const [id, label] of Object.entries(tests)) {
  const limit = id === "nav" ? 300 : id === "next" || id === "search" ? 150 : 100;
  for (const size of ["search", "nav", "next"].includes(id) ? [""] : sizes) {
    const x = a.actions[id + size],
      y = b.actions[id + size];
    row([
      label + (size === "" ? "" : " · " + size + " Verläufe"),
      triplet(x, 1),
      triplet(y, 1),
      limit,
      y.p75 <= limit && (y.hit === undefined || y.hit === 30) && !y.blank ? "erreicht" : "prüfen",
    ]);
  }
}
line();
line(
  "Suchtreffer im sichtbaren Bereich und anklickbar — " +
    pair(a.actions.search.hit, b.actions.search.hit) +
    " von 30. Erfasste Zwischenbilder ohne Hauptinhalt oder mit ganzseitiger Ladeansicht bei 30 Wechseln — " +
    pair(a.actions.nav.blank, b.actions.nav.blank) +
    ".",
);
line();
line("## Speichern und Abgleich");
line();
line(
  "Der Speichertest isoliert den echten Fortschrittsspeicher im Browser ohne React. Nach zwei Vorläufen folgen 30 Messwerte pro Zelle. Sehr kurze Operationen werden pro Aufruf aus 100 Wiederholungen berechnet. 0,000 bedeutet unter der Auflösung der Messung. Das Kopieren bleibt für Aufrufer erhalten, die veränderbare Daten brauchen. Der Leser verwendet im UX-Stand den stabilen Snapshot.",
);
table(["Umfang", "Operation", "Vorher", "Jetzt"]);
for (const size of sizes)
  for (const [id, label] of Object.entries({
    read: "Lesen",
    copy: "Kopieren",
    stringify: "JSON schreiben",
    storage: "localStorage",
    dispatch: "Ereignis",
    saves: "Markierung speichern",
  })) {
    const x = a.store[size],
      y = b.store[size];
    row([size + " · " + number(y.chars) + " Zeichen", label, triplet(x[id], 3), triplet(y[id], 3)]);
  }
line();
line(
  "Während des Bedienlaufs wurden zusätzlich Speichervorgänge gezählt. Der Zähler für lokalen Speicher umfasst auch Initialisierung und Synchronisationsmarken. Als Cloudzugriffe zählen ausschliesslich die simulierten Anfragen an user_progress nach dem Laden einschliesslich 3,5 Sekunden Nachlauf. Die drei Messungen enthalten absichtlich wiederholte Änderungen an derselben Frage. Ein Schreibvorgang kann mehrere Aktionen zusammenfassen.",
);
table(["Verläufe", "Lokale Schreibvorgänge", "Fortschrittsereignisse", "Remote-Lesen", "Remote-Schreiben"]);
for (const size of sizes)
  row([size, ...["writes", "events", "reads", "changes"].map((k) => pair(a.writes[size][k], b.writes[size][k]))]);
line();
line("## Netzwerkanfragen und Bündel");
line();
line(
  "P75 aus zehn kalten Starts. Als wiederholt zählt die gleiche Methode mit demselben Pfad, ohne Query-Parameter. Abweichende Filter oder Ressourcenvarianten können dadurch zusammenfallen. OPTIONS ist der technische CORS-Vorlauf. Die Wiederholungen des Logos sind keine mehrfachen Katalogabrufe. Der Testdienst liefert für die Aktivitätskonfiguration absichtlich keinen produktiven Wert.",
);
table([
  "Seite",
  "Nutzerabfragen",
  "Profilabfragen",
  "Katalogabfragen",
  "Katalogstart",
  "TTFB Katalog",
  "Dauer Katalog",
]);
for (const [id, name] of Object.entries(routes).slice(0, 5)) {
  const x = a.loads[id].kalt.api,
    y = b.loads[id].kalt.api,
    k = "api/assessments/summaries";
  row([
    name,
    ...["auth/v1/user", "rest/v1/profiles", k].map((p) => pair(x[p]?.count.p75 || 0, y[p]?.count.p75 || 0)),
    ...["start", "ttfb", "duration"].map((f) =>
      !x[k] && !y[k] ? "–" : pair(x[k]?.[f].p75 || 0, y[k]?.[f].p75 || 0),
    ),
  ]);
}
line();
line(
  "Katalog ohne HTTP-Header — " +
    pair(a.catalog.raw, b.catalog.raw) +
    " Bytes unkomprimiert, " +
    pair(a.catalog.gzip, b.catalog.gzip) +
    " Bytes mit derselben gzip-Methode. Das rechnerische Weglassen des früheren sourceSummary allein ergab " +
    number(a.catalog.omit) +
    " Bytes gzip. In der neuen Liste fehlen auch technische Dateinamen und Prüfdetails. Vollständige Fragen kommen beim Öffnen der Übung. Der Browser kann Brotli aushandeln.",
);
line();
line(
  "Dateien aus der Vereinigungsmenge von Layout und Route im Build-Manifest. Jede Datei wurde einzeln komprimiert. Diese Zahlen sind keine Netzwerkmessung.",
);
table(["Route", "JS roh", "JS gzip", "CSS roh", "CSS gzip"]);
for (const [id, entry] of Object.entries(a.files.routes)) {
  const other = b.files.routes[id];
  row([id, ...["js", "css"].flatMap((t) => ["raw", "gzip"].map((k) => pair(entry[t][k], other[t][k])))]);
}
line();
line(
  "Globale Styles — " +
    pair(a.files.lines, b.files.lines) +
    " Zeilen und " +
    pair(a.files.important, b.files.important) +
    " Verwendungen von !important. Der begleitende Bildschirmvergleich war ausschlaggebend.",
);
line();
line("## React · getrennte Profil-Builds");
line();
line(
  "Je eine instrumentierte Sitzung. Die aufsummierte actualDuration der DOM-Übergaben misst React-Arbeit, keine wahrgenommene Ladezeit. Nach dem Start folgen in Übungen 30 Suchwechsel, im Quiz 30 Tastendrücke und 30 Markierungen. Die Übersicht erhält nach dem ersten Abruf keine Testeingabe. Die Anzahl der React-Durchläufe kann von der Zahl der Aktionen abweichen.",
);
table([
  "Seite und Verlauf",
  "Startdurchläufe",
  "Start gesamt",
  "Weitere Durchläufe",
  "Weitere Zeit gesamt",
  "Weitere Zeit je Durchlauf vorher",
  "Jetzt",
]);
for (const [k, x] of Object.entries(a.profile)) {
  const y = b.profile[k];
  row([
    routes[x.route] + " · " + x.size,
    pair(x.initialCount, y.initialCount),
    pair(x.initial, y.initial, 1),
    pair(x.commits, y.commits),
    pair(x.work, y.work, 1),
    x.times ? triplet(x.times, 1) : "–",
    y.times ? triplet(y.times, 1) : "–",
  ]);
}
line();
line("## Einzeldaten");
line();
for (const [suffix, title] of Object.entries({
  laden: "Seitenstarts, Zeitpunkte und Anfragen",
  cpu: "Gesonderter CPU-Lauf",
  aktionen: "Eingaben",
  speicher: "Speicher",
  profil: "React und CSS-Abdeckung",
  dateien: "Manifest",
  wege: "Positionen und sichtbare Inhalte",
})) {
  line(
    "- " +
      title +
      " · [Vorher](messungen/vorher-" +
      suffix +
      ".json) · [Nachher](messungen/nachher-" +
      suffix +
      ".json)",
  );
}
line("- [Aggregierte Werte einschliesslich Minimum, Median, P75 und Maximum](messungen/vergleich.json)");
fs.writeFileSync(path.join(out, "ATLAS-Messprotokoll.md"), lines.join("\n") + "\n");
console.log(
  "Erfasst",
  phases.map((x) => Object.keys(data[x].loads).length),
  b.actions.search,
  b.actions.nav,
);
