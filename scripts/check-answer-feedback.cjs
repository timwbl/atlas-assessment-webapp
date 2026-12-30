// Existing, unchanged lecture files can still be read. New or revised active
// catalogues must supply explanations before going into a production build.
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const ts = require("typescript");
require.extensions[".ts"] = (mod,file) => mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}
}).outputText,file);
const {validateAssessment,explanationErrors} = require("../lib/assessmentValidator");
const original = require("./legacy-question-files.json");
const {assessmentBytes, assessmentFiles, assessmentPath} = require("../lib/assessmentFiles");
const paths = process.argv.length>2 ? process.argv.slice(2) : assessmentFiles().map(assessmentPath);
for(const file of paths) {
  const bytes = assessmentBytes(file, fs.readFileSync(file));
  if (process.argv.length===2 && original[path.basename(file)]===createHash("sha256").update(bytes).digest("hex")) continue;
  const raw=JSON.parse(bytes.toString("utf8"));
  for(const catalog of Array.isArray(raw) ? raw : [raw]) {
    const result=validateAssessment(catalog);
    const errors=!result.ok ? result.errors : result.value.active ? explanationErrors(result.value) : [];
    if (errors.length) {
      console.error(file,errors.length,"Fehler",errors.slice(0,5));
      process.exitCode=1;
    }
  }
}
