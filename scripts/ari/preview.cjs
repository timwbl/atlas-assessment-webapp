// Offline preview only. This entry is never imported by Next.
const fs = require("node:fs"), path = require("node:path"), esbuild = require("esbuild");
const read = name => fs.readFileSync(name, "utf8");
const fixtures = {
  "next/link": `export const useLinkStatus=()=>({pending:false});
    export default function Link({children,href,prefetch,onNavigate,...rest}) {
      return <a {...rest} href="#" onClick={e=>{e.preventDefault(); window.demo.go(href==="/" ? "/" : "/quiz/ari")}}>{children}</a>
    }`,
  "next/navigation": 'export const usePathname=()=>window.demo.path; export const useRouter=()=>({});',
  "UserStudyProvider": "export const useUserStudyContext=()=>window.demo.study;",
  "useMobileLearningData": "export const useMobileLearningData=()=>window.demo.learning;",
  "useExamSupplement": "export const useExamSupplement=()=>({catalogs:[],pending:false});",
  "useReadinessPreview": "export const useReadinessPreview=()=>null;",
  "useRoundReadiness": "export const useRoundReadiness=()=>({capture(){},forAttempt(){}});",
  "AssessmentReviewPrompt": "export const AssessmentReviewPrompt=()=>null;",
  "CompletedAssessmentPdfExport": "export const CompletedAssessmentPdfExport=()=>null;",
  "QuestionReports": "export const ReportQuestion=()=>null;",
  "ChristmasDeal": "export const ChristmasDeal=()=>null;",
  "SummaryLinkPanel": "export const SummaryLinkButton=()=>null;",
};
async function build() {
  const output = await esbuild.build({
    entryPoints: ["scripts/ari/preview.jsx"], bundle: true, write: false, outdir: ".atlas-build/ari",
    loader: {".module.css":"local-css", ".svg":"dataurl"}, target: "es2022", jsx: "automatic",
    minify: true, define: {"process.env.NODE_ENV": '"production"', "process.env": "{}"},
    plugins: [{ name:"fixtures", setup(b) {
      b.onResolve({filter:/.*/},args=>{
        if (args.path.startsWith("/assets/")) return {path:path.resolve("public"+args.path)};
        const name=args.path.startsWith("next/") ? args.path : path.basename(args.path);
        if (fixtures[name]) return {path:name, namespace:"fixture"};
      });
      b.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:fixtures[args.path],loader:"jsx",resolveDir:process.cwd()}));
      b.onLoad({filter:/\/(supabaseClient|cloudProgress)\.ts$/},args=>{
        const fake = args.path.endsWith("cloudProgress.ts")
          ? "export async function saveAriPreference(owner:string,on:boolean){return window.demo.save(owner,on)}; export const syncAssessmentProgress=async()=>true;"
          : "export function getStoredSession(){return window.demo?.session||null}";
        const original=read(args.path).replace("export function getStoredSession(", "function unusedSession(")
          .replace("export async function saveAriPreference(", "async function unusedSave(")
          .replace("syncAllProgress, syncAssessmentProgress, resetCloudProgress","syncAllProgress, resetCloudProgress");
        return {contents:original+"\n"+fake,loader:"ts"};
      });
    }}],
  });
  const css = await require("postcss")([require("tailwindcss")("./tailwind.config.ts")])
    .process(read("app/globals.css"), {from:"app/globals.css"});
  const styles = [css.css,read("app/atlas-design-system.css"),read("app/atlas-interface.css"),output.outputFiles.find(f=>f.path.endsWith(".css")).text,
    read("scripts/ari/preview.css")].join("\n");
  const js=output.outputFiles.find(f=>f.path.endsWith(".js")).text.replaceAll("</script", "<\\/script");
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
    <title>ATLAS · ARI</title><style>${styles}</style></head>
    <body><div id="root"></div><script>${js}</script></body></html>`;
  const destination=process.argv[2] || ".atlas-build/ari/ATLAS-ARI.html";
  fs.mkdirSync(path.dirname(destination), {recursive:true});
  fs.writeFileSync(destination,html);
  console.log(destination, html.length);
}
build().catch(err=>{console.error(err);process.exitCode=1});
