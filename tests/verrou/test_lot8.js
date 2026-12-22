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
  await su(`delete from ra_docs where group_id=$1 and collection='audits'`, [g]);
  for (let i = 3; i <= 10; i++) await su(`insert into ra_docs(group_id,collection,id,data) values ($1,'producteurs',$2,$3)`, [g, 'P' + i, JSON.stringify({ id: 'P' + i, nom: 'Nom' + i, prenoms: 'X', statut: 'Actif', village: i % 2 ? 'Doké' : 'Gnamien' })]);
  const parc = [['PA3', 'P3', { risque: 'Élevé', zoneProtegee: true }], ['PA4', 'P4', { risque: 'Élevé' }], ['PA5', 'P5', { risque: 'À vérifier' }]];
  for (const [id, p, x] of parc) await su(`insert into ra_docs(group_id,collection,id,data) values ($1,'parcelles',$2,$3)`, [g, id, JSON.stringify({ id, producteur: p, surface: 2, statut: x.zoneProtegee ? 'Exclue' : 'Active', ...x })]);
  const dos = async () => (await su(`select id, data from ra_docs where group_id=$1 and collection='audit_dossier'`, [g])).map(r => r.data)[0];

  /* ---------- base ---------- */
  const ins = (uid, col, id) => runAs(uid, `insert into ra_docs(group_id,collection,id,data) values ($1,$2,$3,'{}') on conflict (group_id,collection,id) do update set data = excluded.data`, [g, col, id]);
  ok(!!(await ins(E, 'audit_dossier', 'X')).error && !!(await ins(E, 'auditeurs', 'X')).error, 'Base : sans accès au module « Audits », l’éditeur ne peut écrire ni dossier ni auditeur');
  await runAs(A, `insert into ra_docs(group_id,collection,id,data) values ($1,'audit_dossier','SECRET','{"entretiens":[{"resume":"confidentiel"}]}')`, [g]);
  ok(!(await runAs(E, `select 1 from ra_docs where group_id=$1 and collection='audit_dossier'`, [g])).data.length, 'Base : les entretiens d’un dossier ne sont pas lisibles sans accès au module');
  await su(`delete from ra_docs where group_id=$1 and collection='audit_dossier'`, [g]);
  await runAs(A, `select public.ra_acces_donner($1,$2,'audits',true)`, [g, E]);

  /* ---------- éditeur ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A'); let T = p.w.__T; const GX = p.w.GX;
  ok(GX.audTailleEchantillon(2) === 2 && GX.audTailleEchantillon(5) === 3 && GX.audTailleEchantillon(10) === 4 && GX.audTailleEchantillon(100) === 10, 'Taille de l’échantillon : racine carrée arrondie au-dessus, 3 au moins (2 → 2, 5 → 3, 10 → 4, 100 → 10)');
  ok(GX.audEntretiensMin(30).total === 9 && GX.audEntretiensMin(30).individuels === 6 && GX.audEntretiensMin(4).total === 'tous', 'Entretiens minimum selon le tableau AR9 (30 travailleurs → 9 dont 6 individuels)');
  T.go('audits'); await sleep(300);
  let dr = () => p.doc.querySelector('.drawer') ? p.doc.querySelector('.drawer').innerHTML : '';
  const fill = (id, v) => { p.doc.getElementById(id).value = v; };
  ok(/Dossiers d’audit interne et blanc/.test(pageHTML(p)) && /Auditeurs et engagements/.test(pageHTML(p)), 'Page : dossiers d’audit et registre des auditeurs');
  p.doc.querySelector('[data-act="gxAuditeur"]:not([data-id])').click(); await sleep(200);
  fill('gx-ad-nom', 'Bamba Issa'); fill('gx-ad-org', 'GEC-CI'); p.doc.querySelector('[data-act="gxAuditeurSave"]').click(); await sleep(800);
  ok(/Engagements à signer ou à renouveler/.test(pageHTML(p)), 'Auditeur sans engagements signés : signalé');
  p.doc.querySelector('[data-act="newAud"]').click(); await sleep(200); fill('u-type', 'Audit interne'); fill('u-aud', 'Bamba Issa'); fill('u-date', '2026-12-28');
  p.doc.querySelector('[data-act="saveAud"]').click(); await sleep(900);
  const aud = (await su(`select data from ra_docs where group_id=$1 and collection='audits'`, [g]))[0].data;
  p.doc.querySelector(`[data-act="gxAudOuvrir"][data-id="${aud.id}"]`).click(); await sleep(300);
  let h = pageHTML(p);
  ok(new RegExp('Audit interne ' + aud.id).test(h) && (h.match(/data-act="gxAudTab"/g) || []).length === 8, 'Dossier d’audit : 8 onglets (plan, échantillon, contrôle, entretiens, constats, documents, piste, rapport)');
  p.doc.querySelectorAll('.gx-au-ch').forEach(c => { c.checked = ['1', '5'].includes(c.value); });
  p.doc.querySelector('.gx-au-eq').checked = true; p.doc.getElementById('gx-au-indep').checked = true; fill('gx-au-ph-ouverture', '2026-12-28');
  p.doc.querySelector('[data-act="gxAudPlanSave"]').click(); await sleep(900);
  let d = await dos();
  ok(d && d.perimetre.join() === '1,5' && d.equipe.length === 1 && d.phases.ouverture === '2026-12-28' && d.trace.length === 1, 'Plan enregistré : périmètre, équipe, phases et première ligne de la piste d’audit');
  p.doc.querySelector('[data-act="gxAudTab"][data-t="echantillon"]').click(); await sleep(150);
  p.doc.querySelector('[data-act="gxAudEchantillon"]').click(); await sleep(900);
  d = await dos(); const ech = d.echantillon;
  ok(ech.length === 4 && ech.some(x => x.id === 'P3' && /aire protégée/.test(x.motif)) && ech.some(x => /Risque moyen/.test(x.motif)) && new Set(ech.map(x => x.village)).size === 2, 'Échantillon : 4 sur 10, aire protégée et risque moyen inclus, les deux villages représentés');
  ok(/jour\(s\) de terrain/.test(pageHTML(p)), 'Échantillon : jours de terrain calculés (6 exploitations par auditeur et par jour)');
  p.doc.querySelector('[data-act="gxAudTab"][data-t="controle"]').click(); await sleep(200);
  h = pageHTML(p); const nItems = (h.match(/id="gx-au-c-/g) || []).length;
  ok(nItems > 40 && /Guide/.test(h) && /Preuve plateforme/.test(h), `Liste de contrôle : ${nItems} exigences des chapitres 1 et 5, avec guide et preuve de la plateforme`);
  fill('gx-au-c-1_5_1', 'NC'); fill('gx-au-n-1_5_1', 'Boîte à plaintes jamais ouverte');
  p.doc.querySelector('[data-act="gxAudControleSave"]').click(); await sleep(900);
  d = await dos();
  ok(d.controle['1.5.1'].st === 'NC' && d.constats.length === 1 && d.constats[0].exigence === '1.5.1', 'Une exigence NC crée un constat à classer');
  p.doc.querySelector('[data-act="gxAudTab"][data-t="entretiens"]').click(); await sleep(150);
  fill('gx-au-trav', '30'); fill('gx-au-e-nb', '2'); fill('gx-au-e-res', 'Ne connaît pas la boîte à plaintes');
  p.doc.querySelector('[data-act="gxAudEntretien"]').click(); await sleep(400);
  ok(p.toasts.some(t => /une seule personne/.test(t)), 'Entretien individuel à 2 personnes refusé');
  fill('gx-au-e-nb', '1'); fill('gx-au-e-cat', 'Productrice'); fill('gx-au-e-exi', '1.5.1');
  p.doc.querySelector('[data-act="gxAudEntretien"]').click(); await sleep(900);
  d = await dos(); h = pageHTML(p);
  ok(d.entretiens.length === 1 && d.travailleurs === 30 && /Minimum : 9 personnes, dont 6 en entretien individuel/.test(h), 'Entretien enregistré, minimum du tableau AR9 affiché');
  p.doc.querySelector('[data-act="gxAudTab"][data-t="constats"]').click(); await sleep(150);
  fill('gx-au-k-t0', 'NC majeure'); p.doc.querySelector('[data-act="gxAudCreerNC"][data-i="0"]').click(); await sleep(1000);
  d = await dos(); const nc = (await su(`select data from ra_docs where group_id=$1 and collection='nc'`, [g])).map(r => r.data).find(n => n.audit === aud.id);
  ok(nc && nc.source === 'Audit interne' && nc.gravite === 'Majeure' && d.constats[0].nc === nc.id && d.constats[0].type === 'NC majeure', 'Constat classé « NC majeure » : NC créée et liée à l’audit');
  p.doc.querySelector('[data-act="gxAudTab"][data-t="documents"]').click(); await sleep(150);
  p.doc.getElementById('gx-s-aud').value = 'photo'; p.w.GX.choisir = async () => [new p.w.File([Buffer.from('jpeg')], 'boite-plaintes.jpg', { type: 'image/jpeg' })];
  p.doc.querySelector('[data-act="gxAudPiece"]').click(); await sleep(1000);
  d = await dos();
  ok(d.pieces && d.pieces[0].sorte === 'photo', 'Document : photo déposée dans le dossier');
  p.doc.querySelector('[data-act="gxAudTab"][data-t="piste"]').click(); await sleep(150);
  ok(d.trace.length >= 6 && /NC NC-\d{4}-\d{4} créée/.test(pageHTML(p)) && /editeur@test/.test(pageHTML(p)), `Piste d’audit : ${d.trace.length} actions horodatées avec leur auteur`);
  p.doc.querySelector('[data-act="gxAudTab"][data-t="rapport"]').click(); await sleep(150); h = pageHTML(p);
  ok(/Clôture impossible : .*engagements des auditeurs.*exigence\(s\) non vérifiée\(s\).*visite\(s\) à faire.*réunion de clôture/.test(h) && p.doc.querySelector('[data-act="gxAudCloturer"]').disabled, 'Clôture bloquée : engagements, exigences, visites et réunion de clôture manquants');
  ok(/Rapport d’audit interne/.test(h) && /Résultats par chapitre/.test(h) && /Boîte à plaintes jamais ouverte/.test(h), 'Rapport : résultats par chapitre et constats');
  // tout compléter
  const audr = (await su(`select data from ra_docs where group_id=$1 and collection='auditeurs'`, [g]))[0].data;
  await su(`update ra_docs set data = data || '{"confidentialiteLe":"2026-12-01","impartialiteLe":"2026-12-01","conflitsLe":"2026-12-01"}' where group_id=$1 and collection='auditeurs'`, [g]);
  const d2 = await dos(); const C = { ...d2.controle }; const htmlRa = fs.readFileSync(REPO + 'rainforest-alliance.html', 'utf8'); const ra14 = JSON.parse(htmlRa.match(/<script type="application\/json" id="ra14">([\s\S]*?)<\/script>/)[1]);
  for (const k of ra14.items.filter(i => ['1', '5'].includes(i.num[0])).map(i => i.num)) if (!C[k] || C[k].st === 'Non vérifié') C[k] = { st: 'C' };
  const E2 = d2.echantillon.map(x => ({ ...x, visiteLe: '2026-12-29', resultat: 'Conforme' }));
  await su(`update ra_docs set data = $2 where group_id=$1 and collection='audit_dossier'`, [g, JSON.stringify({ ...d2, controle: C, echantillon: E2, phases: { ...d2.phases, cloture: '2026-12-30' } })]);
  p.close(); p = await open('rainforest-alliance.html', 'editeur@test', 'A'); T = p.w.__T;
  T.go('audits'); await sleep(200); p.doc.querySelector(`[data-act="gxAudOuvrir"][data-id="${aud.id}"]`).click(); await sleep(200);
  p.doc.querySelector('[data-act="gxAudTab"][data-t="rapport"]').click(); await sleep(150);
  ok(/Prêt à clôturer/.test(pageHTML(p)), 'Tout complété : prêt à clôturer');
  p.doc.getElementById('gx-au-conc').value = 'Système fonctionnel, une NC majeure sur le mécanisme de réclamation.';
  p.doc.querySelector('[data-act="gxAudCloturer"]').click(); await sleep(1200);
  d = await dos(); const aud2 = (await su(`select data from ra_docs where group_id=$1 and collection='audits'`, [g]))[0].data;
  ok(d.cloture && aud2.nbNCmaj === 1 && aud2.nbNCmin === 0 && /Bamba Issa/.test(aud2.auditeur) && /une NC majeure/.test(aud2.conclusion), 'Clôture : résumé de l’audit mis à jour (NC, auditeur, conclusion)');
  const nt = await su(`select titre, page, ref from gecci_notifications`);
  ok(nt.some(n => n.ref === aud.id && /clôturé/.test(n.titre)), 'L’administrateur est prévenu de la clôture');
  ok(p.errors.length === 0, 'Éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- administrateur ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T; await sleep(800); T.go('tableau'); await sleep(200);
  p.doc.querySelector('.gx-bell').click(); await sleep(100); p.doc.querySelector('[data-gx-n]').click(); await sleep(700);
  ok(T.S.page === 'audits' && new RegExp('Audit interne ' + aud.id).test(pageHTML(p)), 'Admin : la notification ouvre le dossier d’audit');
  ok(p.errors.length === 0, 'Admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} en échec`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error(e); console.log(res.join('\n')); process.exit(2); });
