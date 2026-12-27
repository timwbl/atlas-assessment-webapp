const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
require("./ux/ts-loader.cjs");

async function run() {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync("lib/summaryDownloads.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  const requests = [], handoffs = [];
  let session = { user: { id: "first" }, access_token: "first-session" };
  let fetchFile = () => new Response("example");
  let retry = false;
  const client = {
    isSupabaseConfigured: () => true,
    getStoredSession: () => session,
    ensureSession: async () => session,
    publicStorageUrl: (_, path) => "https://example.invalid/" + path,
    restRequest: async (route, init, token) => {
      requests.push({ route, body: JSON.parse(init.body), token, givenToBrowser: handoffs.length });
      if (retry) { retry = false; throw new Error("Lost response"); }
    }
  };
  const document = {
    createElement: () => ({ click() { handoffs.push(this.download); }, remove() {} }),
    body: { appendChild() {} }
  };
  vm.runInNewContext(code, {
    module, exports: module.exports, document, Blob, URL, crypto: globalThis.crypto,
    require: name => name === "./supabaseClient" ? client : name === "./blockRegistry" ? require("../lib/blockRegistry") : {},
    fetch: (...args) => fetchFile(...args), process: { env: {} },
    window: { setTimeout: fn => fn() }
  });
  const spring = module.exports.altfragenDocumentBlocksForSemester("FS2027");
  assert.deepEqual(Array.from(spring, b=>b.canonicalBlockId), ["j2-block4","j2-block5","j2-block6"]);
  for (const block of spring) {
    const assignment = module.exports.createAltfragenBlockAssignment([block.id]);
    assert.equal(assignment.blockId, "altfragen-FS2027-block-" + block.canonicalBlockId.slice(-1));
    assert.equal(module.exports.altfragenDocumentBlocks(assignment)[0].canonicalBlockId, block.canonicalBlockId);
  }
  const send = module.exports.triggerSummaryDownload;
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const file = { id: "example", filePath: "test.pdf", updatedAt: "2026-12-16T00:00:00Z", fileName: "test.pdf", fileSize: 7 };
  const library = (f = file) => send(f, undefined, "library");
  await send(file); // admin test / unrelated area
  assert.equal(requests.length, 0);
  await library();
  await tick();
  assert.equal(requests.length, 1);
  const first = requests[0];
  assert.equal(first.route, "rpc/atlas_record_download");
  assert.equal(first.token, "first-session");
  assert.equal(first.givenToBrowser, 2);
  assert.deepEqual(Object.keys(first.body).sort(), ["document_id", "document_updated_at", "event_key", "received_bytes"]);
  assert.equal(first.body.received_bytes, 7);
  assert.equal(first.body.document_id, file.id);
  const parts = { ...file, fileName: "test.apkg", fileSize: 14, filePath: "atlas-chunks-v1:" +
    JSON.stringify({ kind: "chunks", parts: ["a", "b"], fileSize: 14, fileType: "application/octet-stream" }) };
  retry = true;
  await library(parts);
  await tick();
  assert.equal(requests.length, 3);
  assert.deepEqual(requests[1].body, requests[2].body);
  assert.notEqual(first.body.event_key, requests[1].body.event_key);
  assert.equal(requests[1].body.received_bytes, 14);
  fetchFile = () => new Response("short");
  await assert.rejects(library(), /unvollständig/);
  await assert.rejects(library(parts), /unvollständig/);
  fetchFile = () => new Response(null, { status: 403 });
  await assert.rejects(library());
  await assert.rejects(library(parts));
  assert.equal(handoffs.length, 3);
  fetchFile = () => {
    session = { user: { id: "other" }, access_token: "other-session" };
    return new Response("example");
  };
  await library();
  session = null;
  await library();
  await tick();
  assert.equal(handoffs.length, 5);
  assert.equal(requests.length, 3);
  console.log("Passed: PDF, multipart Anki, incomplete files, retry ID, test downloads, guest and account switch.");
}
// Verify both new databases and upgrades from the previous four-semester schema.
async function checkSemesters() {
  const { PGlite } = require("@electric-sql/pglite");
  const db = new PGlite();
  const schema = fs.readFileSync("supabase/schema.sql", "utf8");
  const upgrade = fs.readFileSync("supabase/year-three.sql", "utf8");
  const { blockRegistry } = require("../lib/blockRegistry");
  const tables = schema.slice(schema.indexOf("create table if not exists public.summary_downloads"),
    schema.indexOf("create table if not exists public.assessment_reviews"));
  async function insert(b) {
    await db.query("insert into summary_downloads (id,title,semester,block_id,block_title,file_name,file_type,file_size) values ($1,$2,$3,$1,$2,'test.pdf','application/pdf',1)",
      [b.downloadId,b.label,b.term]);
    await db.query("insert into assessment_block_recommendations (id,semester,block_id,block_title) values ($1,$2,$1,$3)",
      [b.downloadId,b.term,b.label]);
  }
  try {
    await db.exec(tables);
    for (const b of blockRegistry) await insert(b);
    await db.exec("drop table summary_downloads,summary_links,assessment_block_recommendations");
    await db.exec(tables.replaceAll(", 'HS2027', 'FS2028'", ""));
    for (const b of blockRegistry.filter(b => b.year < 3)) await insert(b);
    await assert.rejects(insert(blockRegistry.at(-1)), /semester_check/);
    await db.exec(upgrade);
    for (const b of blockRegistry.filter(b => b.year === 3)) await insert(b);
    await db.exec(upgrade);
    for (const table of ["summary_downloads", "assessment_block_recommendations"]) {
      assert.equal((await db.query("select id from "+table)).rows.length,blockRegistry.length);
      await assert.rejects(db.exec("update "+table+" set semester='unknown'"), /semester_check/);
    }
    console.log("PostgreSQL: all six semesters, existing documents, repeat upgrade and invalid terms verified.");
  } finally { await db.close(); }
}
run().then(checkSemesters).catch(error => { console.error(error); process.exitCode = 1; });
