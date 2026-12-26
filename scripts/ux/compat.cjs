// Shared learning UI only. Read two committed trees without updating either
// branch, the index, refs or any admin component.
const fs = require("node:fs"),
  path = require("node:path"),
  cp = require("node:child_process");
const assert = require("node:assert/strict"),
  postcss = require("postcss");
const ts = require("typescript"),
  Module = require("node:module"),
  React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { target } = require("./fixture.cjs");
require("./ts-loader.cjs");
const { validateAssessment } = require("../../lib/assessmentValidator");
const { canRestore } = require("../../lib/roundStart");
const { sameContent, versionHeaders, reportTarget } = require("../../lib/roundContent");
const { stableOptionId, optionKey, isQuestionCorrect } = require("../../lib/score");
const { createSessionQuestions } = require("../../lib/sessionQuestions");
const output = path.resolve(process.env.UX_OUTPUT || "../outputs/ATLAS-UX", "messungen");
const git = (...args) => cp.execFileSync("git", args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
const base = "b3b8604";
const editorial = process.env.UX_COMPARE;
assert.equal(git("branch", "--show-current").trim(), "feature/atlas-ux-performance");
const learning = [
  ...new Set(
    (git("diff", "--name-only", base) + "\n" + git("ls-files", "--others", "--exclude-standard"))
      .trim()
      .split("\n")
      .filter(Boolean),
  ),
].sort();
const direct = learning.filter((f) =>
  /^((app\/(api\/)?admin|components\/[Aa]dmin|lib\/editorial|supabase|public\/assessments)\/|components\/Admin|lib\/appVersion\.ts)/.test(
    f,
  ),
);
assert.deepEqual(direct, []);
const expectedVersion = require("../../package.json").version;
for (const name of ["package.json", "package-lock.json"]) {
  const prior = JSON.parse(git("show", base + ":" + name));
  prior.version = expectedVersion;
  // The read-only index is the only approved change to the build scripts.
  if (name === "package.json") prior.scripts.prebuild = "node scripts/ux/build-index.cjs";
  if (prior.packages) prior.packages[""].version = expectedVersion;
  assert.deepEqual(JSON.parse(fs.readFileSync(name, "utf8")), prior);
}
assert.ok(fs.readFileSync("VERSIONING.md", "utf8").split("\n")[2].includes(expectedVersion));
const styles = {};
for (const file of ["app/globals.css", "app/atlas-design-system.css", "app/atlas-interface.css"]) {
  const adminRules = (s) => {
    const list = [];
    postcss.parse(s).walkRules((r) => {
      if (/admin|editorial|redaktion/i.test(r.selector)) {
        const at = [];
        for (let node = r.parent; node; node = node.parent)
          if (node.type === "atrule") at.push(node.name + " " + node.params);
        list.push([at, r.toString().replace(/\s+/g, " ")]);
      }
    });
    return list;
  };
  const original = adminRules(git("show", base + ":" + file)),
    current = adminRules(fs.readFileSync(file, "utf8"));
  assert.deepEqual(current, original, file);
  styles[file] = current.length;
}
function ranges(file, ref) {
  const text = git("diff", "--unified=0", base, ...(ref ? [ref] : []), "--", file);
  return [...text.matchAll(/^@@ -(\d+)(?:,(\d+))? /gm)].map((m) => [+m[1], +m[1] + Math.max(+m[2] || 1, 1) - 1]);
}
const other = editorial ? git("diff", "--name-only", base, editorial).trim().split("\n") : [];
const shared = learning
  .filter((f) => other.includes(f))
  .map((file) => {
    const own = ranges(file),
      theirs = ranges(file, editorial);
    const joint = own.filter(([s, e]) => theirs.some(([a, b]) => a <= e + 1 && s <= b + 1));
    return { file, near: joint.length, own: own.length, editorial: theirs.length };
  });
const fake = "f".repeat(32);
const original = target.questions.find((q) => q.type === "KPRIM");
const synthetic = {
  ...original,
  contentVersion: fake,
  options: original.options.map((o) => ({ ...o, correct: false })),
};
const validate = (q) => validateAssessment({ ...target, contentVersion: fake, questions: [q] });
const valid = validate(synthetic);
assert.equal(valid.ok, true);
assert.ok(valid.warnings.some((w) => w.includes("4 falsche")));
const zeros = { kprim: Object.fromEntries(synthetic.options.map((o) => [optionKey(o), false])) };
assert.ok(isQuestionCorrect(synthetic, zeros));
for (const correct of ["false", undefined, 0]) {
  assert.equal(
    validate({ ...synthetic, options: synthetic.options.map((o, i) => (i ? o : { ...o, correct })) }).ok,
    false,
  );
}
assert.equal(validate({ ...synthetic, options: synthetic.options.map((o) => ({ ...o, id: "a" })) }).ok, false);
assert.equal(validate({ ...synthetic, type: "A" }).ok, false);
assert.throws(() => versionHeaders({ contentVersion: "broken" }));
assert.throws(() => versionHeaders({ sourceVersions: { kv16: "wrong" } }));
assert.equal(sameContent({ ...target, contentVersion: fake }, { contentVersion: "a".repeat(32) }), false);
assert.equal(
  canRestore(target, {
    assessmentId: target.id,
    questionOrder: [original.id],
    currentQuestionIndex: 0,
    contentVersion: fake,
  }),
  false,
);
assert.deepEqual(versionHeaders({}), {});
const file = path.resolve("components/QuestionRenderer.tsx");
const code = ts
  .transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  })
  .outputText.replaceAll('"@/lib/score"', '"../lib/score"');
const testRenderer = new Module(file, module);
testRenderer.filename = file;
testRenderer.paths = Module._nodeModulePaths(path.dirname(file));
testRenderer._compile(code, file);
let highlights = 0;
for (const q of [original, target.questions.find((q) => q.type === "A")])
  for (let trial = 0; trial < 6; trial++) {
    const [question] = createSessionQuestions([q]);
    const selected = stableOptionId(question.options[trial % q.options.length]);
    const render = (extra) =>
      renderToStaticMarkup(
        React.createElement(testRenderer.exports.QuestionRenderer, { question, onChange: () => {}, ...extra }),
      );
    assert.doesNotMatch(render({}), /data-reported|Gemeldet/);
    const text = render({ highlighted: [selected] });
    assert.ok(text.includes('data-reported-option="' + selected + '"'));
    assert.equal((text.match(/Gemeldet/g) || []).length, 1);
    const context = reportTarget(
      target,
      { ...question, sourceAssessmentId: "source", sourceQuestionId: "question", sourceVersion: fake },
      true,
    );
    assert.equal(context.sourceVersion, fake);
    assert.equal(context.assessmentId, "source");
    assert.equal(context.questionId, "question");
    assert.equal(context.options, question.options);
    highlights++;
  }
const result = {
  base: git("rev-parse", base).trim(),
  compare: editorial && git("rev-parse", editorial).trim(),
  learning: learning.length,
  other: other.length,
  direct,
  styles,
  shared,
  highlights,
};
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, "ueberschneidungen.json"), JSON.stringify(result, null, 2) + "\n");
console.log(result.learning, result.other, result.shared.length, result.styles, highlights);
console.log(shared.map((x) => x.file + " " + x.near).join("\n"));
