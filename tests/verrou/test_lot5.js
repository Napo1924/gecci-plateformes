// Lot 5 (réclamations : comité, Protocole de résolution de l’Annexe sociale v1.3, retour au plaignant) : même banc d’essai que test_ui.js.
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
  await su(`delete from ra_docs where group_id=$1 and collection='plaintes'`, [g]);
  const pl = async () => (await su(`select data from ra_docs where group_id=$1 and collection='plaintes' order by id`, [g])).map(r => r.data);

  /* ---------- base ---------- */
  const insC = (uid) => runAs(uid, `insert into ra_docs(group_id,collection,id,data) values ($1,'plaintes_comite','COMITE','{"id":"COMITE","membres":[]}') on conflict (group_id,collection,id) do update set data = excluded.data`, [g]);
  ok(!!(await insC(E)).error, 'Base : sans accès au module « Réclamations », l’éditeur ne peut pas écrire le comité');
  await runAs(A, `select public.ra_acces_donner($1,$2,'plaintes',true)`, [g, E]);
  ok(!(await insC(E)).error, 'Base : avec l’accès au module, l’éditeur enregistre le comité');
  await su(`delete from ra_docs where group_id=$1 and collection='plaintes_comite'`, [g]);

  /* ---------- éditeur ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A'); let T = p.w.__T;
  T.go('plaintes'); await sleep(300);
  let dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  ok(/Comité de réclamation/.test(pageHTML(p)) && /aucun membre enregistré/.test(pageHTML(p)), 'Page : carte du comité, « aucun membre enregistré »');
  p.doc.querySelector('[data-act="gxPlComite"]').click(); await sleep(200);
  const fill = (id, v) => { const e = p.doc.getElementById(id); e.value = v; };
  fill('gx-cm-n0', 'Konan Yao'); fill('gx-cm-r0', 'président'); fill('gx-cm-p0', 'Membres producteurs'); fill('gx-cm-s0', 'H'); fill('gx-cm-f0', '2026-11-10');
  fill('gx-cm-n1', 'Adjoua Brou'); fill('gx-cm-r1', 'secrétaire'); fill('gx-cm-p1', 'Femmes'); fill('gx-cm-s1', 'F');
  fill('gx-cm-canaux', 'Boîte fermée à clé au magasin\nWhatsApp du délégué'); fill('gx-cm-langues', 'français, baoulé');
  p.doc.querySelector('[data-act="gxPlComiteSave"]').click(); await sleep(800);
  let h = pageHTML(p);
  ok(/Konan Yao \(président\) · Membres producteurs/.test(h) && /1 membre\(s\) non formé\(s\)/.test(h) && /1 femme\(s\) sur 2/.test(h), 'Comité : membres, représentant des producteurs, membre non formé signalé, femmes comptées');
  // plainte « droits »
  p.doc.querySelector('[data-act="newPl"]').click(); await sleep(200);
  ok(/<option[^>]*>Travail forcé<\/option>/.test(dr()) && /<option[^>]*>Discrimination<\/option>/.test(dr()), 'Formulaire : catégories des droits (travail forcé, discrimination…)');
  const cat = p.doc.getElementById('l-cat'); cat.value = 'Travail des enfants'; cat.dispatchEvent(new p.w.Event('change', { bubbles: true })); await sleep(100);
  ok(p.doc.getElementById('gx-pl-voie').value === 'droits' && !p.doc.querySelector('[data-gx-voie="droits"]').hidden && p.doc.querySelector('[data-gx-voie="ordinaire"]').hidden, 'Catégorie « Travail des enfants » : bascule vers le Protocole de résolution');
  ok(/Annexe sociale Rainforest Alliance v1\.3/.test(dr()) && (dr().match(/gx-pl-q\d/g) || []).length === 4, 'Protocole : 6 étapes et les 4 questions du test de gravité');
  fill('l-obj', 'Enfant de 12 ans vu au traitement phytosanitaire'); fill('l-date', '2026-12-20');
  p.doc.querySelector('[data-act="savePl"]').click(); await sleep(900);
  let d = await pl(); const id = d[0] && d[0].id;
  ok(d.length === 1 && d[0].voie === 'droits' && d[0].gravite === 'Normale', 'Enregistrement : réclamation sur la voie « droits »');
  let nt = await su(`select titre, page, ref from gecci_notifications order by cree_le`);
  ok(nt.length === 1 && nt[0].ref === id && /atteinte aux droits/.test(nt[0].titre), 'L’administrateur est prévenu d’une atteinte aux droits');
  h = pageHTML(p);
  ok(new RegExp(id + '[\\s\\S]*?1\\. Cas transmis au comité de réclamation').test(h), 'Étapes en cours : étape 1, transmission au comité');
  // test de gravité
  T.go('plaintes'); await sleep(100); p.doc.querySelector(`tr[data-act="editPl"][data-id="${id}"]`).click(); await sleep(200);
  ok(/Test de gravité/.test(dr()) && /<table class="gx-t"><thead><tr><th>Étape<\/th>/.test(dr()), 'Fiche : tableau des étapes avec échéances');
  fill('gx-pl-transmis', '2026-12-20'); fill('gx-pl-protege', '2026-12-21'); fill('gx-pl-mesures', 'Retrait immédiat, accompagnement par l’ONG');
  fill('gx-pl-q0', 'oui'); fill('gx-pl-q1', 'non'); fill('gx-pl-q2', ''); fill('gx-pl-graviteLe', '2026-12-22');
  p.doc.querySelector('[data-act="savePl"]').click(); await sleep(500);
  ok(p.toasts.some(t => /répondez aux 4 questions/.test(t)), 'Test de gravité : les 4 réponses sont exigées');
  fill('gx-pl-q2', 'non'); fill('gx-pl-q3', 'non');
  p.doc.querySelector('[data-act="savePl"]').click(); await sleep(900);
  d = await pl();
  ok(d[0].gravite === 'Grave' && d[0].questions.join(',') === 'oui,non,non,non', 'Un « oui » : le cas devient grave');
  nt = await su(`select titre from gecci_notifications order by cree_le`);
  ok(nt.length === 2 && /cas grave/.test(nt[1].titre), 'L’administrateur est prévenu du cas grave');
  // clôture refusée puis acceptée
  p.doc.querySelector(`tr[data-act="editPl"][data-id="${id}"]`).click(); await sleep(200);
  fill('l-st', 'Fermé'); p.doc.querySelector('[data-act="savePl"]').click(); await sleep(400);
  ok(p.toasts.some(t => /Clôture impossible, il manque : .*corrections.*cause profonde.*suivi.*représailles/.test(t)) && (await pl())[0].statut !== 'Fermé', 'Clôture refusée tant que corrections, causes, suivi et protection manquent');
  fill('gx-pl-corrigeLe', '2026-12-28'); fill('gx-pl-corrections', 'Enfant scolarisé, kit scolaire'); fill('gx-pl-cause', 'Manque de main-d’œuvre');
  fill('gx-pl-actionsLe', '2027-03-01'); fill('gx-pl-actions', 'Groupe d’entraide pour les traitements'); fill('gx-pl-suivi1', '2027-01-15');
  fill('gx-pl-communique', '2026-12-29'); fill('gx-pl-moyen', 'Rencontre en personne'); p.doc.getElementById('gx-pl-represailles').checked = true;
  p.doc.querySelector('[data-act="savePl"]').click(); await sleep(900);
  d = await pl();
  ok(d[0].statut === 'Fermé' && d[0].represailles === true && d[0].communique === '2026-12-29', 'Clôture acceptée avec toutes les étapes et le retour au plaignant');
  // plainte ordinaire en retard
  p.doc.querySelector('[data-act="newPl"]').click(); await sleep(200);
  fill('l-obj', 'Bascule mal réglée au magasin'); fill('l-date', '2026-10-01');
  p.doc.querySelector('[data-act="savePl"]').click(); await sleep(900);
  d = await pl(); const o = d.find(x => x.objet.startsWith('Bascule'));
  ok(o && o.voie === 'ordinaire', 'Catégorie « Pesée » : procédure ordinaire');
  h = pageHTML(p);
  ok(new RegExp(o.id + '[\\s\\S]*?Accusé de réception[\\s\\S]*?En retard').test(h) && /1 en retard/.test(h), 'Procédure ordinaire : accusé de réception en retard signalé');
  ok(!(await su(`select 1 from gecci_notifications where ref=$1`, [o.id])).length, 'Pas de notification pour une réclamation ordinaire');
  // document
  p.doc.querySelector(`tr[data-act="editPl"][data-id="${o.id}"]`).click(); await sleep(200);
  p.doc.getElementById('gx-s-pl').value = 'fiche';
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF fiche')], 'fiche-plainte.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('[data-act="gxPlPiece"]').click(); await sleep(900);
  d = await pl();
  ok(d.find(x => x.id === o.id).pieces[0].sorte === 'fiche' && /fiche-plainte\.pdf/.test(dr()), 'Document : fiche de plainte déposée et affichée');
  // délais d'un cas relevé en audit : 10 et 50 semaines après le dernier jour d'audit
  const et = p.w.GX.plEtapes({ date: '2026-12-01', categorie: 'Travail forcé', parAuditeur: true, finAudit: '2026-12-05' });
  ok(et[3].ech === '2027-02-13' && et[4].ech === '2027-11-20', 'Cas relevé en audit : échéances à 10 et 50 semaines du dernier jour d’audit');
  ok(p.errors.length === 0, 'Éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- administrateur ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T; await sleep(800); T.go('tableau'); await sleep(200);
  p.doc.querySelector('.gx-bell').click(); await sleep(100);
  p.doc.querySelectorAll('[data-gx-n]')[1].click(); await sleep(700);
  dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  ok(T.S.page === 'plaintes' && new RegExp(id + ' · fiche de réclamation').test(dr()), 'Admin : la notification ouvre la fiche de la réclamation');
  ok(p.errors.length === 0, 'Admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} en échec`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error(e); console.log(res.join('\n')); process.exit(2); });
