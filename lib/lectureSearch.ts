import { autumnSeries, compareAssessmentsByNumber, getAssessmentSubject, isThirdYearAutumn } from "./assessmentCatalog";
import { blockTitle } from "./blockRegistry";
import type { AssessmentSummary } from "./types";

// Treat a lecture identifier as a structured field. "KV1" must never match KV16,
// a neighbouring lecture's tags, or a KVB, KVC, KVP or KVSW series.
const series = "(?:KVBS|KVSW|KVB|KVC|KVP|KV|SV|SCIV|FPC|FPB|FPP|FPREG|FPNERV|FPPSIGNAL|FPMOL|FP|SE)";
const autumn = "(?:" + autumnSeries.join("|") + ")";
const makePattern = (series: string) => new RegExp("^(" + series + ")[\\s._–—-]*([0-9]+)(?:\\s*[/+&–—-]\\s*(?:(?:("+series+"))[\\s._-]*)?([0-9]+))?(?=$|\\s)", "i");
const codePattern = makePattern(series);
const autumnPattern = makePattern(autumn);
const bareAutumnSeries = new RegExp("^" + autumn + "$", "i");
const bareSeries = new RegExp("^"+series+"$","i");

export function searchWords(value: string) {
  return value.toLocaleLowerCase("de-CH").normalize("NFC")
    .replace(/ß/g, "ss").replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u")
    .normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(/β/g, "beta").replace(/α/g, "alpha")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim();
}

export function lectureParts(value: string, includeAutumn = false) {
  const clean = value.toUpperCase().trim().replace(/^([A-Z]+)\s*(?:NR\.?|#)\s*(?=\d)/,"$1");
  const m = codePattern.exec(clean) || (includeAutumn ? autumnPattern.exec(clean) : null);
  if (!m) return { code: "", codes: [] as string[], rest: clean, series: bareSeries.test(clean) || (includeAutumn && bareAutumnSeries.test(clean)) ? clean : "" };
  // In Bern, HAE02 FP (transfusion) and HAE2 (haemostasis) are distinct.
  const code = (name: string, value: string) =>
    includeAutumn && name === "HAE" && /^0[23]$/.test(value) ? name + value : name + Number(value);
  const codes = [code(m[1], m[2])];
  if (m[4]) codes.push(code(m[3] || m[1], m[4]));
  return { code: codes.join("/"), codes, rest: clean.slice(m[0].length).trim(), series:m[1] };
}

export function learningTag(tag:string) {
  const t=tag.trim();
  return !!t && !/^(?:j(?:ahr)?\s*\d+|(?:sj|hs|fs|emc|mc|block|semester|studienjahr)\s*\d+(?:\/\d+)?|typ\s*a|k-?prim|selbsttest(?:fragen)?|selftest|altfragen?|atlas|quelle|review|(?:\d+\.\s*)?studienjahr|übungsfragen?)$/i.test(t)
    && !/\.(?:pdf|pptx?|docx?|srt|vtt|json)\b|(?:untertitel|redaktionell|bearbeitungsstand|dateiname)/i.test(t)
    && !(lectureParts(t).code && !lectureParts(t).rest);
}

type SearchFields = { code: ReturnType<typeof lectureParts>; title: string; terms: string };
const fields = new WeakMap<AssessmentSummary, SearchFields>();
function index(a:AssessmentSummary) {
  const cached=fields.get(a);
  if (cached) return cached;
  const title=searchWords(a.title);
  const keywords=[a.title,getAssessmentSubject(a),...(isThirdYearAutumn(a.block) ? [a.lectureCode] : []),blockTitle(a.block),...a.tags.filter(learningTag)];
  const row={code:lectureParts(a.lectureCode, isThirdYearAutumn(a.block)), title, terms:searchWords(keywords.join(" "))};
  fields.set(a,row);
  return row;
}

export function searchLectures(items: AssessmentSummary[], value: string) {
  const query=lectureParts(value, items.some(item => isThirdYearAutumn(item.block)));
  const terms=searchWords(query.rest);
  const words=terms.split(" ").filter(Boolean);
  if (!value.trim()) return [...items].sort((a,b)=>a.block.localeCompare(b.block,"de",{numeric:true})||compareAssessmentsByNumber(a,b));
  if(!terms&&!query.code)return [];
  const ranked=items.flatMap(item=>{
    const row=index(item);
    if (query.code && !query.codes.every(code=>row.code.codes.includes(code))) return [];
    if (query.series && !query.code) {
      const sameSeries = row.code.series === query.series || item.lectureCode.trim().toUpperCase() === query.series;
      if (!sameSeries) {
        if (!isThirdYearAutumn(item.block)) return [];
        const segments = [...row.code.codes, ...item.lectureCode.toUpperCase().split("/")];
        if (!segments.some(part => part.trim().replace(/\d+$/, "") === query.series)) return [];
      }
    } else if(!words.every(word=>row.terms.includes(word)))return [];
    const rank=query.code ? Number(query.code!==row.code.code)
      : row.title===terms ? 0 : row.title.startsWith(terms)?1:row.title.includes(terms)?2:3;
    return [{item,rank}];
  });
  return ranked.sort((a,b)=>a.rank-b.rank ||
    (query.code ? a.item.block.localeCompare(b.item.block,"de",{numeric:true}) : 0)
    || compareAssessmentsByNumber(a.item,b.item)).map(x=>x.item);
}
