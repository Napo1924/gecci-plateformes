// Lot 6 (travail des enfants : système évaluer et traiter 5.1.1 à 5.1.8, procédure validée, enquête, Protocole, lien SSRTE) : même banc d’essai que test_ui.js.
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
  const ids = await seed(); const g = ids.g; const A = U['admin@test'], E = U['editeur@test'];
  await su(`insert into storage.buckets(id,name) values ('gecci-pro','gecci-pro') on conflict do nothing`);
  await su(`delete from ra_docs where group_id=$1 and collection='cas'`, [g]);
  await runAs(A, `insert into ra_docs(group_id,collection,id,data) values ($1,'clmrs_menages','MEN-001','{"id":"MEN-001","producteur":"P1","village":"Doké","cible":true}'),
    ($1,'clmrs_visites','VIS-001','{"id":"VIS-001","date":"2026-12-18","type":"Suivi du ménage","menage":"MEN-001","agent":"AG1","teIdentifie":true}')`, [g]);
  const sysDoc = async () => ((await su(`select data from ra_docs where group_id=$1 and collection='aa_systeme' and id='SYSTEME'`, [g]))[0] || {}).data;
  const casDocs = async () => (await su(`select data from ra_docs where group_id=$1 and collection='cas' order by id`, [g])).map(r => r.data);
  const insS = (uid, data) => runAs(uid, `insert into ra_docs(group_id,collection,id,data) values ($1,'aa_systeme','SYSTEME',$2) on conflict (group_id,collection,id) do update set data = excluded.data`, [g, JSON.stringify(data)]);

  /* ---------- base ---------- */
  ok(!!(await insS(E, { id: 'SYSTEME' })).error, 'Base : sans accès au module « Évaluer et traiter », l’éditeur ne peut pas écrire le système');
  await runAs(A, `select public.ra_acces_donner($1,$2,'cas',true)`, [g, E]);
  await runAs(A, `select public.ra_acces_donner($1,$2,'ssrtecas',true)`, [g, E]);
  ok(!(await insS(E, { id: 'SYSTEME', responsable: 'x' })).error, 'Base : avec l’accès, l’éditeur enregistre le système');
  ok(!!(await insS(E, { id: 'SYSTEME', validation: { mot: 'Validée' } })).error, 'Base : l’éditeur ne peut pas valider la procédure');
  ok(!(await insS(A, { id: 'SYSTEME', validation: { mot: 'Validée' } })).error && !!(await insS(E, { id: 'SYSTEME', note: 'y' })).error, 'Base : l’administrateur valide ; l’éditeur ne peut pas retirer la validation');
  await su(`delete from ra_docs where group_id=$1 and collection='aa_systeme'`, [g]);

  /* ---------- éditeur ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A'); let T = p.w.__T;
  const Q = p.w.GX.casQualifier;
  ok(Q({ type: 'Travail des enfants', age: 11 }).t.includes('moins de 13') && Q({ type: 'Travail des enfants', age: 14, heuresJour: 2, heuresSemaine: 8 }).t.includes('Travaux légers possibles')
    && Q({ type: 'Travail des enfants', age: 14, heuresJour: 3, heuresSemaine: 12 }).t.includes('dépassées') && Q({ type: 'Travail des enfants', age: 14, periode: 'Hors période scolaire', heuresJour: 4, heuresSemaine: 14 }).t.includes('légers possibles')
    && Q({ type: 'Travail des enfants', age: 17, dangers: ['Machette ou faucille'] }).t.includes('dangereux') && Q({ type: 'Travail des enfants', age: 17 }).t.includes('16 ou 17'), 'Qualification : moins de 13 ans, travaux légers et heures (13 à 15 ans), travail dangereux, 16 et 17 ans');
  T.go('cas'); await sleep(300);
  let dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  let h = pageHTML(p);
  ok(/Procédure non validée/.test(h) && /0 sur 8 en place/.test(h) && /5\.1\.8/.test(h), 'Page : procédure non validée, 8 exigences 5.1.1 à 5.1.8 suivies');
  p.doc.querySelector('[data-act="gxAaSysteme"]').click(); await sleep(200);
  const fill = (id, v) => { p.doc.getElementById(id).value = v; };
  fill('gx-aa-resp', 'Comité évaluer et traiter : M. Koné (président)'); fill('gx-aa-version', 'v1'); fill('gx-aa-sensib', '2026-11-20'); fill('gx-aa-affiche', '2026-10-01');
  fill('gx-aa-mesures', 'Sensibilisation des ménages, groupes d’entraide'); fill('gx-aa-suivi', 'Visites SSRTE trimestrielles dans les villages à risque élevé'); fill('gx-aa-risqueLe', '2026-06-01');
  ['Élevé', 'Moyen', 'Faible', 'Moyen'].forEach((v, i) => fill('gx-aa-r' + i, v)); fill('gx-aa-form', '2026-11-15'); fill('gx-aa-couv', '100'); fill('gx-aa-ecole', 'Kits scolaires, classes passerelles'); fill('gx-aa-evalLe', '2026-12-10');
  [0, 1, 2, 3, 4].forEach(i => fill('gx-aa-e' + i, i === 2 ? 'À améliorer' : 'Efficace'));
  p.doc.getElementById('gx-s-aa').value = 'procedure';
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF procédure')], 'PR-SOC-RA-01 signee.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('[data-act="gxAaPiece"]').click(); await sleep(900);
  let s = await sysDoc();
  ok(s && s.responsable && s.pieces.length === 1 && s.pieces[0].sorte === 'procedure' && s.risques['Travail des enfants'] === 'Élevé', 'Système : formulaire enregistré avec la procédure signée');
  p.doc.querySelector('[data-act="close"]').click(); await sleep(100); T.go('cas'); await sleep(200); h = pageHTML(p);
  ok(/7 sur 8 en place/.test(h) && /procédure validée par l’administrateur/.test(h), 'Conformité : 7 sur 8, il manque la procédure validée');
  p.doc.querySelector('[data-act="gxAaSoumettre"]').click(); await sleep(900);
  let nt = await su(`select titre, ref, page from gecci_notifications order by cree_le`);
  ok((await sysDoc()).soumisLe && nt.length === 1 && /à valider/.test(nt[0].titre) && nt[0].ref === 'SYSTEME', 'Procédure soumise : l’administrateur reçoit « à valider »');
  ok(!p.doc.querySelector('[data-act="gxAaValider"]'), 'Éditeur : pas de bouton « Valider la procédure »');
  // nouveau cas
  p.doc.querySelector('[data-act="newCas"]').click(); await sleep(200);
  ok(/Enquête détaillée/.test(dr()) && /Protocole de résolution/.test(dr()) && (dr().match(/gx-ca-q\d/g) || []).length === 4, 'Fiche de cas : enquête détaillée et Protocole de résolution');
  fill('k-vil', 'Doké'); fill('k-age', '14'); fill('k-tache', 'écabossage'); p.doc.getElementById('k-dang').checked = false;
  fill('gx-ca-hj', '3'); fill('gx-ca-hs', '12'); fill('gx-ca-source', 'Inspection interne'); fill('k-date', '2026-12-20');
  p.doc.querySelector('[data-act="saveCas"]').click(); await sleep(900);
  let c = (await casDocs())[0];
  ok(c && c.heuresJour === 3 && c.source === 'Inspection interne' && c.dangereux === false, 'Cas enregistré avec les données d’enquête');
  ok(p.w.GX.casQualifier(c).t.includes('dépassées'), 'Qualification : 14 ans, 3 h par jour en période scolaire → heures dépassées');
  nt = await su(`select titre, ref from gecci_notifications order by cree_le`);
  ok(nt.length === 2 && nt[1].ref === c.id && /nouveau cas/.test(nt[1].titre), 'L’administrateur est prévenu du nouveau cas');
  T.go('cas'); await sleep(200); h = pageHTML(p);
  ok(new RegExp(c.id + '[\\s\\S]*?heures de travaux légers dépassées[\\s\\S]*?Cas transmis au comité').test(h), 'Tableau du Protocole : qualification et étape en cours');
  p.doc.querySelector(`[data-act="editCas"][data-id="${c.id}"]`).click(); await sleep(200);
  fill('gx-ca-q0', 'non'); fill('gx-ca-q1', 'oui'); fill('gx-ca-q2', 'non'); fill('gx-ca-q3', 'non'); fill('gx-ca-graviteLe', '2026-12-22'); fill('gx-ca-transmis', '2026-12-20'); fill('gx-ca-protege', '2026-12-21');
  p.doc.querySelector('.gx-ca-dg[value="Machette ou faucille"]').checked = true;
  fill('k-st', 'En remédiation'); fill('k-plan', 'Retour à l’école, kit scolaire');
  p.doc.querySelector('[data-act="saveCas"]').click(); await sleep(900);
  c = (await casDocs())[0];
  ok(c.questions[1] === 'oui' && c.dangereux === true && c.dangers.includes('Machette ou faucille'), 'Test de gravité et danger : cas grave et travail dangereux');
  nt = await su(`select titre from gecci_notifications order by cree_le`);
  ok(nt.length === 3 && /cas grave/.test(nt[2].titre), 'L’administrateur est prévenu du cas grave');
  p.doc.querySelector(`[data-act="editCas"][data-id="${c.id}"]`).click(); await sleep(200);
  fill('k-st', 'Clos'); fill('k-v1', '2027-01-10'); fill('k-v2', '2027-03-10');
  p.doc.querySelector('[data-act="saveCas"]').click(); await sleep(400);
  ok(p.toasts.some(t => /Clôture refusée, il manque : corrections, actions correctives \(cas grave\)/.test(t)) && (await casDocs())[0].statut !== 'Clos', 'Clôture refusée sans corrections ni actions correctives');
  p.doc.getElementById('gx-s-cas').value = 'ecole';
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('jpeg')], 'certificat-scolarite.jpg', { type: 'image/jpeg' })];
  p.doc.querySelector('[data-act="gxCasPiece"]').click(); await sleep(900);
  ok(((await casDocs())[0].pieces || [])[0].sorte === 'ecole', 'Document du cas déposé (preuve de scolarisation)');
  ok(/Suivi SSRTE/.test(dr()) && p.doc.querySelector('[data-act="gxCasVersSsrte"]'), 'Fiche de cas : bloc et bouton vers le suivi SSRTE');
  // SSRTE → cas
  p.doc.querySelector('[data-act="close"]').click(); T.go('ssrtereg'); await sleep(300);
  p.doc.querySelector('[data-act="sasVis"][data-id="VIS-001"]').click(); await sleep(300);
  ok(/Ouvrir un cas « évaluer et traiter »/.test(dr()), 'Visite SSRTE avec travail des enfants : bouton « Ouvrir un cas »');
  p.doc.querySelector('[data-act="gxCasDepuisVisite"]').click(); await sleep(300);
  ok(T.S.page === 'cas' && p.doc.getElementById('gx-ca-source').value === 'Visite SSRTE' && p.doc.getElementById('gx-ca-visite').value === 'VIS-001' && p.doc.getElementById('k-vil').value === 'Doké', 'Fiche de cas pré-remplie depuis la visite (source, visite, village)');
  fill('k-age', '12'); fill('k-tache', 'transport de cabosses');
  p.doc.querySelector('[data-act="saveCas"]').click(); await sleep(900);
  ok((await casDocs()).some(x => x.visiteSsrte === 'VIS-001'), 'Cas créé et lié à la visite SSRTE');
  T.go('ssrtereg'); await sleep(200); p.doc.querySelector('[data-act="sasVis"][data-id="VIS-001"]').click(); await sleep(300);
  ok(/Cas ouvert : <b>CAS-/.test(dr()), 'La visite affiche ensuite le cas ouvert');
  ok(p.errors.length === 0, 'Éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- administrateur ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T; await sleep(800); T.go('cas'); await sleep(300);
  p.doc.querySelector('[data-act="gxAaValider"]').click(); await sleep(900);
  s = await sysDoc();
  ok(s.validation && s.validation.mot === 'Validée' && s.validation.par === 'admin@test' && s.validation.version === 'v1', 'Admin : procédure validée (nom, date, version)');
  h = pageHTML(p);
  ok(/Procédure validée<\/span> par admin@test/.test(h) && !/procédure validée par l’administrateur/.test(h), 'La page affiche « Procédure validée » et 5.1.4 n’est plus en manque de procédure');
  ok(p.errors.length === 0, 'Admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- éditeur : nouvelle version ---------- */
  p = await open('rainforest-alliance.html', 'editeur@test', 'A'); T = p.w.__T; T.go('cas'); await sleep(300);
  p.doc.querySelector('[data-act="gxAaSysteme"]').click(); await sleep(200);
  p.doc.getElementById('gx-aa-version').value = 'v2'; p.doc.querySelector('[data-act="gxAaSave"]').click(); await sleep(900);
  s = await sysDoc(); h = pageHTML(p);
  ok(s.version === 'v2' && s.validation.version === 'v1' && /Procédure non validée/.test(h), 'Nouvelle version : la procédure doit être validée à nouveau');
  p.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} en échec`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error(e); console.log(res.join('\n')); process.exit(2); });
