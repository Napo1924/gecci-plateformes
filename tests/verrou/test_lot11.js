// Lot 8 (audit interne complet : dossier, échantillon selon le risque, liste de contrôle, entretiens, constats, piste d’audit, auditeurs) : même banc d’essai que test_ui.js.
// Test de bout en bout du verrou des modules : vraie page HTML (jsdom) + vraie base Postgres locale avec la migration.
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');
const nodeCrypto = require('crypto');
const { makeClient, runAs, pool } = require('./fakesupa');
const REPO = require('path').resolve(__dirname, '../..') + '/';
const U = { 'admin@test': '00000000-0000-0000-0000-00000000000a', 'editeur@test': '00000000-0000-0000-0000-00000000000e' };
const START = '/* >>> MODULE VERROU DES MODULES SENSIBLES';
let pass = 0, fail = 0; const res = [];
const ok = (cond, label) => { if (cond) pass++; else fail++; res.push((cond ? 'OK   ' : 'ÉCHEC ') + label); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function su(sql, p) { const c = await pool.connect(); try { return (await c.query(sql, p)).rows; } finally { c.release(); } }

async function open(file, email, type) {
  let html = fs.readFileSync(REPO + file, 'utf8');
  const hook = type === 'A'
    ? 'window.__T = { get S() { return S; }, go: (p) => go(p), put: (...a) => put(...a), saveCfg: (...a) => saveCfg(...a), derive: () => derive(), NAV, PAGES, get REF() { return REF; } };\n'
    : 'window.__T = { get S() { return S; }, go: (p, a) => go(p, a), put: (...a) => put(...a), merge: (...a) => merge(...a), PAGES };\n';
  if (!html.includes(START)) throw new Error('module absent de ' + file);
  html = html.replace(START, hook + START);
  html = html.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase[^"]*"><\/script>/, '');
  const errors = []; const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e.message || e))); vc.on('error', e => errors.push(String(e)));
  const toasts = [];
  const dom = new JSDOM(html, { url: 'https://gecci-plateformes.onrender.com/' + file, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.supabase = { createClient: () => avecStockage(makeClient(U, () => email), email) };
      w.DecompressionStream = DecompressionStream; w.Response = Response; w.TextDecoder = TextDecoder;
      if (!w.Blob.prototype.arrayBuffer) w.Blob.prototype.arrayBuffer = function () { return new Promise((ok) => { const r = new w.FileReader(); r.onload = () => ok(r.result); r.readAsArrayBuffer(this); }); };
      w.scrollTo = () => { }; w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() { }, removeListener() { }, addEventListener() { } }));
      if (!w.crypto.randomUUID) w.crypto.randomUUID = () => nodeCrypto.randomUUID();
      w.HTMLCanvasElement.prototype.getContext = () => null;
      const obs = new w.MutationObserver(() => { const t = w.document.getElementById('toast') || w.document.querySelector('.toast'); if (t && t.textContent && toasts[toasts.length - 1] !== t.textContent) toasts.push(t.textContent); });
      w.addEventListener('DOMContentLoaded', () => obs.observe(w.document.body, { subtree: true, childList: true, characterData: true, attributes: true }));
    } });
  const w = dom.window;
  for (let i = 0; i < 100; i++) { await sleep(100); if (w.__VM && w.__VM.charge && w.__T) break; }
  await sleep(600);
  return { w, errors, toasts, doc: w.document, close: () => w.close() };
}
const pageHTML = (p) => (p.doc.querySelector('#page') || p.doc.querySelector('#main') || p.doc.body).innerHTML;

async function seed() {
  await su(`truncate ra_module_access, palm_module_access, iso_module_access, ra_journal, palm_journal, iso_journal, ra_docs, palm_docs, iso_docs, ra_members, palm_members, iso_members cascade;
            delete from ra_groups; delete from palm_groups; delete from iso_groups;`).catch(async () => {
    await su('alter table palm_docs disable trigger palm_docs_nodel; alter table iso_docs disable trigger iso_docs_nodel; alter table palm_journal disable trigger palm_journal_ro; alter table iso_journal disable trigger iso_journal_ro');
    await su(`delete from ra_module_access; delete from palm_module_access; delete from iso_module_access; delete from ra_journal; delete from palm_journal; delete from iso_journal; delete from ra_docs; delete from palm_docs; delete from iso_docs; delete from ra_members; delete from palm_members; delete from iso_members; delete from ra_groups; delete from palm_groups; delete from iso_groups;`);
    await su('alter table palm_docs enable trigger palm_docs_nodel; alter table iso_docs enable trigger iso_docs_nodel; alter table palm_journal enable trigger palm_journal_ro; alter table iso_journal enable trigger iso_journal_ro');
  });
  await su(`insert into auth.users(id,email) values ($1,'admin@test'),($2,'editeur@test') on conflict do nothing`, [U['admin@test'], U['editeur@test']]);
  const A = U['admin@test'];
  const g = (await runAs(A, `select public.ra_create_group('Coop test') g`)).data[0].g;
  await runAs(A, `select public.ra_add_member($1,'editeur@test','editeur')`, [g]);
  await runAs(A, `insert into ra_docs(group_id,collection,id,data) values ($1,'config','main','{"structure":"Coop test","code":"COOP-T","prixOfficiel":1200,"primeMin":64}'),
    ($1,'producteurs','P1','{"id":"P1","nom":"Kouassi","prenoms":"Ama","statut":"Actif","village":"Doké","sexe":"F"}'),
    ($1,'producteurs','P2','{"id":"P2","nom":"Yao","prenoms":"Konan","statut":"Actif","village":"Doké","sexe":"H"}'),
    ($1,'primes','V1','{"id":"V1","montant":125000,"date":"2026-11-02"}'),
    ($1,'cas','C1','{"id":"C1","statut":"Identifié","producteur":"P1"}'),
    ($1,'plaintes','PL1','{"id":"PL1","objet":"test"}'),
    ($1,'audits','AU1','{"id":"AU1","type":"Audit blanc","date":"2026-12-01","auditeur":"GEC-CI","perimetre":"Coop","nbNCmaj":0,"nbNCmin":2,"decision":"Prêt sous conditions","conclusion":"Deux NC mineures"}')`, [g]);
  const pg = (await runAs(A, `select public.palm_create_group('rspo','Groupe RSPO test') g`)).data[0].g;
  await runAs(A, `select public.palm_add_member($1,'editeur@test','editeur')`, [pg]);
  await runAs(A, `insert into palm_docs(group_id,collection,id,data) values ($1,'config','main','{"groupe":"Groupe RSPO test"}'),($1,'producteurs','P1','{"id":"P1","nom":"Yao"}'),($1,'plaintes','PL1','{"id":"PL1","objet":"plainte confidentielle"}')`, [pg]);
  const ig = (await runAs(A, `select public.iso_create_group('9001','Usine test') g`)).data[0].g;
  await runAs(A, `select public.iso_add_member($1,'editeur@test','editeur')`, [ig]);
  await runAs(A, `insert into iso_docs(group_id,collection,id,data) values ($1,'config','main','{"raison":"Usine test SA"}'),($1,'reg_RAP-Q-01','R1','{"constat":"secret"}'),($1,'reg_REG-Q-09','N1','{"nc":"libre"}')`, [ig]);
  await runAs(A, `select public.palm_create_group('hevea','Groupe hévéa test')`);
  for (const n of ['14001', '45001', '22000']) await runAs(A, `select public.iso_create_group($1,'Espace ' || $1)`, [n]);
  return { g, pg, ig };
}

const zlib = require('zlib');
// Stockage Supabase simulé : chaque dépôt est une vraie ligne de storage.objects, sous les règles RLS du compte connecté.
function avecStockage(client, email) {
  const uid = U[email];
  client.storage = { from: (bucket) => ({
    async upload(name, file, opt) { const r = await runAs(uid, `insert into storage.objects(bucket_id, name, metadata) values ($1,$2,$3)`, [bucket, name, JSON.stringify({ size: file.size, mimetype: opt && opt.contentType })]); return r.error ? { data: null, error: r.error } : { data: { path: name }, error: null }; },
    async createSignedUrl(name) { const r = await runAs(uid, `select name from storage.objects where bucket_id=$1 and name=$2`, [bucket, name]); return r.error || !r.data.length ? { data: null, error: { message: 'Object not found' } } : { data: { signedUrl: 'https://exemple.test/' + name }, error: null }; },
    async list() { return { data: [], error: null }; } }) };
  return client;
}
// Petit générateur de classeur .xlsx (zip « deflate ») pour les tests d'import
function xlsx(lignes) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const col = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const ss = []; const idx = (v) => { let i = ss.indexOf(v); if (i < 0) { ss.push(v); i = ss.length - 1; } return i; };
  const rows = lignes.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => v === '' || v == null ? '' : typeof v === 'number' ? `<c r="${col(c)}${r + 1}"><v>${v}</v></c>` : `<c r="${col(c)}${r + 1}" t="s"><v>${idx(String(v))}</v></c>`).join('')}</row>`).join('');
  const files = {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Notes" sheetId="1" r:id="rId2"/><sheet name="GMR 2026" sheetId="2" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="ws" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="ws" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`,
    'xl/worksheets/sheet2.xml': '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>notes</t></is></c></row></sheetData></worksheet>',
  };
  files['xl/sharedStrings.xml'] = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${ss.map(s => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`;
  const parts = [], cen = []; let off = 0;
  for (const [name, txt] of Object.entries(files)) {
    const raw = Buffer.from(txt), comp = zlib.deflateRawSync(raw), nm = Buffer.from(name), crc = zlib.crc32(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, comp); cen.push(ch, nm); off += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(cen); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
async function choisirFichier(p, buf, nom) {
  const inp = p.doc.querySelector('#gx-file'); const f = new p.w.File([buf], nom);
  Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new p.w.Event('change'));
  for (let i = 0; i < 50; i++) { await sleep(100); if (p.doc.querySelector('#gx-go') || /gx-bad/.test(p.doc.querySelector('#gx-step').innerHTML)) break; }
}
async function importer(p) { p.doc.querySelector('#gx-go').click(); for (let i = 0; i < 100; i++) { await sleep(100); if (p.doc.querySelector('#gx-fin')) break; } }
(async () => {
  await su(`delete from storage.objects; truncate gecci_notifications`);
  const ids = await seed(); const pg = ids.pg; const A = U['admin@test'], E = U['editeur@test'];
  await su(`insert into storage.buckets(id,name) values ('gecci-pro','gecci-pro') on conflict do nothing`);
  const hg = (await su(`select id from palm_groups where filiere='hevea'`))[0].id;
  await runAs(A, `select public.palm_add_member($1,'editeur@test','editeur')`, [hg]);
  await runAs(A, `insert into palm_docs(group_id,collection,id,data) values ($1,'config','main','{"structure":"Coop hévéa test","code":"COOP-HV","prixOfficiel":520}')`, [hg]);
  const pd = async (g, col) => (await su(`select id, data from palm_docs where group_id=$1 and collection=$2 order by id`, [g, col]));
  const up = (uid, g, col, id, data) => runAs(uid, `insert into palm_docs(group_id,collection,id,data) values ($1,$2,$3,$4) on conflict (group_id,collection,id) do update set data = excluded.data`, [g, col, id, JSON.stringify(data)]);

  /* ---------- base ---------- */
  ok(!!(await up(E, pg, 'gap', 'X', { code: 'X', statut: 'Conforme' })).error, 'Base : un éditeur ne peut pas déclarer un indicateur ISH « Conforme »');
  ok(!(await up(E, pg, 'gap', 'X', { code: 'X', statut: 'Partiellement conforme' })).error, 'Base : un éditeur évalue un indicateur');
  ok(!!(await up(E, hg, 'politiques', 'P', { titre: 't', validation: { par: 'moi' } })).error, 'Base : un éditeur ne peut pas vérifier un texte de la filière hévéa');
  ok(!!(await up(E, pg, 'cas', 'TE-0001', { age: 10 })).error, 'Base : le registre du travail des enfants est réservé au module Réclamations');
  ok(!(await up(A, pg, 'gap', 'X', { code: 'X', statut: 'Conforme', validation: { par: 'admin@test' } })).error, 'Base : l’administrateur valide un indicateur');

  /* ---------- RSPO, éditeur sans accès aux réclamations ---------- */
  let p = await open('rspo.html', 'editeur@test', 'A'); let T = p.w.__T; const dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  ok(/data-go="enfants"/.test(p.doc.querySelector('.nav').innerHTML), 'RSPO : page « Travail des enfants » au menu Social');
  T.go('enfants'); await sleep(200);
  ok(/Module réservé/.test(pageHTML(p)), 'RSPO : sans accès au module Réclamations, le registre des enfants est fermé');
  p.close();
  await runAs(A, `select public.palm_acces_donner($1,$2,'plaintes',true)`, [pg, E]);
  p = await open('rspo.html', 'editeur@test', 'A'); T = p.w.__T;
  // indicateurs ISH
  T.go('indicateurs'); await sleep(250); let h = pageHTML(p);
  ok(!/class="inp g-st"/.test(h) && /data-act="gxIndOuvrir"/.test(h), 'Indicateurs ISH : chaque indicateur s’ouvre dans sa fiche de preuve');
  const k = p.doc.querySelector('[data-act="gxIndOuvrir"]').dataset.k;
  p.doc.querySelector('[data-act="gxIndOuvrir"]').click(); await sleep(200);
  ok(![...p.doc.querySelector('#gx-i-st').options].some(o => o.text === 'Conforme') && p.doc.querySelector('[data-act="gxIndSoumettre"]').disabled, `Indicateur ${k} : pas de « Conforme » pour l’éditeur, soumission impossible sans document`);
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF preuve')], 'preuve.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('[data-act="gxIndPiece"]').click(); await sleep(1000);
  p.doc.querySelector('[data-act="gxIndSoumettre"]').click(); await sleep(1000);
  let g1 = (await pd(pg, 'gap')).find(r => r.data.code === k);
  ok(g1 && g1.data.pieces.length === 1 && g1.data.soumis && (await su(`select 1 from gecci_notifications where famille='palm' and titre like 'Indicateur ISH % à valider'`)).length === 1, 'Indicateur : document joint, soumis, administrateur notifié');
  // travail des enfants
  T.go('enfants'); await sleep(200);
  p.doc.querySelector('[data-act="gxCas"]:not([data-id])').click(); await sleep(200);
  p.doc.querySelector('#gx-c-i').value = 'K.A.'; p.doc.querySelector('#gx-c-a').value = '10'; p.doc.querySelector('#gx-c-act').value = 'Ramassage des régimes';
  p.doc.querySelector('[data-act="gxCasSave"]').click(); await sleep(400);
  ok(p.toasts.some(t => /prochain suivi/.test(t)), 'Enfant de 10 ans : travail des enfants, suivi obligatoire');
  p.doc.querySelector('#gx-c-ps').value = '2027-01-15'; p.doc.querySelector('[data-act="gxCasSave"]').click(); await sleep(1000);
  let cas = await pd(pg, 'cas');
  ok(cas.length === 1 && cas[0].data.qualification === 'Travail des enfants' && (await su(`select 1 from gecci_notifications where titre like 'Travail des enfants : cas%'`)).length === 1, 'Cas enregistré, qualifié « Travail des enfants », administrateur notifié');
  ok(p.w.GX.casPalm({ age: 15, menage: true, supervision: true, ecole: false, dangers: [] }).niv === 'Aide familiale permise' && p.w.GX.casPalm({ age: 16, dangers: [2] }).niv === 'Travail dangereux', 'Qualification : aide familiale permise sous conditions (ISH 3.2), travail dangereux sous 18 ans');
  // échantillon B1.1
  ok(p.w.GX.tailleB11(100, 'A') === 38 && p.w.GX.tailleB11(100, 'B') === 50 && p.w.GX.tailleB11(4, 'A') === 4, 'Échantillon B1.1 : √y × 2,5 × 1,5 (jalon A), × 2 (jalon B) : 100 membres → 38 et 50');
  T.go('sci'); await sleep(200); p.doc.querySelector('[data-act="gxB11"]').click(); await sleep(1000);
  const plan = (await pd(pg, 'plan_audit')).find(r => /^PLAN-B11-/.test(r.id));
  ok(plan && plan.data.echantillon.length === 1 && plan.data.taille === 1 && plan.data.echantillon[0].motif === 'Jamais inspecté', 'Échantillon tiré et enregistré, membre jamais inspecté en priorité');
  ok(!p.errors.length, 'RSPO éditeur : aucune erreur JavaScript' + (p.errors.length ? ' : ' + p.errors.slice(0, 2).join(' | ') : ''));
  p.close();

  /* ---------- RSPO, administrateur ---------- */
  p = await open('rspo.html', 'admin@test', 'A'); T = p.w.__T;
  T.go('indicateurs'); await sleep(250);
  p.doc.querySelector(`[data-act="gxIndOuvrir"][data-k="${k}"]`).click(); await sleep(200);
  p.doc.querySelector('[data-act="gxIndConforme"]').click(); await sleep(1000);
  g1 = (await pd(pg, 'gap')).find(r => r.data.code === k);
  ok(g1.data.statut === 'Conforme' && g1.data.validation.par === 'admin@test', 'L’administrateur confirme l’indicateur « Conforme »');
  ok(!p.errors.length, 'RSPO administrateur : aucune erreur JavaScript' + (p.errors.length ? ' : ' + p.errors.slice(0, 2).join(' | ') : ''));
  p.close();

  /* ---------- Hévéa ---------- */
  p = await open('hevea.html', 'editeur@test', 'A'); T = p.w.__T;
  ok(/data-go="regleshv"/.test(p.doc.querySelector('.nav').innerHTML), 'Hévéa : page « Règles de la filière hévéa » au menu');
  T.go('regleshv'); await sleep(250); h = pageHTML(p);
  ok(/2017-540/.test(h) && /0271\/CHPC\/DG/.test(h) && /66 %/.test(h) && /Source presse/.test(h) && /520 FCFA\/kg/.test(h), 'Hévéa : loi n° 2017-540, décision du CHPC, prix à 66 %, sources et fiabilité affichées, prix saisi rappelé');
  p.doc.querySelector('[data-act="gxHvTab"][data-t="veille"]').click(); await sleep(150);
  p.doc.querySelector('[data-act="gxPolHv"]:not([data-id])').click(); await sleep(150);
  p.doc.querySelector('#gx-ph-t').value = 'Prix de décembre 2026'; p.doc.querySelector('[data-act="gxPolHvSave"]').click(); await sleep(900);
  ok((await pd(hg, 'politiques')).length === 1 && /À CONFIRMER/.test(pageHTML(p)), 'Hévéa : texte ajouté à la veille, « À CONFIRMER »');
  T.go('exigences'); await sleep(250);
  ok(/data-act="gxIndOuvrir"/.test(pageHTML(p)) && !/class="inp ex-st"/.test(pageHTML(p)), 'Hévéa : matrice des exigences avec fiche de preuve');
  ok(!p.errors.length, 'Hévéa : aucune erreur JavaScript' + (p.errors.length ? ' : ' + p.errors.slice(0, 2).join(' | ') : ''));
  p.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} échoués`); await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(res.join('\n')); process.exit(1); });
