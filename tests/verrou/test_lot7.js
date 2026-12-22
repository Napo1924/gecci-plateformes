// Lot 7 (inspection interne façon FIA, décisions 1.4.3, import, rapport final, CAPA) : même banc d’essai que test_ui.js.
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
  const ids = await seed(); const g = ids.g; const A = U['admin@test'];
  await su(`insert into storage.buckets(id,name) values ('gecci-pro','gecci-pro') on conflict do nothing`);
  await su(`update ra_docs set data = data || '{"inspecteurs":"Kone Ali, Kouassi Paul","campagneDebut":"2026-10-01","rsi":"M. Bamba"}' where group_id=$1 and collection='config'`, [g]);
  const docs = async (col) => (await su(`select data from ra_docs where group_id=$1 and collection=$2 order by id`, [g, col])).map(r => r.data);

  /* ---------- éditeur ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A'); let T = p.w.__T;
  const CHK = T.REF.check;
  T.go('sci'); await sleep(300);
  let dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  ok(/Campagne 2026 : planification et suivi/.test(pageHTML(p)) && p.doc.querySelector('[data-act="gxImpIns"]') && p.doc.querySelector('[data-act="gxRapportIns"]'), 'Page : campagne, import Excel et rapport final');
  p.doc.querySelector('[data-act="gxPlanifier"]').click(); await sleep(900);
  let plan = await docs('insp_plan');
  ok(plan.length === 2 && plan.every(x => x.statut === 'Planifiée'), 'Planification : une ligne par membre de l’échantillon');
  const pl1 = plan.find(x => x.producteur === 'P1');
  p.doc.getElementById('gx-aff-' + pl1.id).value = 'Kouassi Paul';
  p.doc.querySelector(`[data-act="gxAffecter"][data-id="${pl1.id}"]`).click(); await sleep(400);
  ok(p.toasts.some(t => /Même nom de famille/.test(t)) && (await docs('insp_plan')).find(x => x.id === pl1.id).statut === 'Planifiée', 'Affectation refusée : inspecteur du même nom de famille que le membre');
  p.doc.getElementById('gx-aff-' + pl1.id).value = 'Kone Ali'; p.doc.getElementById('gx-le-' + pl1.id).value = '2026-12-23';
  p.doc.querySelector(`[data-act="gxAffecter"][data-id="${pl1.id}"]`).click(); await sleep(800);
  ok((await docs('insp_plan')).find(x => x.id === pl1.id).statut === 'Assignée', 'Affectation : inspection assignée à Kone Ali');
  p.doc.querySelector(`[data-act="gxInspecter"][data-id="${pl1.id}"]`).click(); await sleep(300);
  ok(p.doc.getElementById('i-prod').value === 'P1' && p.doc.getElementById('i-insp').value === 'Kone Ali' && p.doc.getElementById('gx-i-lat'), 'Inspection depuis le plan : membre et inspecteur pré-remplis, champs GPS');
  const r0 = p.doc.querySelector(`.i-rep[data-q="${CHK[0].k}"]`); r0.value = 'NC'; p.doc.querySelector(`.i-grav[data-q="${CHK[0].k}"]`).value = 'Majeure';
  p.doc.getElementById('i-date').value = '2026-12-22';
  p.doc.querySelector('[data-act="saveInsp"]').click(); await sleep(400);
  ok(p.toasts.some(t => /attestation d’indépendance/.test(t)) && !(await docs('inspections')).length, 'Inspection refusée sans attestation d’indépendance');
  p.doc.getElementById('gx-i-indep').checked = true; p.doc.getElementById('gx-i-lat').value = '48.85'; p.doc.getElementById('gx-i-lon').value = '2.35';
  p.doc.querySelector('[data-act="saveInsp"]').click(); await sleep(400);
  ok(p.toasts.some(t => /hors de Côte d’Ivoire/.test(t)), 'Coordonnées GPS hors de Côte d’Ivoire refusées');
  p.doc.getElementById('gx-i-lat').value = '6.123456'; p.doc.getElementById('gx-i-lon').value = '-5.654321';
  p.doc.querySelector('[data-act="saveInsp"]').click(); await sleep(1500);
  let ins = (await docs('inspections'))[0];
  ok(ins && ins.gps === true && ins.photo === false && ins.independance && ins.lat === '6.123456', 'Inspection enregistrée avec GPS valable, photo encore manquante');
  ok((await docs('insp_plan')).find(x => x.id === pl1.id).statut === 'Réalisée' && (await docs('nc')).some(n => n.inspection === ins.id && n.gravite === 'Majeure'), 'Plan passé à « Réalisée » et NC majeure créée');
  ok(new RegExp('Inspection ' + ins.id + ' · dossier').test(dr()) && /Photo manquante/.test(dr()) && /Suspendu des ventes certifiées/.test(dr()), 'Dossier ouvert : photo manquante, suggestion de suspension (NC majeure)');
  p.doc.getElementById('gx-s-ins').value = 'photo';
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('jpeg')], 'visite.jpg', { type: 'image/jpeg' })];
  p.doc.querySelector('[data-act="gxInsPiece"]').click(); await sleep(900);
  ins = (await docs('inspections'))[0];
  ok(ins.photo === true && ins.pieces[0].sorte === 'photo', 'Photo déposée : preuve photo validée');
  p.doc.getElementById('gx-ins-dec').value = 'Suspendu des ventes certifiées';
  p.doc.querySelector('[data-act="gxInsSave"]').click(); await sleep(300);
  ok(p.toasts.some(t => /revue par le responsable vient avant/.test(t)), 'Décision refusée avant la revue');
  p.doc.getElementById('gx-ins-revuLe').value = '2026-12-23'; p.doc.getElementById('gx-ins-revuPar').value = 'M. Bamba';
  p.doc.querySelector('[data-act="gxInsSave"]').click(); await sleep(300);
  ok(p.toasts.some(t => /datée et signée/.test(t)), 'Décision refusée sans date ni signataire');
  p.doc.getElementById('gx-ins-decLe').value = '2026-12-24'; p.doc.getElementById('gx-ins-decPar').value = 'Comité des sanctions, M. Diallo'; p.doc.getElementById('gx-ins-motif').value = 'NC majeure sur la carte du producteur';
  p.doc.getElementById('gx-ins-retour').value = '2026-12-26'; p.doc.getElementById('gx-ins-plan').value = 'Refaire la carte avant le 15 janvier';
  p.doc.querySelector('[data-act="gxInsSave"]').click(); await sleep(900);
  ins = (await docs('inspections'))[0];
  ok(ins.decision === 'Suspendu des ventes certifiées' && ins.decisionPar && ins.retourLe === '2026-12-26', 'Décision signée et retour au producteur enregistrés');
  let nt = await su(`select titre, page, ref from gecci_notifications order by cree_le`);
  ok(nt.some(n => n.ref === ins.id && n.page === 'sci' && /Suspendu/.test(n.titre)), 'L’administrateur est prévenu de la suspension');
  T.go('sci'); await sleep(200);
  ok(new RegExp(ins.id + '[\\s\\S]*?Retour fait au producteur').test(pageHTML(p)), 'Liste des inspections : étape du dossier affichée');
  // import Excel
  p.doc.querySelector('[data-act="gxImpIns"]').click(); await sleep(300);
  await choisirFichier(p, xlsx([['Code membre', 'Date', 'Inspecteur', 'Latitude', 'Longitude', CHK[0].k, CHK[1].k], ['P2', '2026-12-20', 'Kone Ali', 6.2, -5.7, 'C', 'NC'], ['P9', '2026-12-20', 'Kone Ali', 6.2, -5.7, 'C', 'C']]), 'inspections.xlsx');
  const sh = p.doc.querySelector('#gx-sheet'); sh.value = '1'; sh.dispatchEvent(new p.w.Event('change')); await sleep(300);
  ok(/1 ligne\(s\) prête\(s\)/.test(p.doc.querySelector('#gx-step').textContent) && /1 ligne\(s\) refusée\(s\)/.test(p.doc.querySelector('#gx-step').textContent), 'Import : colonnes associées, membre inconnu refusé');
  await importer(p);
  const imp = (await docs('inspections')).find(x => x.producteur === 'P2');
  ok(imp && imp.importe && imp.reponses[CHK[1].k] === 'NC' && imp.gps === true && (await docs('nc')).some(n => n.inspection === imp.id), 'Import : inspection créée avec ses réponses, GPS et NC');
  const rap = p.w.GX.rapportInspection();
  ok(/Rapport final d’inspection interne et auto-évaluation/.test(rap) && /Conformité par domaine/.test(rap) && /Suspendu des ventes certifiées : 1/.test(rap) && /Comité des sanctions/.test(rap), 'Rapport final : conformité par domaine, décisions signées (1.4.2 et 1.4.3)');
  // CAPA
  p.doc.querySelector('[data-act="close"]') && p.doc.querySelector('[data-act="close"]').click();
  const nc1 = (await docs('nc')).find(n => n.inspection === ins.id);
  T.go('nc'); await sleep(200); p.doc.querySelector(`[data-act="editNC"][data-id="${nc1.id}"]`).click(); await sleep(200);
  ok(/CAPA/.test(dr()) && p.doc.getElementById('gx-nc-p3') && new RegExp('Ouverte par l’inspection[\\s\\S]*?' + ins.id).test(dr()), 'NC : bloc CAPA (pourquoi, dates) et lien vers l’inspection');
  p.doc.getElementById('n-st').value = 'Fermé'; p.doc.getElementById('n-prv').value = 'Nouvelle carte'; p.doc.getElementById('n-ver').value = 'Traore Awa';
  p.doc.querySelector('[data-act="saveNC"]').click(); await sleep(300);
  ok(p.toasts.some(t => /date de correction et la cause/.test(t)), 'Clôture refusée sans date de correction ni cause');
  p.doc.getElementById('gx-nc-corrLe').value = '2027-01-10'; p.doc.getElementById('gx-nc-p1').value = 'Carte perdue'; p.doc.getElementById('n-ver').value = 'Kone Ali';
  p.doc.querySelector('[data-act="saveNC"]').click(); await sleep(300);
  ok(p.toasts.some(t => /différent de l’auteur/.test(t)), 'Vérificateur identique à l’inspecteur refusé');
  p.doc.getElementById('n-ver').value = 'Traore Awa';
  p.doc.querySelector('[data-act="saveNC"]').click(); await sleep(900);
  const ncF = (await docs('nc')).find(n => n.id === nc1.id);
  ok(ncF.statut === 'Fermé' && ncF.pourquoi[0] === 'Carte perdue' && ncF.correctionLe === '2027-01-10', 'NC fermée avec CAPA documenté');
  ok(p.errors.length === 0, 'Éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- administrateur ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T; await sleep(800); T.go('tableau'); await sleep(200);
  p.doc.querySelector('.gx-bell').click(); await sleep(100);
  const el = [...p.doc.querySelectorAll('[data-gx-n]')].find(x => /Suspendu/.test(x.textContent)); el.click(); await sleep(700);
  dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  ok(T.S.page === 'sci' && new RegExp('Inspection ' + ins.id).test(dr()) && /visite\.jpg/.test(dr()), 'Admin : la notification ouvre le dossier de l’inspection');
  ok(p.errors.length === 0, 'Admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} en échec`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error(e); console.log(res.join('\n')); process.exit(2); });
