// Lot 1 (import Excel/CSV, pièces jointes, notifications) : même banc d'essai que test_ui.js.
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
  const ids = await seed(); const g = ids.g; const A = U['admin@test'], E = U['editeur@test'];
  const L = '00000000-0000-0000-0000-0000000000a1', X = '00000000-0000-0000-0000-0000000000a2';
  await su(`insert into auth.users(id,email) values ($1,'lecteur@test'),($2,'dehors@test') on conflict do nothing`, [L, X]);
  await runAs(A, `select public.ra_add_member($1,'lecteur@test','lecteur')`, [g]);
  await su(`insert into storage.buckets(id,name) values ('gecci-pro','gecci-pro') on conflict do nothing`);
  const dep = (uid, name) => runAs(uid, `insert into storage.objects(bucket_id,name) values ('gecci-pro',$1)`, [name]);
  const lit = async (uid, name) => ((await runAs(uid, `select name from storage.objects where name=$1`, [name])).data || []).length;

  /* ---------- base : pièces jointes ---------- */
  ok(!(await dep(E, `ra/${g}/producteurs/P1/1-accord.pdf`)).error, 'Base : un éditeur dépose une pièce sur un membre');
  ok(!!(await dep(E, `ra/${g}/primes/V1/1-recu.pdf`)).error, 'Base : dépôt refusé sur un registre verrouillé (primes)');
  ok(!!(await dep(L, `ra/${g}/producteurs/P1/2-x.pdf`)).error, 'Base : dépôt refusé au lecteur');
  ok(!!(await dep(X, `ra/${g}/producteurs/P1/3-x.pdf`)).error, 'Base : dépôt refusé à un compte hors du groupe');
  ok(!!(await dep(E, `ra/pas-un-groupe/producteurs/P1/4-x.pdf`)).error && !!(await dep(E, `ra/${g}/producteurs`)).error, 'Base : chemin mal formé refusé');
  ok(!(await dep(A, `ra/${g}/primes/V1/5-recu.pdf`)).error, 'Base : l’administrateur dépose sur un registre verrouillé');
  ok(await lit(L, `ra/${g}/producteurs/P1/1-accord.pdf`) === 1 && await lit(X, `ra/${g}/producteurs/P1/1-accord.pdf`) === 0, 'Base : le lecteur du groupe lit la pièce, un compte extérieur non');
  ok(await lit(E, `ra/${g}/primes/V1/5-recu.pdf`) === 0 && await lit(A, `ra/${g}/primes/V1/5-recu.pdf`) === 1, 'Base : pièce d’un registre verrouillé invisible pour l’éditeur');
  { const u = await runAs(E, `update storage.objects set name = name || '-modifie' where name like 'ra/%'`); const d = await runAs(E, `delete from storage.objects where name like 'ra/%'`);
    const reste = (await su(`select count(*)::int n from storage.objects`))[0].n; ok(reste === 2, `Base : aucune pièce modifiée ni supprimée par l’éditeur (${reste} pièces)`); }

  /* ---------- base : notifications ---------- */
  ok(!(await runAs(E, `insert into gecci_notifications(famille,group_id,titre,cree_par) values ('ra',$1,'Import de 3 membres',$2)`, [g, A])).error, 'Base : un éditeur envoie une notification');
  const n1 = (await su(`select cree_par, cree_par_email from gecci_notifications order by id desc limit 1`))[0];
  ok(n1.cree_par === E && n1.cree_par_email === 'editeur@test', 'Base : l’auteur de la notification ne peut pas être falsifié');
  ok(!!(await runAs(X, `insert into gecci_notifications(famille,group_id,titre) values ('ra',$1,'intrus')`, [g])).error, 'Base : notification refusée à un compte hors du groupe');
  ok(((await runAs(A, `select id from gecci_notifications`)).data || []).length === 1 && ((await runAs(L, `select id from gecci_notifications`)).data || []).length === 0, 'Base : l’administrateur voit la notification, le lecteur non');
  ok(!!(await runAs(E, `select public.gecci_notif_lue('ra',$1,null)`, [g])).error, 'Base : seul l’administrateur marque les notifications comme lues');
  ok(!!(await runAs(E, `update gecci_notifications set lu_le = now()`)).error || (await su(`select count(*)::int n from gecci_notifications where lu_le is not null`))[0].n === 0, 'Base : l’éditeur ne modifie pas une notification');

  /* ---------- écran : import des membres par l'éditeur ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A'); let T = p.w.__T;
  T.go('producteurs'); await sleep(200);
  const b = p.doc.querySelector('[data-act="gxImpProd"]'); ok(b && !b.disabled, 'Membres : bouton « Importer (Excel ou CSV) » actif pour l’éditeur');
  b.click(); await sleep(100); ok(p.doc.querySelector('#gx-ov'), 'Membres : l’assistant d’import s’ouvre');
  const fichier = xlsx([
    ['REGISTRE DES MEMBRES 2026'],
    ['Code producteur', 'Nom du producteur', 'Prénoms', 'Genre', 'Date de naissance', 'Village', 'Contact', 'Numéro carte producteur', 'Mode d’exploitation', 'Taille du ménage', 'Enfants 5-17', 'Enfants scolarisés', 'Accord d’adhésion signé'],
    ['P1', 'Kouassi', 'Ama', 'Femme', 30355, 'Doké', '0707070707', 'CI-0001', 'Propriétaire', 6, 2, 2, 'Oui'],
    ['', 'Yao', 'Koffi', 'Homme', '12/03/1975', 'Doké', '', 'CI-0002', 'abougnon', 4, 1, 1, 'non'],
    ['', 'Traoré', 'Awa', 'F', 1990, 'Gbéta', '', 'CI-0002', '', 3, 0, 0, ''],
    ['', '', 'SansNom', 'M', 1980, 'Gbéta', '', '', '', '', '', '', ''],
    ['', 'Bamba', 'Issa', 'M', 1985, 'Gbéta', '', 'CI-0004', '', 5, 1, 3, ''],
  ]);
  await choisirFichier(p, fichier, 'GMR_SOCAYAB.xlsx');
  let h = p.doc.querySelector('#gx-step').innerHTML;
  ok(/GMR 2026/.test(h) && /Ligne 2/.test(h), 'Import : bonne feuille et ligne des titres trouvées automatiquement');
  const sel = (k) => { const s = p.doc.querySelector(`select[data-k="${k}"]`); return s && s.value !== '' ? s.options[s.selectedIndex].text : ''; };
  ok(sel('nom') === 'Nom du producteur' && sel('carte') === 'Numéro carte producteur' && sel('sexe') === 'Genre' && sel('naissance') === 'Date de naissance' && sel('menage') === 'Taille du ménage', `Import : colonnes associées automatiquement (nom, carte, genre, naissance, ménage)`);
  ok(/2 ligne\(s\) prête\(s\)/.test(h) && /1 mise\(s\) à jour/.test(h) && /3 ligne\(s\) refusée\(s\)/.test(h), 'Import : 2 lignes prêtes (1 mise à jour), 3 refusées');
  ok(/carte CI-0002 en double/.test(h) && /Nom manquant/.test(h) && /scolarisés/.test(h), 'Import : motifs de refus clairs (carte en double, nom manquant, enfants)');
  await importer(p);
  ok(/2 ligne\(s\) enregistrée\(s\)/.test(p.doc.querySelector('#gx-step').innerHTML), 'Import : 2 membres enregistrés');
  let rows = await su(`select id, data from ra_docs where group_id=$1 and collection='producteurs' order by id`, [g]);
  const P1 = rows.find(r => r.id === 'P1'), neuf = rows.find(r => r.data.carte === 'CI-0002');
  ok(P1 && P1.data.carte === 'CI-0001' && P1.data.sexe === 'F' && P1.data.naissance === 1983 && P1.data.accord === true && P1.data.nom === 'KOUASSI' && P1.data.village === 'Doké', 'Import : membre existant mis à jour (carte, sexe, année tirée de la date Excel, accord)');
  ok(neuf && neuf.id === 'PR-CI-000001' && neuf.data.naissance === 1975 && neuf.data.exploitation === 'Métayer (abougnon)' && neuf.data.statut === 'Actif', 'Import : nouveau membre codé PR-CI-000001, valeurs reconnues');
  p.doc.querySelector('#gx-fin').click(); await sleep(200);
  let n = await su(`select titre, page from gecci_notifications where titre like 'Import de 2%'`); ok(n.length === 1 && n[0].page === 'producteurs', 'Import : l’administrateur est notifié de l’import fait par l’éditeur');

  /* ---------- écran : import des parcelles (CSV) ---------- */
  await sleep(500); T.go('parcelles'); await sleep(200);
  p.doc.querySelector('[data-act="gxImpParc"]').click(); await sleep(100);
  const csv = 'Code producteur;Superficie (ha);Latitude;Longitude;Risque;Aire protégée\nP1;2,5;5,812345;-6,612345;bas;non\nCI-0002;4,1;5.9;-6.7;;oui\nP9;1;;;;\nP1;0;;;;\nP1;3;48.85;2.35;;\n';
  await choisirFichier(p, Buffer.from(csv, 'utf8'), 'parcelles.csv');
  h = p.doc.querySelector('#gx-step').innerHTML;
  ok(/2 ligne\(s\) prête\(s\)/.test(h) && /introuvable/.test(h) && /superficie mesurée/.test(h) && /hors de Côte/.test(h), 'Parcelles : 2 prêtes, 3 refusées (membre inconnu, superficie nulle, GPS hors CI)');
  await importer(p);
  rows = await su(`select id, data from ra_docs where group_id=$1 and collection='parcelles' order by id`, [g]);
  const pa1 = rows.find(r => r.data.producteur === 'P1'), pa2 = rows.find(r => r.data.producteur === 'PR-CI-000001');
  ok(pa1 && pa1.id === 'PAR-CI-P1-P01' && pa1.data.surface === 2.5 && pa1.data.lat === '5.812345' && pa1.data.risque === 'À vérifier' && pa1.data.risqueMotifs.some(m => /année de plantation inconnue/.test(m)), 'Parcelles : virgules décimales comprises ; risque « bas » déclaré relevé à « À vérifier » (année inconnue, lot 2)');
  ok(pa2 && pa2.data.statut === 'Exclue' && pa2.data.zoneProtegee === true, 'Parcelles : parcelle en aire protégée importée en « Exclue », rattachée par n° de carte');
  p.doc.querySelector('#gx-fin').click();

  /* ---------- écran : pièces jointes d'un membre ---------- */
  await sleep(400); T.go('producteurs'); await sleep(200);
  p.w.document.querySelector('tr[data-id="P1"]').click(); await sleep(200);
  ok(/Pièces jointes/.test(p.doc.querySelector('.drawer').innerHTML), 'Membre : bloc « Pièces jointes » dans la fiche');
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF-1.4 test')], 'Accord signé Kouassi.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('#gx-sorte').value = 'engagement';
  p.doc.querySelector('[data-act="gxPieceProd"]').click(); await sleep(800);
  const m = (await su(`select data from ra_docs where group_id=$1 and collection='producteurs' and id='P1'`, [g]))[0].data;
  ok(m.pieces && m.pieces.length === 1 && m.pieces[0].sorte === 'engagement' && /^ra\/.+\/producteurs\/P1\/\d+-Accord_sign/.test(m.pieces[0].chemin) && m.engagement === true, 'Membre : pièce déposée, rangée sous le membre, engagement coché');
  ok((await su(`select count(*)::int n from storage.objects where name = $1`, [m.pieces[0].chemin]))[0].n === 1, 'Membre : le fichier est bien dans le stockage privé');
  ok(/Accord signé Kouassi\.pdf/.test(p.doc.querySelector('.drawer').innerHTML), 'Membre : la pièce apparaît dans la fiche');
  ok(p.errors.length === 0, 'Éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- lecteur : pas d'import ---------- */
  U['lecteur@test'] = L;
  p = await open('rainforest-alliance.html', 'lecteur@test', 'A'); T = p.w.__T; T.go('producteurs'); await sleep(200);
  ok(p.doc.querySelector('[data-act="gxImpProd"]').disabled, 'Lecteur : bouton d’import désactivé');
  ok(!p.doc.querySelector('.gx-bell'), 'Lecteur : pas de cloche de notifications');
  p.close();

  /* ---------- administrateur : cloche ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T; await sleep(800); T.go('tableau'); await sleep(300);
  const nonLues = (await su(`select count(*)::int n from gecci_notifications where lu_le is null`))[0].n;
  const bell = p.doc.querySelector('.gx-bell'); ok(bell && nonLues === 3 && new RegExp('<b>' + nonLues + '</b>').test(bell.innerHTML), `Admin : cloche avec ${nonLues} notifications non lues`);
  bell.click(); await sleep(100); ok(/Import de 2 membre/.test(p.doc.querySelector('#gx-panel').innerHTML), 'Admin : la notification s’affiche dans le panneau');
  const cible = Array.from(p.doc.querySelectorAll('[data-gx-n]')).find(x => /Import de 2 membre/.test(x.textContent)); cible.click(); await sleep(600);
  ok(T.S.page === 'producteurs' && (await su(`select count(*)::int n from gecci_notifications where lu_le is null and titre like 'Import de 2 membre%'`))[0].n === 0 && (await su(`select count(*)::int n from gecci_notifications where lu_le is null`))[0].n === 2, 'Admin : un clic ouvre la page Membres et marque la notification lue');
  ok(p.errors.length === 0, 'Admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- Fairtrade : même socle ---------- */
  p = await open('fairtrade.html', 'editeur@test', 'A'); T = p.w.__T; T.go('producteurs'); await sleep(200);
  ok(p.doc.querySelector('[data-act="gxImpProd"]') && p.errors.length === 0, 'Fairtrade : import des membres présent, aucune erreur JavaScript');
  p.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} en échec`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error(e); console.log(res.join('\n')); process.exit(2); });
