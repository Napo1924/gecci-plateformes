// Lot 0 (Cabinet GEC-CI ouvert, IA GECI réservé, Fairtrade retiré de RA) : même banc d'essai que test_ui.js.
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
      w.supabase = { createClient: () => makeClient(U, () => email) };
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

(async () => {
  await seed();
  const txt = (p) => p.doc.body.textContent;
  const navKeys = (T) => T.NAV.flatMap(g => g[1].map(i => i[0]));

  /* ---------- Rainforest Alliance, compte simple ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A'); let T = p.w.__T;
  ok(T.S.page === 'gecci', `RA éditeur : première page de la session = Cabinet GEC-CI (page ${T.S.page})`);
  let h = pageHTML(p);
  ok(/Catalogue et tarifs/.test(h) && /480 000 FCFA/.test(h) && /Gratuit/.test(h) && /Sur devis/.test(h), 'RA éditeur : Cabinet avec prestations, tarifs validés et « sur devis »');
  ok(p.doc.querySelectorAll('#page video').length === 26 && p.doc.querySelector('#page video').getAttribute('poster').includes('gecci-promo-poster'), `RA éditeur : ${p.doc.querySelectorAll('#page video').length} vidéos, celles du cacao RA en tête`);
  ok(/L’accompagnement GEC-CI en \d+ lots/.test(h), 'RA éditeur : les lots de l’offre sont présentés, sans prix');
  ok(!/Tarif journalier/i.test(h), 'RA éditeur : aucun tarif journalier publié');
  ok(/Identité, logos et équipe GEC-CI/.test(h), 'RA éditeur : l’ancienne fiche d’identité reste sous le Cabinet');
  ok(T.NAV[0][0] === 'Découvrir GEC-CI' && T.NAV[0][1][0][0] === 'gecci', 'RA éditeur : Cabinet en tête du menu');
  ok(navKeys(T).filter(k => k === 'gecci').length === 1, 'RA éditeur : une seule entrée Cabinet dans le menu');
  ok(!T.NAV.some(g => g[0] === 'Fairtrade cacao') && !['ftpreuves', 'ftargent', 'ftpdf', 'ftgouv', 'manuelft'].some(k => navKeys(T).includes(k)), 'RA éditeur : modules Fairtrade retirés du menu');
  ok(!('ftpreuves' in T.PAGES), 'RA éditeur : page Preuves Fairtrade absente');
  const navGeci = T.NAV.flatMap(g => g[1]).find(i => i[0] === 'geci');
  ok(navGeci && navGeci[2] === 'lock', 'RA éditeur : cadenas sur IA GECI — Enterprise OS');
  T.go('geci'); await sleep(200);
  ok(/Module réservé/.test(pageHTML(p)) && /IA GECI/.test(pageHTML(p)), 'RA éditeur : IA GECI affiche « Module réservé »');
  ok(p.doc.querySelector('.rail .cg-rail') && !p.doc.querySelector('.rail .foot a[href="console.html"]'), 'RA éditeur : rappel du Cabinet dans le menu, lien console IA GECI masqué');
  T.go('tableau'); await sleep(200);
  ok(p.doc.querySelector('#page .cg-band'), 'RA éditeur : bandeau Cabinet sur le tableau de bord');
  p.doc.querySelector('#page .cg-band button').click(); await sleep(200);
  ok(T.S.page === 'gecci', 'RA éditeur : le bandeau ouvre le Cabinet');
  T.go('acces'); await sleep(200);
  ok(/IA GECI — Enterprise OS/.test(pageHTML(p)) && !/Cabinet GEC-CI/.test(pageHTML(p).replace(/<button[^>]*cg-rail[\s\S]*?<\/button>/, '')), 'RA éditeur : « Vos accès » liste IA GECI et plus le Cabinet');
  ok(p.w.sessionStorage.getItem('gecci-cabinet-vu') === '1', 'RA éditeur : Cabinet marqué comme vu pour la session');
  ok(p.errors.length === 0, 'RA éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- Rainforest Alliance, administrateur ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T;
  T.go('geci'); await sleep(300);
  ok(!/Module réservé/.test(pageHTML(p)) && /IA GECI/.test(pageHTML(p)), 'RA admin : IA GECI ouvert');
  ok(p.doc.querySelector('.rail .foot a[href="console.html"]'), 'RA admin : lien console IA GECI visible');
  T.go('acces'); await sleep(400);
  ok(/IA GECI — Enterprise OS/.test(pageHTML(p)), 'RA admin : IA GECI peut être ouvert à une personne');
  ok(p.errors.length === 0, 'RA admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- Fairtrade ---------- */
  p = await open('fairtrade.html', 'editeur@test', 'A'); T = p.w.__T;
  ok(T.S.page === 'gecci' && /Fairtrade cacao · Promotion/.test(pageHTML(p).slice(0, 60000)), 'Fairtrade éditeur : Cabinet en première page, vidéos Fairtrade en tête');
  ok(T.NAV.some(g => g[0] === 'Fairtrade cacao') && navKeys(T).includes('ftpreuves') && navKeys(T).includes('manuelft'), 'Fairtrade : les modules Fairtrade restent sur cette plateforme');
  T.go('ftpreuves'); await sleep(200); ok(/279/.test(pageHTML(p)), 'Fairtrade : page Preuves Fairtrade affichée');
  T.go('geci'); await sleep(200); ok(/Module réservé/.test(pageHTML(p)), 'Fairtrade éditeur : IA GECI réservé');
  ok(p.errors.length === 0, 'Fairtrade : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- RSPO et Hévéa ---------- */
  for (const f of ['rspo.html', 'hevea.html']) {
    p = await open(f, 'editeur@test', 'A'); T = p.w.__T;
    ok(T.S.page === 'gecci' && /Catalogue et tarifs/.test(pageHTML(p)), f + ' éditeur : Cabinet ouvert en première page');
    ok(navKeys(T).filter(k => k === 'gecci').length === 1 && T.NAV[0][0] === 'Découvrir GEC-CI', f + ' : Cabinet en tête du menu, une seule fois');
    T.go('geci'); await sleep(200);
    const fermee = /Module réservé/.test(pageHTML(p));
    ok(f === 'hevea.html' ? true : fermee, f + ' éditeur : IA GECI réservé' + (f === 'hevea.html' ? ' (pas de groupe hévéa pour ce compte)' : ''));
    ok(p.errors.length === 0, f + ' : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
    p.close();
  }

  /* ---------- ISO 9001 ---------- */
  p = await open('iso9001.html', 'editeur@test', 'B'); T = p.w.__T;
  await sleep(300);
  ok(T.S.page === 'gecci' && /Catalogue et tarifs/.test(pageHTML(p)) && /ISO 9001 · Promotion/.test(pageHTML(p)), `ISO éditeur : Cabinet en première page, vidéos ISO 9001 en tête (page ${T.S.page})`);
  const nav = p.doc.querySelector('#nav').innerHTML;
  ok(/Découvrir GEC-CI/.test(nav) && /Cabinet GEC-CI/.test(nav), 'ISO éditeur : Cabinet en tête du menu');
  T.go('geci'); await sleep(200); ok(/Module réservé/.test(pageHTML(p)), 'ISO éditeur : IA GECI réservé');
  T.go('dash'); await sleep(200); ok(p.doc.querySelector('#main .cg-band'), 'ISO éditeur : bandeau Cabinet sur le tableau de bord');
  ok(p.errors.length === 0, 'ISO éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();
  p = await open('iso9001.html', 'admin@test', 'B'); T = p.w.__T;
  T.go('geci'); await sleep(300); ok(!/Module réservé/.test(pageHTML(p)), 'ISO admin : IA GECI ouvert');
  ok(p.errors.length === 0, 'ISO admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} en échec`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error(e); console.log(res.join('\n')); process.exit(2); });
