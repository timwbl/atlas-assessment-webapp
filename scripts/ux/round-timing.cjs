// Compare a 20-question round on two local production builds. The HTTP samples
// cover response compression and the full API. Separate fresh Node processes
// measure file reads plus editorial publication checks, with an empty in-memory
// manifest. A synthetic store and an explicit fetch guard keep all reads local.
const path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { spawnSync } = require("node:child_process");
const out = path.resolve(process.env.UX_OUTPUT || "../outputs/ATLAS-UX", "messungen");
const root = process.cwd();
const pick = (data) =>
  data
    .flatMap((r) => (r.assessment && r.assessment.questionCount >= 5 ? [r.assessment] : []))
    .slice(0, 4)
    .flatMap((a) => a.questionIds.slice(0, 5).map((id) => a.id + "::" + id));
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const round = (n) => Math.round(n * 10) / 10;
const id = "exam-readiness:year2:eMC1";
async function local() {
  process.env.NODE_ENV = "production";
  process.env.ATLAS_EDITORIAL = "1";
  delete process.env.ATLAS_EDITORIAL_FIXTURE;
  require(path.resolve("scripts/ux/ts-loader.cjs"));
  global.fetch = async () => {
    throw Error("no network");
  };
  let editor,
    checks = 0,
    reads = 0;
  const key = require.resolve("@netlify/blobs", { paths: [root] });
  require.cache[key] = {
    exports: {
      getStore: () => ({
        getWithMetadata: async (k) => {
          assert.equal(k, "active");
          checks++;
          return { etag: "local", data: editor.empty() };
        },
      }),
    },
  };
  editor = require(path.resolve("lib/editorial/storage"));
  const api = require(path.resolve("lib/serverAssessments"));
  const { practiceScope, buildPracticeRound } = require(path.resolve("lib/practicePool"));
  const scope = practiceScope(id);
  const old = fs.promises.readFile;
  fs.promises.readFile = async function (f, ...args) {
    if (String(f).includes("/public/assessments/")) reads++;
    return old.call(this, f, ...args);
  };
  const ids = JSON.parse(process.argv[3]);
  let packs, body, firstReads;
  const times = [];
  for (let k = 0; k < 6; k++) {
    const start = performance.now();
    const raw = api.loadRoundCandidates
      ? await api.loadRoundCandidates(ids)
      : (await api.loadAssessmentFiles()).flatMap((r) => (r.assessment ? [r.assessment] : []));
    const data = buildPracticeRound(scope, await editor.pinSources(raw), ids);
    const elapsed = performance.now() - start;
    assert.equal(data.questions.length, 20);
    if (k === 0) {
      packs = raw.length;
      firstReads = reads;
      body = data;
    } else assert.deepEqual(data, body);
    times.push(elapsed);
  }
  assert.equal(checks, 6);
  console.log(
    JSON.stringify({
      packs,
      firstReads,
      reads,
      checks,
      cold: round(times[0]),
      warm: round(median(times.slice(1))),
      body,
    }),
  );
}
async function main() {
  assert.ok(process.env.UX_BASE, "Provide a built, local 6.0.0 checkout with UX_BASE.");
  const dirs = [path.resolve(process.env.UX_BASE), root];
  assert.notEqual(dirs[0], root);
  const ports = [49380, 49382];
  const urls = ports.map((port) => "http://127.0.0.1:" + port + "/api/assessments/");
  const lists = await Promise.all(
    urls.map((url) => fetch(url + "summaries?semester=HS2026").then((r) => r.json())),
  );
  const ids = pick(lists[0].assessments);
  assert.deepEqual(ids, pick(lists[1].assessments));
  assert.equal(ids.length, 20);
  const sample = [[], []];
  const net = [[], []];
  const sizes = [];
  let ref;
  for (let n = 0; n < 12; n++)
    for (const i of n % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now(),
        r = await new Promise((resolve, reject) => {
          const request = require("node:http").request(
            urls[i] + encodeURIComponent(id),
            { method: "POST", headers: { "Content-Type": "application/json", "Accept-Encoding": "gzip" } },
            (res) => {
              const data = [];
              res.on("data", (chunk) => data.push(chunk));
              res.on("error", reject);
              res.on("end", () =>
                resolve({ headers: res.headers, status: res.statusCode, buffer: Buffer.concat(data) }),
              );
            },
          );
          request.on("error", reject);
          request.end(JSON.stringify(ids));
        });
      const t = performance.now() - start,
        encoding = r.headers["content-encoding"] || "identity";
      const txt = (encoding === "gzip" ? require("node:zlib").gunzipSync(r.buffer) : r.buffer).toString("utf8");
      assert.equal(r.status, 200, txt.slice(0, 150));
      assert.match(r.headers["cache-control"], /no-store/);
      const { assessment } = JSON.parse(txt);
      assert.equal(assessment.questions.length, 20);
      ref ??= assessment;
      assert.deepEqual(assessment, ref);
      if (n > 0) net[i].push(round(t));
      sizes[i] = { encoding, bytes: r.buffer.length, json: Buffer.byteLength(txt) };
    }
  for (let n = 0; n < 7; n++)
    for (const i of n % 2 ? [1, 0] : [0, 1]) {
      const res = spawnSync(process.execPath, [__filename, "local", JSON.stringify(ids)], {
        cwd: dirs[i],
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
      });
      if (res.status) throw Error(res.stderr.slice(0, 350));
      const { body, ...data } = JSON.parse(res.stdout);
      if (i === 0 && n === 0) ref = body;
      else assert.deepEqual(body, ref);
      assert.equal(data.checks, 6);
      if (i === 1) {
        assert.equal(data.firstReads, 4);
        assert.equal(data.reads, 4);
      }

      assert.deepEqual(
        body.questions.map((q) => q.id),
        ids,
      );
      sample[i].push(data);
    }
  const summary = sample.map((list, i) => ({
    side: i ? "nachher" : "vorher",
    read: list[0].firstReads,
    warmReads: (list[0].reads - list[0].firstReads) / 5,
    editorialCold: median(list.map((x) => x.cold)),
    editorialWarm: median(list.map((x) => x.warm)),
    httpWarm: median(net[i]),
    ...sizes[i],
  }));
  console.table(summary);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "kurztraining.json"), JSON.stringify({ summary, sample, net }, null, 2));
}
(process.argv[2] === "local" ? local() : main()).catch((e) => {
  console.error(e.stack.slice(0, 600));
  process.exitCode = 1;
});
