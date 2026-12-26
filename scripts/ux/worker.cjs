// Deterministic service worker checks with a deliberately blocked disk.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const origin = "https://atlas.test";
const listeners = {};
const entries = new Map();
let release, response;
const disk = new Promise((resolve) => {
  release = resolve;
});
const cache = {
  async put(req, res) {
    await disk;
    entries.set(req.url, res);
  },
  async match(req) {
    return entries.get(req.url)?.clone();
  },
  async delete(req) {
    return entries.delete(req.url);
  },
};
vm.runInNewContext(fs.readFileSync("public/sw.js", "utf8"), {
  self: {
    location: { origin },
    addEventListener: (name, fn) => {
      listeners[name] = fn;
    },
  },
  caches: { open: async () => cache },
  async fetch() {
    if (!response) throw Error("offline");
    return response;
  },
  URL,
  Request,
  Response,
  Headers,
});
function dispatch(path, init) {
  const request = new Request(new URL(path, origin), init);
  let answer, stored;
  listeners.fetch({
    request,
    respondWith(p) {
      answer = p;
    },
    waitUntil(p) {
      stored = p;
    },
  });
  assert.equal(!!answer, !!stored);
  return { answer, stored };
}
async function main() {
  const path = "/api/assessments/summaries?semester=HS2026";
  for (const p of [
    "/api/altfragen/kataloge?view=readiness&family=mc1",
    "/api/admin/access",
    "/api/assessments/ekp-summary",
    "/_next/static/test.js",
    "https://other.test/atlas-logo.svg",
  ])
    assert.equal(dispatch(p).answer, undefined);
  assert.equal(dispatch(path, { method: "POST" }).answer, undefined);
  response = new Response("public");
  const first = dispatch(path);
  // A slow write must not delay the first byte or the next response.
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error("response waited for disk")), 1000);
  });
  try {
    assert.equal(await (await Promise.race([first.answer, timeout])).text(), "public");
    response = new Response("new", { headers: { "Cache-Control": "private, no-store" } });
    const second = dispatch(path);
    assert.equal(await (await Promise.race([second.answer, timeout])).text(), "new");
    assert.equal(entries.size, 0);
    release();
    await Promise.all([first.stored, second.stored]);
    assert.equal(entries.size, 0);
  } finally {
    clearTimeout(timer);
    release();
  }
  response = new Response("private", { headers: { "Cache-Control": "private" } });
  await dispatch(path).stored;
  response = new Response("signed");
  await dispatch(path, { headers: { Authorization: "Bearer synthetic" } }).stored;
  assert.equal(entries.size, 0);
  response = new Response("current");
  await dispatch(path).stored;
  response = null;
  const offline = await dispatch(path).answer;
  assert.equal(offline.headers.get("x-atlas-cache"), "offline");
  assert.equal(await offline.text(), "current");
  assert.equal((await dispatch(path.replace("HS2026", "HS2025")).answer).type, "error");
  console.log("Offline fallback, scope, private requests, asynchronous writes and invalidation passed.");
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
