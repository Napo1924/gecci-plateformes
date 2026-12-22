// Lot 8 (audit interne complet : dossier, échantillon selon le risque, liste de contrôle, entretiens, constats, piste d’audit, auditeurs) : même banc d’essai que test_ui.js.
// Test de bout en bout du verrou des modules : vraie page HTML (jsdom) + vraie base Postgres locale avec la migration.
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');
const nodeCrypto = require('crypto');
const { makeClient, runAs, pool } = require('./fakesupa');
const pgT = require('pg').types; [1082, 1114, 1184].forEach(o => pgT.setTypeParser(o, v => v)); // comme l’API Supabase : dates en texte
process.on('unhandledRejection', e => { (global.__rej = global.__rej || []).push(String(e && e.message || e)); });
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
// Balayage complet : chaque page de chaque plateforme, en administrateur puis en éditeur, avec des données.
(async () => {
  const ids = await seed(); const A = U['admin@test'];
  const hg = (await su(`select id from palm_groups where filiere='hevea'`))[0].id;
  await runAs(A, `insert into palm_docs(group_id,collection,id,data) values ($1,'config','main','{"structure":"Coop hévéa","prixOfficiel":555}'),($1,'producteurs','H1','{"id":"H1","nom":"Kone","village":"Gagnoa"}')`, [hg]);
  await runAs(A, `insert into ra_docs(group_id,collection,id,data) values ($1,'parcelles','PA1','{"id":"PA1","producteur":"P1","superficie":2.5,"lat":6.1,"lng":-5.9}'),($1,'achats','AC1','{"id":"AC1","producteur":"P1","date":"2026-12-01","poids":120,"prix":1200}'),($1,'formations','F1','{"id":"F1","theme":"Travail des enfants","date":"2026-11-10"}')`, [ids.g]);
  const fichiers = [['rainforest-alliance.html', 'A'], ['fairtrade.html', 'A'], ['rspo.html', 'A'], ['hevea.html', 'A'], ['iso9001.html', 'B'], ['iso14001.html', 'B'], ['iso45001.html', 'B'], ['iso22000.html', 'B']];
  for (const qui of ['admin@test', 'editeur@test']) for (const [f, t] of fichiers) {
    const p = await open(f, qui, t); const T = p.w.__T; const vides = [], err0 = p.errors.length;
    let pages;
    if (t === 'A') pages = T.NAV.flatMap(g => g[1].map(x => x[0]));
    else pages = [...new Set([...p.doc.querySelectorAll('#nav button[data-p]')].map(x => x.dataset.p))];
    const isoArgs = [];
    for (const pg of pages) {
      try { T.go(pg); } catch (e) { p.errors.push(pg + ' : ' + e.message); }
      await sleep(t === 'A' ? 150 : 250);
      const h = pageHTML(p); if (!h || h.replace(/<[^>]+>/g, '').trim().length < 20 || /Erreur d’affichage/.test(h)) vides.push(pg + (/Erreur d’affichage/.test(h) ? ' (erreur d’affichage)' : ''));
      if (t === 'B') { p.doc.querySelectorAll('[data-a]').forEach(x => isoArgs.push(['article', x.dataset.a])); p.doc.querySelectorAll('[data-doc]').forEach(x => isoArgs.push(['doc', x.dataset.doc])); }
      // ouvrir chaque bouton de fiche de la page (premier de chaque sorte) pour attraper les erreurs des tiroirs
      const vus = new Set();
      for (const b of [...p.doc.querySelectorAll('main [data-act], #main [data-act], .page [data-act]')].slice(0, 40)) {
        const a = b.dataset.act; if (vus.has(a) || /Save|Suppr|Del|Soumettre|Conforme|Approuver|Appliquer|Valider|Import|Imp|Piece|Export|Pdf|Csv|Xls|Imprimer|print|logout|Tab$|Tirer|B11|Notif|Lue|Envoyer|Ia|Rapport/i.test(a)) continue; vus.add(a);
        try { b.click(); await sleep(80); } catch (e) { p.errors.push(pg + '/' + a + ' : ' + e.message); }
        const c = p.doc.querySelector('[data-act="closeDrawer"], .drawer .x, [data-act="close"]'); if (c) { try { c.click(); } catch (e) {} } else if (p.w.closeDrawer) try { p.w.closeDrawer(); } catch (e) {}
        if (t === 'A') { try { T.go(pg); } catch (e) {} await sleep(40); }
      }
    }
    if (t === 'B') { const vus = new Set(); for (const [a, arg] of isoArgs) { if (vus.has(a + arg) || vus.size > 160) continue; vus.add(a + arg); try { T.go(a, arg); } catch (e) { p.errors.push(a + ' ' + arg + ' : ' + e.message); } await sleep(30); const h = pageHTML(p); if (/Erreur d’affichage/.test(h)) vides.push(a + ' ' + arg + ' (erreur d’affichage)'); } pages.push(...[...vus]); }
    ok(p.errors.length === err0, `${f} (${qui.split('@')[0]}) : ${pages.length} pages ouvertes sans erreur JavaScript` + (p.errors.length > err0 ? ' : ' + [...new Set(p.errors.slice(err0))].slice(0, 4).join(' | ') : ''));
    ok(!vides.length, `${f} (${qui.split('@')[0]}) : aucune page vide` + (vides.length ? ' : ' + vides.join(', ') : ''));
    p.close();
  }
  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} échoués`); await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(res.join('\n')); process.exit(1); });
