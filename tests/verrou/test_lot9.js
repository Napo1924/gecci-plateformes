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
  const ids = await seed(); const g = ids.g; const A = U['admin@test'], E = U['editeur@test'];
  await su(`insert into storage.buckets(id,name) values ('gecci-pro','gecci-pro') on conflict do nothing`);
  await su(`insert into ra_docs(group_id,collection,id,data) values ($1,'producteurs','P1','{"id":"P1","nom":"Kouassi","statut":"Actif","village":"Doké","carte":"CCC-1","carteStatut":"Active","accord":true,"consentement":true,"engagement":true}'),
    ($1,'parcelles','PA1','{"id":"PA1","producteur":"P1","surface":2,"lat":6.1,"lon":-5.2,"statut":"Active","risque":"Faible"}'),
    ($1,'parcelles','PA2','{"id":"PA2","producteur":"P2","surface":5,"lat":6.2,"lon":-5.3,"statut":"Active","risque":"À vérifier"}'),
    ($1,'achats','T1','{"id":"T1","producteur":"P1","carte":"CCC-1","poids":100}'),
    ($1,'docs','PR-GOV-RA-01','{"code":"PR-GOV-RA-01","statut":"Approuvé","version":"V1-0"}')
    on conflict (group_id,collection,id) do update set data=excluded.data`, [g]);
  const one = async (col, id) => ((await su(`select data from ra_docs where group_id=$1 and collection=$2 and id=$3`, [g, col, id]))[0] || {}).data;

  /* ---------- base ---------- */
  const up = (uid, col, id, data) => runAs(uid, `insert into ra_docs(group_id,collection,id,data) values ($1,$2,$3,$4) on conflict (group_id,collection,id) do update set data = excluded.data`, [g, col, id, JSON.stringify(data)]);
  ok(!(await up(E, 'politiques', 'POL-T', { titre: 'Arrêté test' })).error, 'Base : un membre enregistre un texte dans le registre « politiques »');
  ok(!!(await up(E, 'politiques', 'POL-T', { titre: 'Arrêté test', validation: { par: 'moi' } })).error, 'Base : un membre ne peut pas marquer un texte « Vérifié » (refus de la base)');
  ok(!!(await up(E, 'docs', 'PR-GOV-RA-01', { code: 'PR-GOV-RA-01', statut: 'Approuvé', approbation: { par: 'moi', version: 'V1-0' } })).error, 'Base : un membre ne peut pas approuver un document (refus de la base)');
  ok(!(await up(A, 'docs', 'PR-SNT-RA-01', { code: 'PR-SNT-RA-01', statut: 'Approuvé', version: 'V1-0', approbation: { par: 'admin@test', version: 'V1-0', le: '2026-12-22' } })).error, 'Base : l’administrateur approuve un document');
  ok(!(await up(E, 'docs', 'PR-SNT-RA-01', { code: 'PR-SNT-RA-01', statut: 'Appliqué', version: 'V1-0', approbation: { par: 'admin@test', version: 'V1-0', le: '2026-12-22' } })).error, 'Base : un membre peut faire évoluer un document approuvé sans toucher à l’approbation');
  await su(`delete from ra_docs where group_id=$1 and collection='politiques'`, [g]);

  /* ---------- éditeur ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A'); let T = p.w.__T; const GX = p.w.GX;
  const dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  const fill = (id, v) => { p.doc.getElementById(id).value = v; };
  const nav = p.doc.querySelector('.nav').innerHTML;
  ok(/data-go="referentiel"/.test(nav) && /data-go="politiques"/.test(nav), 'Menu « Référentiel » : référentiel des 144 exigences et politiques du cacao ajoutés');
  T.go('referentiel'); await sleep(250); let h = pageHTML(p);
  ok((h.match(/data-act="gxRefOuvrir"/g) || []).length === 144, 'Référentiel : les 144 exigences de la norme v1.4');
  p.doc.querySelector('[data-act="setf"][data-f="refCh"][data-v="5"]').click(); await sleep(150); h = pageHTML(p);
  const n5 = (h.match(/data-act="gxRefOuvrir"/g) || []).length;
  ok(n5 > 5 && n5 < 144 && !/data-n="1\.1\.1"/.test(h), `Filtre par chapitre : ${n5} exigences du chapitre 5 (social)`);
  p.doc.querySelector('[data-act="gxRefOuvrir"][data-n="5.1.1"]').click(); await sleep(200);
  ok(/Exigence 5\.1\.1/.test(dr()) && /Preuves documentaires attendues|Entretiens/.test(dr()) && /Ouvrir le dossier de preuve/.test(dr()), 'Fiche d’exigence : texte officiel, preuves, entretiens et lien vers le dossier de preuve');
  T.closeDrawer && T.closeDrawer();

  // matrice
  T.go('exigences'); await sleep(250); h = pageHTML(p);
  ok(!/class="inp ex-st"/.test(h) && /data-act="gxExOuvrir"/.test(h) && /Pilotage/.test(h), 'Matrice : chaque exigence s’ouvre dans une fiche de pilotage');
  const n0 = p.doc.querySelector('[data-act="gxExOuvrir"]').dataset.n; p.doc.querySelector('[data-act="gxExOuvrir"]').click(); await sleep(200);
  fill('gx-ex-st', 'Conforme'); p.doc.querySelector('[data-act="gxExSave"]').click(); await sleep(300);
  ok(p.toasts.some(t => /demande une preuve/.test(t)), '« Conforme » refusé sans preuve');
  fill('gx-ex-st', 'Non conforme'); fill('gx-ex-resp', 'Gérant'); p.doc.querySelector('[data-act="gxExSave"]').click(); await sleep(300);
  ok(p.toasts.some(t => /plan d’action et une échéance/.test(t)), '« Non conforme » refusé sans plan d’action ni échéance');
  fill('gx-ex-plan', 'Rédiger le registre'); fill('gx-ex-ech', '2026-12-01'); p.doc.querySelector('[data-act="gxExSave"]').click(); await sleep(900);
  let ex = await one('exig', 'EX-' + n0);
  ok(ex && ex.statut === 'Non conforme' && ex.responsable === 'Gérant' && ex.plan && ex.echeance === '2026-12-01', 'Exigence « Non conforme » enregistrée avec responsable, plan et échéance');
  h = pageHTML(p);
  ok(/en retard/.test(h) && /1 échéance\(s\) dépassée\(s\)/.test(h), 'Échéance dépassée signalée sur la ligne et dans le pilotage');
  p.doc.querySelector(`[data-act="gxExOuvrir"][data-n="${n0}"]`).click(); await sleep(200);
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF registre')], 'Registre signe.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('[data-act="gxExPiece"]').click(); await sleep(1000);
  fill('gx-ex-st', 'Conforme'); p.doc.querySelector('[data-act="gxExSave"]').click(); await sleep(900);
  ex = await one('exig', 'EX-' + n0);
  ok(ex.statut === 'Conforme' && ex.pieces.length === 1, '« Conforme » accepté avec un document joint');

  // système documentaire
  T.go('documents'); await sleep(250); h = pageHTML(p);
  ok(!/class="inp d-st"/.test(h) && /sans approbation enregistrée/.test(h), 'Documents : un statut « Approuvé » sans approbation enregistrée est signalé');
  p.doc.querySelector('[data-act="gxDocOuvrir"][data-code="PR-PLA-RA-01"]').click(); await sleep(200);
  ok(/Soumettre pour approbation/.test(dr()) && !/Approuver cette version/.test(dr()) && p.doc.querySelector('[data-act="gxDocSoumettre"]').disabled, 'Document : un membre ne voit que « Soumettre », bloqué tant qu’aucun fichier n’est déposé');
  fill('gx-doc-red', 'Gérant'); fill('gx-doc-ver', 'Responsable du SGI');
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF procédure')], 'PR-PLA-RA-01 V1-0.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('#gx-s-doc').value = 'document'; p.doc.querySelector('[data-act="gxDocPiece"]').click(); await sleep(1500);
  let doc = await one('docs', 'PR-PLA-RA-01');
  ok(doc && doc.statut === 'En rédaction' && doc.pieces.length === 1 && doc.redacteur === 'Gérant' && doc.historique.some(v => v.evenement === 'Fichier déposé'), 'Fichier déposé : document « En rédaction », rédacteur et historique');
  p.doc.querySelector('[data-act="gxDocSoumettre"]').click(); await sleep(1000);
  doc = await one('docs', 'PR-PLA-RA-01'); const nt = await su(`select titre from gecci_notifications`);
  ok(doc.statut === 'Soumis pour approbation' && nt.some(n => /PR-PLA-RA-01 à approuver/.test(n.titre)), 'Soumis pour approbation, administrateur notifié');
  p.w.close();

  /* ---------- administrateur ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T;
  T.go('documents'); await sleep(250);
  p.doc.querySelector('[data-act="gxDocOuvrir"][data-code="PR-PLA-RA-01"]').click(); await sleep(200);
  p.doc.querySelector('[data-act="gxDocApprouver"]').click(); await sleep(1000);
  doc = await one('docs', 'PR-PLA-RA-01');
  ok(doc.statut === 'Approuvé' && doc.approbation.version === 'V1-0' && doc.revue > '2027-12-01', 'L’administrateur approuve la version V1-0, revue fixée un an plus tard');
  p.doc.querySelector('[data-act="gxDocAppliquer"]').click(); await sleep(1000);
  doc = await one('docs', 'PR-PLA-RA-01');
  ok(doc.statut === 'Appliqué', 'Document marqué « appliqué » après approbation');
  p.doc.getElementById('gx-doc-v').value = 'V1-1'; p.doc.querySelector('[data-act="gxDocSave"]').click(); await sleep(1000);
  doc = await one('docs', 'PR-PLA-RA-01'); T.go('documents'); await sleep(200);
  ok(doc.version === 'V1-1' && doc.statut === 'En rédaction' && doc.approbation.version === 'V1-0' && doc.historique.some(v => v.version === 'V1-1'), 'Nouvelle version V1-1 : repasse « En rédaction », l’approbation de V1-0 ne la couvre pas');

  // concordance
  T.go('concordance'); await sleep(250); h = pageHTML(p);
  const C = p.w.GX.concordance(); const c1 = C.find(x => x.p.id === 'P1'), c2 = C.find(x => x.p.id === 'P2');
  ok(c1.k.ra && c1.k.snt && c1.k.rdue && c1.manques.length === 0, 'Concordance : le membre complet est prêt pour RA, SNT et RDUE');
  ok(!c2.k.snt && !c2.k.rdue && c2.manques.includes('carte SNT active') && c2.manques.includes('polygone (4 ha et plus)') && c2.manques.includes('risque de déforestation non levé'), 'Concordance : manques du membre incomplet (carte, polygone, risque)');
  ok(/Contrôle de concordance membre par membre/.test(h) && /Membres à compléter/.test(h), 'Page concordance : indicateurs et liste des membres à compléter');

  // politiques
  T.go('politiques'); await sleep(250); h = pageHTML(p);
  ok(/Politiques du cacao en Côte d’Ivoire/.test(h) && /Campagne 2026-2027/.test(h) && /RDUE|règlement européen/i.test(h), 'Politiques : contenu du manuel (campagne 2026-2027, règlement européen)');
  p.doc.querySelector('[data-act="gxPolTab"][data-t="veille"]').click(); await sleep(150);
  p.doc.querySelector('[data-act="gxPol"]:not([data-id])').click(); await sleep(200);
  fill('gx-pol-t', 'Communiqué prix bord champ'); fill('gx-pol-o', 'Conseil du Café-Cacao'); fill('gx-pol-d', '2026-09-01');
  p.doc.querySelector('[data-act="gxPolSave"]').click(); await sleep(900);
  let pol = (await su(`select data from ra_docs where group_id=$1 and collection='politiques'`, [g]))[0].data; h = pageHTML(p);
  ok(pol.titre === 'Communiqué prix bord champ' && !pol.validation && /À CONFIRMER/.test(h), 'Texte ajouté à la veille, marqué « À CONFIRMER »');
  p.doc.querySelector(`[data-act="gxPol"][data-id="${pol.id}"]`).click(); await sleep(200);
  ok(p.doc.querySelector('[data-act="gxPolValider"]').disabled, 'Vérification impossible sans le texte officiel joint');
  p.w.GX.choisir = async () => [new p.w.File([Buffer.from('%PDF communique')], 'Communique CCC.pdf', { type: 'application/pdf' })];
  p.doc.querySelector('#gx-s-pol').value = 'officiel'; p.doc.querySelector('[data-act="gxPolPiece"]').click(); await sleep(1200);
  p.doc.querySelector('[data-act="gxPolValider"]').click(); await sleep(1000);
  pol = (await su(`select data from ra_docs where group_id=$1 and collection='politiques'`, [g]))[0].data;
  ok(pol.validation && pol.validation.par === 'admin@test' && pol.pieces.length === 1, 'L’administrateur marque le texte « Vérifié » après dépôt du texte officiel');
  ok(!p.errors || !p.errors.length, 'Aucune erreur JavaScript' + (p.errors && p.errors.length ? ' : ' + p.errors.slice(0, 2).join(' | ') : ''));
  p.w.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} échoués`); await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
