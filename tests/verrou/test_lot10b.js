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
  const ids = await seed(); const ig = ids.ig; const A = U['admin@test'], E = U['editeur@test'];
  await su(`insert into storage.buckets(id,name) values ('gecci-pro','gecci-pro') on conflict do nothing`);
  const one = async (col, id) => ((await su(`select data from iso_docs where group_id=$1 and collection=$2 and id=$3`, [ig, col, id]))[0] || {}).data;

  /* ---------- base ---------- */
  const up = (uid, col, id, data) => runAs(uid, `insert into iso_docs(group_id,collection,id,data) values ($1,$2,$3,$4) on conflict (group_id,collection,id) do update set data = excluded.data`, [ig, col, id, JSON.stringify(data)]);
  ok(!!(await up(E, 'matrice', 'X1', { statut: 'Conforme' })).error, 'Base : un éditeur ne peut pas déclarer un article « Conforme »');
  ok(!(await up(E, 'matrice', 'X1', { statut: 'Partiel', action: 'a' })).error, 'Base : un éditeur évalue un article (« Partiel »)');
  ok(!!(await up(E, 'docs', 'D1', { statut: 'Approuvé', version: '1.0' })).error, 'Base : un éditeur ne peut pas approuver un document');
  ok(!(await up(A, 'docs', 'D1', { statut: 'Approuvé', version: '1.0', approbation: { par: 'admin@test', version: '1.0' } })).error, 'Base : l’administrateur approuve un document');
  ok(!(await up(E, 'docs', 'D1', { statut: 'Approuvé', version: '1.0', approbation: { par: 'admin@test', version: '1.0' }, revue: '2027-12-01' })).error, 'Base : un éditeur complète un document approuvé sans toucher à l’approbation');

  /* ---------- éditeur ---------- */
  let p = await open('iso9001.html', 'editeur@test', 'B'); let T = p.w.__T; await sleep(300);
  T.go('matrice'); await sleep(200);
  const codes = [...p.doc.querySelectorAll('[data-a]')].map(x => x.dataset.a);
  let code = null;
  for (const c of codes) { T.go('article', c); await sleep(60); if (/impose ici une information documentée/.test(pageHTML(p))) { code = c; break; } }
  ok(!!code && /Preuves documentaires et validation/.test(pageHTML(p)), `Matrice : chaque article a ses preuves documentaires (article ${code})`);
  ok(![...p.doc.querySelector('#a-st').options].some(o => o.text === 'Conforme'), 'Matrice : l’éditeur ne peut pas choisir « Conforme »');
  ok(p.doc.querySelector('#gx-art-soum').disabled, 'Matrice : soumission impossible sans document joint');
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF preuve')], 'politique qualite signee.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('#gx-art-pj').click(); await sleep(1000);
  let ma = await one('matrice', code);
  ok(ma && ma.pieces.length === 1 && ma._par === 'editeur@test', 'Matrice : preuve jointe à l’article');
  ok((await su(`select count(*)::int n from storage.objects where name like $1`, [`iso/${ig}/matrice/%`]))[0].n === 1, 'Matrice : fichier rangé dans le stockage privé ISO');
  p.doc.querySelector('#gx-art-soum').click(); await sleep(900);
  ma = await one('matrice', code);
  ok(ma.soumis && ma.soumis.par === 'editeur@test' && (await su(`select 1 from gecci_notifications where famille='iso' and titre like 'Article % soumis%'`)).length === 1, 'Matrice : article soumis, administrateur notifié');
  // documents
  T.go('docs'); await sleep(200);
  const docs = [...p.doc.querySelectorAll('[data-doc]')].map(x => x.dataset.doc);
  T.go('doc', docs[0]); await sleep(200);
  let h = pageHTML(p);
  ok(/Fichier et approbation/.test(h) && ![...p.doc.querySelector('#d-st').options].some(o => o.text === 'Approuvé'), 'Documents : fiche de maîtrise avec fichier ; « Approuvé » retiré pour l’éditeur');
  p.doc.querySelector('#d-v').value = '1.0'; p.doc.querySelector('#d-r').value = 'Responsable qualité';
  p.doc.querySelector('#mf').dispatchEvent(new p.w.Event('submit', { cancelable: true })); await sleep(900);
  T.go('doc', docs[0]); await sleep(200);
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF manuel')], 'manuel v1.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('#gx-s-doc').value = 'document'; p.doc.querySelector('#gx-doc-pj').click(); await sleep(1200);
  p.doc.querySelector('#gx-doc-soum').click(); await sleep(900);
  let dc = await one('docs', docs[0]);
  ok(dc && dc.statut === 'En revue' && dc.pieces.length === 1 && dc.soumis && (await su(`select 1 from gecci_notifications where famille='iso' and titre like 'Document % à approuver'`)).length === 1, 'Documents : version 1.0 déposée et soumise, administrateur notifié');
  // registre : import et pièces
  T.go('registres'); await sleep(200);
  const reg = p.doc.querySelector('[data-doc]').dataset.doc;
  T.go('doc', reg); await sleep(200);
  const titres = [...p.doc.querySelectorAll('#gf label')].map(l => l.childNodes[0].textContent.trim());
  p.doc.querySelector('#gx-reg-imp').click(); await sleep(150);
  const champs = [...p.doc.querySelectorAll('select[data-k]')].length;
  ok(p.doc.querySelector('#gx-ov') && champs === 0, 'Registre : l’assistant d’import s’ouvre');
  // fichier avec les titres exacts des colonnes du registre
  await choisirFichier(p, xlsx([titres, titres.map((t, i) => 'valeur ' + i), titres.map(() => '')]), 'registre.xlsx');
  { const sh = p.doc.querySelector('#gx-sheet'); sh.value = '1'; sh.dispatchEvent(new p.w.Event('change')); await sleep(300); }
  h = p.doc.querySelector('#gx-step').innerHTML;
  ok(/1 ligne\(s\) prête\(s\)/.test(h), 'Registre : colonnes associées, 1 ligne prête (la ligne vide est ignorée ou refusée)');
  await importer(p); p.doc.querySelector('#gx-fin').click(); await sleep(500);
  const lignes = await su(`select id, data from iso_docs where group_id=$1 and collection=$2`, [ig, 'reg_' + reg]);
  ok(lignes.length === 1 && lignes[0].id === reg + '-0001' && lignes[0].data.c0 === 'valeur 0', `Registre : ligne ${reg}-0001 importée`);
  T.S.edit = reg + '-0001'; T.go('doc', reg); await sleep(200);
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('jpeg')], 'photo.jpg', { type: 'image/jpeg' })];
  p.doc.querySelector('#gx-ligne-pj').click(); await sleep(1000);
  ok(((await su(`select data from iso_docs where group_id=$1 and collection=$2 and id=$3`, [ig, 'reg_' + reg, reg + '-0001']))[0].data.pieces || []).length === 1, 'Registre : document joint à la ligne');
  ok(!p.errors.length, 'ISO éditeur : aucune erreur JavaScript' + (p.errors.length ? ' : ' + p.errors.slice(0, 2).join(' | ') : ''));
  p.close();

  /* ---------- administrateur ---------- */
  p = await open('iso9001.html', 'admin@test', 'B'); T = p.w.__T; await sleep(300);
  ok(/Notifications <b>/.test(p.doc.querySelector('.rail .who').innerHTML), 'Administrateur : cloche des notifications avec les éléments non lus');
  T.go('article', code); await sleep(200);
  p.doc.querySelector('#a-st').value = 'Conforme'; p.doc.querySelector('#a-preuve').value = 'Politique signée et affichée';
  p.doc.querySelector('#af').dispatchEvent(new p.w.Event('submit', { cancelable: true })); await sleep(1200);
  ma = await one('matrice', code);
  ok(ma.statut === 'Conforme' && ma.validation && ma.validation.par === 'admin@test', 'Administrateur : article déclaré « Conforme », validation enregistrée');
  T.go('doc', docs[0]); await sleep(200);
  p.doc.querySelector('#gx-doc-app').click(); await sleep(1000);
  dc = await one('docs', docs[0]);
  ok(dc.statut === 'Approuvé' && dc.approbation.version === '1.0' && dc.revue > '2027-12-01' && dc.date_approbation, 'Administrateur : version 1.0 approuvée, revue fixée un an plus tard');
  ok(!p.errors.length, 'ISO administrateur : aucune erreur JavaScript' + (p.errors.length ? ' : ' + p.errors.slice(0, 2).join(' | ') : ''));
  p.close();
  for (const f of ['iso14001.html', 'iso45001.html', 'iso22000.html']) { p = await open(f, 'admin@test', 'B'); await sleep(300); ok(p.w.GX && typeof p.w.GX.importer === 'function' && !p.errors.length, f + ' : outils chargés, aucune erreur'); p.close(); }

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} échoués`); await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(res.join('\n')); process.exit(1); });
