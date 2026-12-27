const assert = require('node:assert/strict');
const path = require('node:path');
const root = process.argv[2];
const downloads = require(path.join(root, 'summaryDownloads.js'));
const cloud = require(path.join(root, 'supabaseClient.js'));
const links = require(path.join(root, 'summaryLinks.js'));
const local = new Map();
global.window = {localStorage: {getItem: key => local.get(key) ?? null}, sessionStorage: {getItem: () => null}};
cloud.isSupabaseConfigured = () => false;
const doc = (id, semester, block, date = '2026-12-08') => ({id, semester, blockId: `${semester}-block-${block}`, title: `Block ${block} - Zusammenfassung`, blockTitle: `Block ${block}`, description: '', fileName: `${id}.pdf`, uploadDate: date});
const assessment = (block, id = 'assessment_j2_block2_test') => ({id, block, lectureCode: 'KV01', title: 'Grundlagen', sourceSummary: ''});
const old = doc('old', 'HS2025', 2, '2026-12-10');
const current = doc('current', 'HS2026', 2);
const a = assessment('J2 Block 2');
let available = [old, current, doc('other', 'HS2026', 1)];
downloads.loadSummaryDownloads = async () => available;
function manual(summaryId, blockId = old.blockId) {
 local.set('atlas-summary-links-v1', JSON.stringify([{id:a.id, assessmentId:a.id, lectureCode:a.lectureCode, assessmentTitle:a.title, summaryId, blockId, pageStart:42, pageEnd:45, createdAt:'2026-01-01', updatedAt:'2026-12-10'}]));
}
(async () => {
 assert.deepEqual(links.findCandidateSummaries(a, available).map(d=>d.id), ['current'], 'Newest upload cannot cross study years');
 assert.equal((await links.resolveSummaryLink(a)).summary.id, 'current');
 manual('old');
 let r = await links.resolveSummaryLink(a);
 assert.equal(r.summary.id, 'current'); assert.equal(r.source, 'block'); assert.equal(r.pageStart, undefined, 'Old page numbers must not survive a year change');
 manual('deleted', current.blockId);
 r = await links.resolveSummaryLink(a);
 assert.equal(r.summary.id, 'current'); assert.equal(r.exact, false, 'Deleted manual PDF cannot transfer page numbers to a replacement');
 manual('current', current.blockId);
 r = await links.resolveSummaryLink(a);
 assert.equal(r.source, 'manual'); assert.equal(r.pageStart, 42);
 assert.deepEqual(links.findCandidateSummaries(assessment('Block 2','assessment_j1_s1_block2_test'), available).map(d=>d.id), ['old']);
 assert.deepEqual(links.findCandidateSummaries(assessment('Block 2'), available).map(d=>d.id), ['current'], 'Explicit J2 identity survives a generic block label');
 available = [doc('old3','HS2025',3), doc('current3','HS2026',3)]; local.clear();
 assert.equal((await links.resolveSummaryLink(assessment('J2 Block 3'))).summary.id,'current3');
 available = [available[0]];
 assert.equal(await links.resolveSummaryLink(assessment('J2 Block 3')),null,'No older year fallback if the current summary is absent');
 assert.deepEqual(links.findCandidateSummaries(assessment('J2 Block 4'),[doc('old4','HS2025',4),doc('next4','FS2027',4)]).map(d=>d.id),['next4']);
 assert.deepEqual(links.findCandidateSummaries(a,[{...current,semester:'HS2025'}]),[],'Inconsistent semester metadata is rejected');
 assert.deepEqual(links.findCandidateSummaries(a,[{...current,blockId:'altfragen-HS2026-block-2'}]),[]);
 const third = [doc('old9','FS2026',9), ...['9a','9b',10].map(n=>doc('new'+n,'FS2028',n))];
 for (const n of ['9a','9b',10]) {
   assert.deepEqual(links.findCandidateSummaries(assessment('J3 Block '+n, 'assessment_j3_block'+n+'_kv01'), third).map(d=>d.id),['new'+n]);
 }
 const existing = {summaryId:'old',pageStart:42,pageEnd:45,sectionTitle:'Alter Abschnitt'};
 const draft = links.createDraftSummaryLink(a,current,existing);
 assert.equal(draft.pageStart,undefined); assert.equal(draft.pageEnd,undefined); assert.equal(draft.sectionTitle,a.title);
 assert.equal(links.createDraftSummaryLink(a,current,{...existing,summaryId:'current'}).pageStart,42);
 assert.throws(()=>links.createDraftSummaryLink(a,old),/anderen Fachsemester/);
 console.log('Stoffverknüpfungen: Jahres- und Blocktrennung, manuelle Seiten, fehlende PDFs und Semesterwechsel geprüft.');
})().catch(error=>{console.error(error);process.exitCode=1;});
