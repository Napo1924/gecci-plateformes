// Lot 4 (formations : liste de présence et photo obligatoires, PV généré automatiquement) : même banc d’essai que test_ui.js.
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
  const ids = await seed(); const g = ids.g;
  await su(`insert into storage.buckets(id,name) values ('gecci-pro','gecci-pro') on conflict do nothing`);
  const docs = async () => (await su(`select data from ra_docs where group_id=$1 and collection='formations' order by id`, [g])).map(r => r.data);

  /* ---------- éditeur ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A'); let T = p.w.__T;
  T.go('formation'); await sleep(300);
  ok(/data-t="sessions"/.test(pageHTML(p)) && /Procès-verbaux \(PV\)/.test(pageHTML(p)), 'Page : onglets « Sessions » et « Procès-verbaux (PV) »');
  p.doc.querySelector('[data-act="newForm"]').click(); await sleep(200);
  let dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  ok(!p.doc.querySelector('#f-ph') && /déposez la liste de présence signée et la photo/.test(dr()), 'Création : plus de case « photos archivées », le dépôt des vraies pièces est annoncé');
  p.doc.querySelector('#f-th').value = '1'; p.doc.querySelector('#f-lieu').value = 'Doké'; p.doc.querySelector('#f-form').value = 'M. Koné';
  p.doc.querySelector('#f-ta').value = '40'; p.doc.querySelector('#f-tp').value = '80';
  p.doc.querySelector('.f-part[value="P1"]').checked = true;
  p.doc.querySelector('[data-act="saveForm"]').click(); await sleep(1000);
  let d = await docs(); const id = d[0] && d[0].id;
  ok(d.length === 1 && d[0].participants.length === 1 && d[0].photos === false, 'Création : session enregistrée, dossier non complet');
  ok(new RegExp('Session ' + id + ' · dossier de formation').test(dr()) && /gx-bad/.test(dr()), 'Création : le dossier de la session s’ouvre aussitôt, preuves manquantes en rouge');
  p.doc.querySelector('[data-act="close"]').click(); await sleep(100);
  ok(/Il manque la liste de présence signée et la photo de la formation/.test(pageHTML(p)) && /1 session\(s\) attendent leurs preuves/.test(pageHTML(p)), 'Liste : la session affiche ce qui manque, alerte en haut');
  p.doc.querySelector('[data-act="newForm"]').click(); await sleep(200);
  ok(new RegExp('Session ' + id).test(dr()) && p.toasts.some(t => /Déposez d’abord la liste de présence/.test(t)), 'Blocage : pas de nouvelle session avant les preuves de la précédente');
  p.doc.querySelector('#gx-s-for').value = 'presence';
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF-1.4 liste')], 'Liste presence Doke.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('[data-act="gxForPiece"]').click(); await sleep(900);
  d = await docs();
  ok(d[0].pieces.length === 1 && d[0].pieces[0].sorte === 'presence' && d[0].photos === false, 'Dépôt : liste de présence rangée, dossier encore incomplet');
  ok((await su(`select count(*)::int n from storage.objects where name like $1`, [`ra/${g}/formations/${id}/%`]))[0].n === 1, 'Dépôt : fichier dans le stockage privé, sous la session');
  p.doc.querySelector('#gx-s-for').value = 'photo';
  p.doc.querySelector('[data-act="gxForPiece"]').click(); await sleep(700);
  ok((await docs())[0].pieces.length === 1 && p.toasts.some(t => /n’est pas une photo/.test(t)), 'Photo : un PDF est refusé comme photo');
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('jpeg')], 'groupe.jpg', { type: 'image/jpeg' })];
  p.doc.querySelector('#gx-s-for').value = 'photo';
  p.doc.querySelector('[data-act="gxForPiece"]').click(); await sleep(900);
  d = await docs();
  ok(d[0].pieces.length === 2 && d[0].photos === true && !!d[0].complet_le, 'Dépôt de la photo : dossier complet');
  let nt = await su(`select titre, page, ref from gecci_notifications`);
  ok(nt.length === 1 && nt[0].ref === id && nt[0].page === 'formation' && /dossier complet/.test(nt[0].titre), 'L’administrateur est prévenu que le dossier est complet');
  // liste Excel : coche les présents par code ou par nom
  p.w.GX.choisir = async () => [new p.w.File([xlsx([['N°', 'Code membre', 'Nom et prénoms', 'Signature'], [1, 'P2', 'Yao Konan', 'x'], [2, '', 'Kouassi Ama', 'x'], [3, '', 'Inconnu Total', 'x']])], 'liste.xlsx')];
  p.doc.querySelector('[data-act="gxForListe"]').click(); await sleep(1200);
  d = await docs();
  ok(d[0].participants.length === 2 && d[0].participants.includes('P2') && p.toasts.some(t => /2 membre\(s\) reconnu\(s\), 1 ajouté/.test(t)), 'Liste Excel : présents cochés par code ou nom (2 reconnus, 1 ajouté)');
  p.doc.querySelector('#gx-f-obs').value = 'Bonne participation des femmes.'; p.doc.querySelector('#gx-f-rec').value = 'Refaire le thème 1 à Gnamien.';
  p.doc.querySelector('[data-act="gxForSave"]').click(); await sleep(700);
  ok((await docs())[0].observations === 'Bonne participation des femmes.', 'Observations et recommandations enregistrées');
  T.go('formation'); await sleep(200);
  ok(/Dossier complet/.test(pageHTML(p)) && !/attendent leurs preuves/.test(pageHTML(p)), 'Liste : « Dossier complet », plus d’alerte');
  p.doc.querySelector('[data-act="gxForTab"][data-t="pv"]').click(); await sleep(200);
  const h = pageHTML(p);
  ok(/Procès-verbal de session de formation/.test(h) && new RegExp('PV-' + id).test(h) && /Coop test/.test(h), 'PV : généré automatiquement avec l’en-tête de la coopérative et son numéro');
  ok(/2 membre\(s\) : 1 homme\(s\), 1 femme\(s\)/.test(h) && /Yao Konan/.test(h) && /Kouassi Ama/.test(h), 'PV : participants, répartition hommes-femmes et liste des présents');
  ok(/Progression : \+40 points/.test(h) && /Bonne participation des femmes/.test(h) && /Refaire le thème 1/.test(h), 'PV : évaluation, observations et recommandations');
  ok(/Liste de présence signée : Liste presence Doke\.pdf/.test(h) && /Photo de la formation : groupe\.jpg/.test(h) && /Le responsable du SGI/.test(h), 'PV : preuves jointes et cadres de signature');
  let imprime = ''; p.w.open = () => ({ document: { write: (s) => { imprime = s; }, close() { } }, focus() { }, print() { } });
  p.doc.querySelector('[data-act="gxForImprimer"]').click(); await sleep(400);
  ok(/<title>PV-/.test(imprime) && /Procès-verbal/.test(imprime), 'PV : impression ou enregistrement en PDF');
  T.go('formation'); p.doc.querySelector('[data-act="gxForTab"][data-t="sessions"]').click(); await sleep(150);
  p.doc.querySelector('[data-act="newForm"]').click(); await sleep(200);
  ok(/Nouvelle session de formation/.test(dr()), 'Après dépôt des preuves, une nouvelle session est possible');
  ok(p.errors.length === 0, 'Éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- administrateur ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T; await sleep(800); T.go('tableau'); await sleep(200);
  p.doc.querySelector('.gx-bell').click(); await sleep(100);
  p.doc.querySelector('[data-gx-n]').click(); await sleep(700);
  dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  ok(T.S.page === 'formation' && new RegExp('Session ' + id).test(dr()) && /groupe\.jpg/.test(dr()), 'Admin : la notification ouvre le dossier de la session avec ses pièces');
  ok(p.errors.length === 0, 'Admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} en échec`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error(e); console.log(res.join('\n')); process.exit(2); });
