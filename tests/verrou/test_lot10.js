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
  const hg = (await su(`select id from palm_groups where nom='Groupe hévéa test'`))[0].id;
  await runAs(A, `select public.palm_add_member($1,'editeur@test','editeur')`, [hg]);
  await runAs(A, `insert into palm_docs(group_id,collection,id,data) values ($1,'config','main','{"structure":"Coop hévéa test","code":"COOP-HV"}')`, [hg]);
  const pd = async (g, col) => (await su(`select id, data from palm_docs where group_id=$1 and collection=$2 order by id`, [g, col]));
  const one = async (g, col, id) => ((await su(`select data from palm_docs where group_id=$1 and collection=$2 and id=$3`, [g, col, id]))[0] || {}).data;

  /* ---------- base ---------- */
  const up = (uid, g, col, id, data) => runAs(uid, `insert into palm_docs(group_id,collection,id,data) values ($1,$2,$3,$4) on conflict (group_id,collection,id) do update set data = excluded.data`, [g, col, id, JSON.stringify(data)]);
  ok(!!(await up(E, pg, 'docs', 'PR-DOC-01', { code: 'PR-DOC-01', statut: 'Approuvé', approbation: { par: 'moi', version: '1.0' } })).error, 'Base : un membre ne peut pas approuver un document RSPO (refus de la base)');
  ok(!(await up(E, pg, 'docs', 'PR-DOC-01', { code: 'PR-DOC-01', statut: 'En rédaction', version: '1.0' })).error, 'Base : un membre peut faire avancer la rédaction d’un document');
  ok(!(await up(A, pg, 'docs', 'PR-DOC-01', { code: 'PR-DOC-01', statut: 'Approuvé', version: '1.0', approbation: { par: 'admin@test', version: '1.0' } })).error, 'Base : l’administrateur approuve un document');
  await su('alter table palm_docs disable trigger palm_docs_nodel'); await su(`delete from palm_docs where group_id=$1 and collection='docs'`, [pg]); await su('alter table palm_docs enable trigger palm_docs_nodel');

  /* ---------- RSPO, éditeur ---------- */
  let p = await open('rspo.html', 'editeur@test', 'A'); let T = p.w.__T; const dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  ok(p.w.GX && typeof p.w.GX.importer === 'function', 'RSPO : socle commun chargé (import, pièces jointes, notifications)');
  T.go('producteurs'); await sleep(200);
  const b = p.doc.querySelector('[data-act="gxImpProdPalm"]'); ok(b && !b.disabled, 'RSPO : bouton « Importer (Excel ou CSV) » sur les producteurs');
  b.click(); await sleep(100);
  await choisirFichier(p, xlsx([['Code producteur', 'Nom', 'Prénoms', 'Sexe', 'Village', 'Contrat d’adhésion signé'], ['', 'Koné', 'Adama', 'Homme', 'Irobo', 'oui'], ['', 'Yao', 'Akissi', 'F', 'Irobo', ''], ['', '', 'SansNom', 'M', 'Irobo', '']]), 'GMR RSPO.xlsx');
  let h = p.doc.querySelector('#gx-step').innerHTML;
  ok(/2 ligne\(s\) prête\(s\)/.test(h) && /1 ligne\(s\) refusée\(s\)/.test(h), 'RSPO : 2 producteurs prêts, 1 refusé (nom manquant)');
  await importer(p); p.doc.querySelector('#gx-fin').click(); await sleep(400);
  let rows = await pd(pg, 'producteurs'); const k1 = rows.find(r => r.data.nom === 'Koné');
  ok(k1 && /^PR-CI-\d{6}$/.test(k1.id) && k1.data.contrat === true && k1.data.statut === 'actif' && k1.data.sexe === 'M', 'RSPO : producteur codé PR-CI-, contrat reconnu, statut « actif »');
  ok((await su(`select 1 from gecci_notifications where famille='palm' and titre like 'Import de 2%'`)).length === 1, 'RSPO : l’administrateur est notifié de l’import');
  T.go('parcelles'); await sleep(200);
  p.doc.querySelector('[data-act="gxImpParcPalm"]').click(); await sleep(100);
  await choisirFichier(p, Buffer.from(`Code producteur;Superficie;Latitude;Longitude;Année de plantation\n${k1.id};3,2;5,512345;-4,812345;2012\n${k1.id};1;48.8;2.3;2010\nInconnu;2;;;\n`, 'utf8'), 'parcelles.csv');
  h = p.doc.querySelector('#gx-step').innerHTML;
  ok(/1 ligne\(s\) prête\(s\)/.test(h) && /hors de Côte/.test(h) && /introuvable/.test(h), 'RSPO : parcelles contrôlées (GPS hors Côte d’Ivoire, producteur inconnu)');
  await importer(p); p.doc.querySelector('#gx-fin').click(); await sleep(400);
  rows = await pd(pg, 'parcelles');
  ok(rows.length === 1 && rows[0].id === k1.id + '-P01' && rows[0].data.surface === 3.2 && rows[0].data.alerte === 'Aucune' && rows[0].data.annee === 2012, 'RSPO : parcelle codée comme dans la plateforme (code producteur-P01)');
  // formations
  T.go('formation'); await sleep(250);
  ok(/data-t="pv"/.test(pageHTML(p)), 'RSPO formations : onglets sessions et procès-verbaux');
  p.doc.querySelector('[data-act="newForm"]').click(); await sleep(200);
  ok(!p.doc.querySelector('#f-ph'), 'RSPO formations : la case « photos archivées » est remplacée par le dépôt des vraies pièces');
  p.doc.querySelector('#f-lieu').value = 'Irobo'; p.doc.querySelector(`.f-part[value="${k1.id}"]`).checked = true;
  p.doc.querySelector('[data-act="saveForm"]').click(); await sleep(1000);
  let fo = (await pd(pg, 'formations'))[0];
  ok(fo && /dossier de formation/.test(dr()), 'RSPO formations : session créée, son dossier s’ouvre');
  p.doc.querySelector('[data-act="close"]').click(); await sleep(100);
  p.doc.querySelector('[data-act="newForm"]').click(); await sleep(200);
  ok(p.toasts.some(t => /Déposez d’abord la liste de présence/.test(t)), 'RSPO formations : nouvelle session bloquée sans les preuves de la précédente');
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF liste')], 'liste.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('#gx-s-for').value = 'presence'; p.doc.querySelector('[data-act="gxForPiece"]').click(); await sleep(900);
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('jpeg')], 'groupe.jpg', { type: 'image/jpeg' })];
  p.doc.querySelector('#gx-s-for').value = 'photo'; p.doc.querySelector('[data-act="gxForPiece"]').click(); await sleep(900);
  fo = (await pd(pg, 'formations'))[0].data;
  ok(fo.pieces.length === 2 && fo.photos === true, 'RSPO formations : liste de présence et photo déposées, dossier complet');
  ok((await su(`select count(*)::int n from storage.objects where name like $1`, [`palm/${pg}/formations/%`]))[0].n === 2, 'RSPO : fichiers rangés dans le stockage privé de la famille palm');
  ok(/PR-FOR-01/.test(p.w.GX.pvHTML(fo)) && /Irobo/.test(p.w.GX.pvHTML(fo)), 'RSPO formations : PV généré avec la référence RSPO');
  // documents
  T.go('documents'); await sleep(250); h = pageHTML(p);
  ok(!/class="inp d-st"/.test(h) && /data-act="gxDocOuvrir"/.test(h), 'RSPO documents : chaque document s’ouvre dans sa fiche de maîtrise');
  const code = p.doc.querySelector('[data-act="gxDocOuvrir"]').dataset.code;
  p.doc.querySelector('[data-act="gxDocOuvrir"]').click(); await sleep(200);
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF proc')], 'procedure.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('#gx-s-doc').value = 'document'; p.doc.querySelector('[data-act="gxDocPiece"]').click(); await sleep(1400);
  p.doc.querySelector('[data-act="gxDocSoumettre"]').click(); await sleep(1000);
  let doc = (await pd(pg, 'docs'))[0];
  ok(doc && doc.data.statut === 'Soumis pour approbation' && !p.doc.querySelector('[data-act="gxDocApprouver"]'), 'RSPO documents : version déposée et soumise ; le membre n’a pas de bouton « Approuver »');
  ok((await su(`select 1 from gecci_notifications where famille='palm' and titre like 'Document %à approuver'`)).length === 1, 'RSPO documents : l’administrateur est notifié');
  ok(!p.errors.length, 'RSPO éditeur : aucune erreur JavaScript' + (p.errors.length ? ' : ' + p.errors.slice(0, 2).join(' | ') : ''));
  p.w.close();

  /* ---------- RSPO, administrateur ---------- */
  p = await open('rspo.html', 'admin@test', 'A'); T = p.w.__T;
  T.go('documents'); await sleep(250);
  p.doc.querySelector(`[data-act="gxDocOuvrir"][data-code="${code}"]`).click(); await sleep(200);
  p.doc.querySelector('[data-act="gxDocApprouver"]').click(); await sleep(1000);
  doc = (await pd(pg, 'docs'))[0].data;
  ok(doc.statut === 'Approuvé' && doc.approbation && doc.approbation.par === 'admin@test', 'RSPO documents : l’administrateur approuve la version');
  // non-conformité majeure et pièces jointes
  T.go('nc'); await sleep(200);
  p.doc.querySelector('[data-act="newNC"]').click(); await sleep(200);
  p.doc.querySelector('#n-grav').value = 'Majeure'; p.doc.querySelector('#n-const').value = 'Achat sans ticket'; p.doc.querySelector('#n-resp').value = 'Gérant';
  p.doc.querySelector('[data-act="saveNC"]').click(); await sleep(1000);
  const nc = (await pd(pg, 'nc'))[0];
  ok(nc && nc.data.gravite === 'Majeure', 'RSPO : non-conformité majeure enregistrée');
  T.go('nc'); await sleep(200);
  p.w.__T.S && (p.w.__T.S.editing = null);
  const edit = p.doc.querySelector(`[data-act="editNC"][data-id="${nc.id}"]`);
  if (edit) edit.click(); else p.w.eval(`ACT.editNC({ dataset: { id: '${nc.id}' } })`);
  await sleep(200);
  ok(/Documents joints/.test(dr()) && p.doc.querySelector('[data-act="gxPjNC"]'), 'RSPO : la fiche de non-conformité accepte des documents joints');
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('jpeg')], 'preuve.jpg', { type: 'image/jpeg' })];
  p.doc.querySelector('#gx-s-nc').value = 'preuve'; p.doc.querySelector('[data-act="gxPjNC"]').click(); await sleep(1000);
  ok(((await one(pg, 'nc', nc.id)).pieces || []).length === 1, 'RSPO : preuve de correction jointe à la non-conformité');
  ok(!p.errors.length, 'RSPO administrateur : aucune erreur JavaScript' + (p.errors.length ? ' : ' + p.errors.slice(0, 2).join(' | ') : ''));
  p.w.close();

  /* ---------- Hévéa, éditeur ---------- */
  p = await open('hevea.html', 'editeur@test', 'A'); T = p.w.__T;
  T.go('producteurs'); await sleep(200);
  p.doc.querySelector('[data-act="gxImpProdPalm"]').click(); await sleep(100);
  await choisirFichier(p, xlsx([['Nom', 'Prénoms', 'Village', 'Statut d’exploitation', 'Engagement signé'], ['Kouadio', 'Jean', 'Gagnoa', 'Saigneur', 'oui']]), 'producteurs hevea.xlsx');
  await importer(p); p.doc.querySelector('#gx-fin').click(); await sleep(400);
  rows = await pd(hg, 'producteurs');
  ok(rows.length === 1 && /^PR-HV-CI-\d{6}$/.test(rows[0].id) && rows[0].data.nom === 'KOUADIO' && rows[0].data.exploitation === 'Saigneur' && rows[0].data.engagement === true && rows[0].data.statut === 'Actif', 'Hévéa : producteur codé PR-HV-CI-, champs de la plateforme hévéa reconnus');
  T.go('parcelles'); await sleep(200);
  p.doc.querySelector('[data-act="gxImpParcPalm"]').click(); await sleep(100);
  if (!rows.length) { console.log(res.join("\n")); console.log(p.doc.querySelector("#gx-step") ? p.doc.querySelector("#gx-step").innerHTML.slice(0, 1500) : "pas d assistant", p.errors, p.toasts); process.exit(1); }
  await choisirFichier(p, Buffer.from(`Producteur;Superficie;Risque de déforestation;Latitude;Longitude\n${rows[0].id};2;élevé;6,1;-5,9\n`, 'utf8'), 'parc.csv');
  await importer(p); p.doc.querySelector('#gx-fin').click(); await sleep(400);
  const ph = (await pd(hg, 'parcelles'))[0];
  ok(ph && /^PAR-HV-CI-/.test(ph.id) && ph.data.risque === 'Élevé' && ph.data.statut === 'Exclue', 'Hévéa : parcelle à risque élevé importée en « Exclue », comme dans la saisie');
  T.go('formation'); await sleep(250);
  ok(/data-t="pv"/.test(pageHTML(p)), 'Hévéa formations : onglets sessions et procès-verbaux');
  ok(!p.errors.length, 'Hévéa : aucune erreur JavaScript' + (p.errors.length ? ' : ' + p.errors.slice(0, 2).join(' | ') : ''));
  p.w.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} échoués`); await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
