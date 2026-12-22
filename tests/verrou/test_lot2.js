// Lot 2 (GMR, risque calculé, registre des pesées, documents du contrat et du dossier juridique) : même banc d'essai que test_ui.js.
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
    ($1,'producteurs','P1','{"id":"P1","nom":"Kouassi","prenoms":"Ama","statut":"Actif","village":"Doké"}'),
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
  const ids = await seed(); const g = ids.g;
  await su(`insert into storage.buckets(id,name) values ('gecci-pro','gecci-pro') on conflict do nothing`);
  const docs = async (col) => (await su(`select id, data from ra_docs where group_id=$1 and collection=$2 order by id`, [g, col]));

  /* ---------- GMR ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A'); let T = p.w.__T;
  T.go('producteurs'); await sleep(200);
  ok(p.doc.querySelector('[data-act="gxImpGmr"]'), 'Membres : bouton « Importer le GMR »');
  p.doc.querySelector('[data-act="gxImpGmr"]').click(); await sleep(100);
  const gmr = xlsx([
    ['Code membre', 'Nom', 'Prénoms', 'Sexe', 'Village', 'Numéro carte producteur', 'Accord d’adhésion signé', 'Consentement données signé', 'Engagement signé', 'Code parcelle', 'Superficie (ha)', 'Année de plantation', 'Latitude', 'Longitude', 'Polygone levé', 'Aire protégée', 'Usage antérieur'],
    ['P1', 'Kouassi', 'Ama', 'F', 'Doké', 'CI-0001', 'oui', 'oui', 'oui', '', 2.5, 2005, '5.812345', '-6.612345', 'non', 'non', 'Ancienne cacaoyère'],
    ['P1', 'Kouassi', 'Ama', 'F', 'Doké', 'CI-0001', 'oui', 'oui', 'oui', '', 4.6, 2008, '5.813345', '-6.613345', 'non', 'non', 'Cacaoyère'],
    ['', 'Yao', 'Koffi', 'M', 'Doké', 'CI-0002', 'oui', 'oui', 'oui', '', 1.8, 2022, '5.9', '-6.7', 'oui', 'non', 'Forêt défrichée'],
    ['', 'Yao', 'Koffi', 'M', 'Doké', 'CI-0002', 'oui', 'oui', 'oui', '', 1.2, 2016, '', '', 'non', 'oui', ''],
    ['', 'Bamba', 'Issa', 'M', 'Gbéta', 'CI-0003', 'oui', 'oui', 'oui', '', '', '', '', '', '', '', ''],
  ]);
  await choisirFichier(p, gmr, 'GMR.xlsx');
  let h = p.doc.querySelector('#gx-step').innerHTML;
  ok(/5 ligne\(s\) prête\(s\)/.test(h), 'GMR : 5 lignes prêtes (membres et parcelles)');
  await importer(p); p.doc.querySelector('#gx-fin').click(); await sleep(500);
  const mem = await docs('producteurs'); const par = await docs('parcelles');
  ok(mem.length === 3 && mem.find(r => r.id === 'P1').data.carte === 'CI-0001' && mem.some(r => r.data.nom === 'BAMBA'), `GMR : 3 membres (${mem.length}), le membre sur deux lignes n’est créé qu’une fois`);
  ok(par.length === 4 && par.filter(r => r.data.producteur === 'P1').length === 2, `GMR : 4 parcelles (${par.length}), dont 2 pour P1`);
  const pr = (pred) => par.map(r => r.data).find(pred);
  const a1 = pr(x => x.producteur === 'P1' && x.surface === 2.5), a2 = pr(x => x.producteur === 'P1' && x.surface === 4.6);
  const yao = mem.find(r => r.data.nom === 'YAO').id; const b1 = pr(x => x.producteur === yao && x.surface === 1.8), b2 = pr(x => x.producteur === yao && x.surface === 1.2);
  ok(a1.risque === 'Faible' && a1.lat === '5.812345', 'Risque : vieille cacaoyère géolocalisée = Faible, GPS gardé avec ses 6 décimales');
  ok(a2.risque === 'À vérifier' && a2.risqueMotifs.some(m => /polygone/.test(m)), 'Risque : 4,6 ha sans polygone = À vérifier');
  ok(b1.risque === 'Élevé' && b1.risqueMotifs.some(m => /forêt|2022/.test(m)), 'Risque : plantée en 2022 sur forêt défrichée = Élevé');
  ok(b2.risque === 'Élevé' && b2.statut === 'Exclue', 'Risque : aire protégée = Élevé et parcelle « Exclue »');
  T.go('parcelles'); await sleep(200);
  ok(p.doc.querySelector('[data-act="gxRisques"]') && p.doc.querySelector('[data-act="gxImpGmr"]'), 'Parcelles : boutons « Calculer les risques » et « Importer le GMR »');
  p.w.document.querySelector(`tr[data-id="${a2.id}"]`)?.click(); await sleep(200);
  ok(/Risque calculé : polygone obligatoire/.test((p.doc.querySelector('.drawer') || {}).innerHTML || ''), 'Parcelle : les motifs du risque calculé s’affichent dans la fiche');
  p.doc.querySelector('.drawer [data-act="close"]')?.click(); await sleep(100);

  /* calcul sur les parcelles déjà saisies à la main */
  await T.put('parcelles', { id: 'MAN-1', producteur: 'P1', surface: 1, annee: 2017, risque: 'Non analysé', statut: 'Active' });
  await sleep(300); T.go('parcelles'); await sleep(200);
  p.doc.querySelector('[data-act="gxRisques"]').click(); await sleep(800);
  const man = (await docs('parcelles')).find(r => r.id === 'MAN-1').data;
  ok(man.risque === 'À vérifier' && man.risqueMotifs.length >= 2, 'Calcul des risques : une parcelle saisie à la main passe de « Non analysé » à « À vérifier »');

  /* ---------- registre des pesées ---------- */
  T.go('achats'); await sleep(200);
  ok(p.doc.querySelector('[data-act="gxImpPes"]'), 'Achats : bouton « Importer le registre des pesées »');
  p.doc.querySelector('[data-act="gxImpPes"]').click(); await sleep(100);
  const pes = [
    'N° ticket;Date;Code membre;Carte;Code parcelle;Poids brut;Tare;Réfaction;Poids net;Prix;Peseur;Caissier',
    `T-001;05/12/2026;P1;CI-0001;${a1.id};510;10;0;500;1300;Konan;Aya`,
    `T-002;06/12/2026;${yao};CI-0002;${b1.id};210;10;0;200;1300;Konan;Aya`,
    `T-003;06/12/2026;${mem.find(r => r.data.nom === 'BAMBA').id};CI-0003;;110;10;0;100;1300;Konan;Aya`,
    `T-004;07/12/2026;P1;CI-0001;${a1.id};110;10;0;100;900;Konan;Aya`,
    `T-005;07/12/2026;P1;CI-0001;${a1.id};110;10;0;100;1300;Konan;Konan`,
    `T-006;07/12/2026;P1;CI-0001;${a1.id};110;10;0;95;1300;Konan;Aya`,
    `T-007;07/12/2026;P1;CI-0001;;110;10;0;100;1300;Konan;Aya`,
    `T-001;08/12/2026;P1;CI-0001;${a1.id};110;10;0;100;1300;Konan;Aya`,
  ].join('\n');
  await choisirFichier(p, Buffer.from(pes, 'utf8'), 'pesees.csv');
  h = p.doc.querySelector('#gx-step').innerHTML;
  ok(/2 ligne\(s\) prête\(s\)/.test(h) && /6 ligne\(s\) refusée\(s\)/.test(h), 'Pesées : 2 prêtes, 6 refusées');
  ok(/aucune parcelle|parcelle d’origine à préciser/.test(h) && /sous le prix officiel/.test(h) && /deux personnes différentes/.test(h) && /différent du calcul/.test(h) && /en double/.test(h), 'Pesées : motifs (parcelle, prix officiel, peseur = caissier, poids net, ticket en double)');
  await importer(p); p.doc.querySelector('#gx-fin').click(); await sleep(500);
  const ach = (await docs('achats')).map(r => r.data);
  const t1 = ach.find(x => x.ticket === 'T-001'), t2 = ach.find(x => x.ticket === 'T-002');
  ok(t1 && t1.net === 500 && t1.statut === 'certifié' && t1.montant === 650000 && /^TRX-2026-/.test(t1.id), `Pesées : ticket T-001 classé « certifié » (${t1 && t1.statut}), 500 kg, 650 000 FCFA`);
  ok(t2 && t2.statut === 'non certifié', `Pesées : ticket T-002 venant d’une parcelle à risque élevé classé « non certifié » (${t2 && t2.statut})`);
  ok(p.errors.length === 0, 'Éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  T.go('contrat'); await sleep(200);
  ok(/Module réservé/.test(pageHTML(p)) && !p.doc.querySelector('[data-act="gxPieceCtr"]'), 'Éditeur : le contrat reste réservé, pas de dépôt possible');
  p.close();

  /* ---------- administrateur : contrat et dossier juridique ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T;
  const pdf = (nom) => async () => [new p.w.File([Buffer.from('%PDF-1.4 ' + nom)], nom, { type: 'application/pdf' })];
  T.go('contrat'); await sleep(200);
  ok(/Documents physiques du contrat/.test(pageHTML(p)), 'Admin : section « Documents physiques du contrat »');
  p.w.GX.choisir = pdf('Contrat GEC-CI signé.pdf'); p.doc.querySelector('#gx-s-ctr').value = 'contrat';
  p.doc.querySelector('[data-act="gxPieceCtr"]').click(); await sleep(1000);
  let ctr = (await docs('contrat')).find(r => r.id === 'CTR');
  ok(ctr && ctr.data.pieces.length === 1 && ctr.data.pieces[0].sorte === 'contrat' && /^ra\/.+\/contrat\/CTR\//.test(ctr.data.pieces[0].chemin) && ctr.data.signeScan === true, 'Admin : contrat signé déposé et rangé sous le contrat');
  T.go('admin'); await sleep(200);
  ok(/Pièces du dossier juridique/.test(pageHTML(p)) && /Règles, chartes et engagements/.test(pageHTML(p)), 'Admin : sections « Pièces du dossier juridique » et « Règles, chartes et engagements »');
  const bj = p.doc.querySelector('[data-act="gxPieceJur"]'); const code = bj.dataset.code;
  p.w.GX.choisir = pdf('Statuts OHADA.pdf'); bj.click(); await sleep(1000);
  const jr = (await docs('juridique')).find(r => r.id === code);
  ok(jr && jr.data.pieces.length === 1 && jr.data.code === code, `Admin : scan déposé sur la pièce ${code} du dossier juridique`);
  // règle V1 puis V2 qui la remplace
  p.doc.querySelector('[data-act="gxNewRegle"]').click(); await sleep(150);
  p.doc.querySelector('#gr-t').value = 'Charte contre le travail des enfants'; p.doc.querySelector('#gr-n').value = 'Charte'; p.doc.querySelector('#gr-e').value = 'En vigueur'; p.doc.querySelector('#gr-d').value = '2025-01-10';
  p.doc.querySelector('[data-act="gxSaveRegle"]').click(); await sleep(600);
  p.doc.querySelector('[data-act="gxNewRegle"]').click(); await sleep(150);
  p.doc.querySelector('#gr-t').value = 'Charte contre le travail des enfants'; p.doc.querySelector('#gr-v').value = 'V2'; p.doc.querySelector('#gr-e').value = 'En vigueur'; p.doc.querySelector('#gr-d').value = '2026-12-01'; p.doc.querySelector('#gr-r').value = 'REGL-0001';
  p.doc.querySelector('[data-act="gxSaveRegle"]').click(); await sleep(800);
  let rg = (await docs('juridique')).filter(r => r.data.type === 'regle').map(r => r.data);
  ok(rg.length === 2 && rg.find(x => x.id === 'REGL-0001').etat === 'Abrogé' && rg.find(x => x.id === 'REGL-0002').etat === 'En vigueur', 'Règles : la V2 en vigueur abroge la V1');
  T.go('admin'); await sleep(200);
  p.w.document.querySelector('tr[data-id="REGL-0002"]').click(); await sleep(200);
  p.w.GX.choisir = pdf('Charte V2 signée AG.pdf'); p.doc.querySelector('[data-act="gxPieceRegle"]').click(); await sleep(1000);
  rg = (await docs('juridique')).find(r => r.id === 'REGL-0002').data;
  ok(rg.pieces && rg.pieces.length === 1 && /Charte V2 signée AG\.pdf/.test(p.doc.querySelector('.drawer').innerHTML), 'Règles : document signé déposé et visible dans la fiche');
  ok((await su(`select count(*)::int n from storage.objects`))[0].n === 3, 'Stockage : 3 documents déposés (contrat, statuts, charte)');
  ok(p.errors.length === 0, 'Admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} en échec`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error(e); console.log(res.join('\n')); process.exit(2); });
