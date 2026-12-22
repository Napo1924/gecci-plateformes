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
  const ids = await seed();

  /* ---------- Rainforest Alliance : compte simple (éditeur) ---------- */
  let p = await open('rainforest-alliance.html', 'editeur@test', 'A');
  let T = p.w.__T, VM = p.w.__VM;
  ok(VM.charge && VM.cat.length === 19, `RA éditeur : catalogue lu (${VM.cat.length} modules verrouillés)`);
  ok(T.S.data.producteurs.length === 1 && T.S.data.primes.length === 0 && T.S.data.cas.length === 0, `RA éditeur : producteurs reçus (${T.S.data.producteurs.length}), primes (${T.S.data.primes.length}) et cas (${T.S.data.cas.length}) non transmis par la base`);
  const navPrime = T.NAV.flatMap(g => g[1]).find(i => i[0] === 'prime');
  ok(navPrime && navPrime[2] === 'lock', 'RA éditeur : cadenas sur « Prime et versements » dans le menu');
  T.go('prime'); await sleep(200);
  ok(/Module réservé/.test(pageHTML(p)), 'RA éditeur : la page Prime affiche « Module réservé »');
  T.go('ssrtecas'); await sleep(200);
  ok(/Module réservé/.test(pageHTML(p)), 'RA éditeur : la page SSRTE suivi des cas est fermée');
  T.go('producteurs'); await sleep(200);
  ok(!/Module réservé/.test(pageHTML(p)) && /Kouassi/.test(pageHTML(p)), 'RA éditeur : la page Membres reste ouverte');
  T.go('acces'); await sleep(300);
  ok(/Vos accès/.test(pageHTML(p)) && !/vm-chk/.test(pageHTML(p)), 'RA éditeur : « Accès aux modules » montre ses accès, sans cases à cocher');
  const d = T.derive(); const kp = d.K.filter(k => k.go === 'prime');
  ok(kp.length && kp.every(k => k.val === '—' && /réservé/.test(k.hint)), 'RA éditeur : indicateurs de prime masqués sur le tableau de bord');
  ok(await T.put('achats', { id: 'A1', producteur: 'P1', kg: 50 }) === true, 'RA éditeur : saisie d’un achat (module libre) acceptée');
  ok(await T.put('primes', { id: 'V9', montant: 1 }) === false, 'RA éditeur : saisie d’une prime refusée');
  const dbPrime = await su(`select count(*)::int n from ra_docs where collection='primes'`); ok(dbPrime[0].n === 1, 'RA éditeur : aucune prime écrite en base');
  await T.saveCfg({ comptages: { '2026-12': 12 } }); await sleep(200);
  let cfg = (await su(`select data from ra_docs where collection='config'`))[0].data;
  ok(cfg.comptages && cfg.comptages['2026-12'] === 12 && cfg.prixOfficiel === 1200, 'RA éditeur : comptage de stock enregistré (clé libre), prix inchangé');
  await T.saveCfg({ prixOfficiel: 1 }); await sleep(300);
  cfg = (await su(`select data from ra_docs where collection='config'`))[0].data;
  ok(cfg.prixOfficiel === 1200, 'RA éditeur : changement du prix officiel (Paramètres) refusé par la base');
  ok(!T.S.readonly, 'RA éditeur : l’application ne passe pas en lecture seule après un refus');
  ok(p.toasts.some(t => /réservé/.test(t)), 'RA éditeur : message « réservé » affiché');
  ok(p.errors.length === 0, 'RA éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- Rainforest Alliance : administrateur ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T; VM = p.w.__VM;
  ok(T.S.data.primes.length === 1 && T.S.data.cas.length === 1, 'RA admin : primes et cas reçus');
  T.go('prime'); await sleep(200); ok(!/Module réservé/.test(pageHTML(p)), 'RA admin : page Prime ouverte');
  T.go('acces'); await sleep(900);
  let h = pageHTML(p);
  ok(/editeur@test/.test(h) && (h.match(/vm-chk/g) || []).length >= 15, 'RA admin : liste des membres et cases des modules affichées');
  const chk = p.doc.querySelector('.vm-chk[data-m="prime"]');
  chk.checked = true; chk.dispatchEvent(new p.w.Event('change')); await sleep(900);
  let acc = await su(`select module from ra_module_access where group_id=$1`, [ids.g]);
  ok(acc.length === 1 && acc[0].module === 'prime', 'RA admin : accès « Prime » donné à l’éditeur (enregistré en base)');
  const jr = await su(`select action from ra_journal where collection='_acces'`); ok(jr.length === 1 && jr[0].action === 'accès accordé', 'RA admin : changement inscrit au journal');
  ok(/administrateur seulement/.test(pageHTML(p)) && /editeur@test/.test(pageHTML(p)), 'RA admin : tableau « Qui a accès à quoi » à jour');
  ok(p.errors.length === 0, 'RA admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- Diagnostic et audit blanc : l'administrateur note, le rapport est publié ---------- */
  p = await open('rainforest-alliance.html', 'admin@test', 'A'); T = p.w.__T;
  { const f = T.REF.diag[0]; const sid = (x) => String(x).replace(/[^A-Za-z0-9_\-.~:@+]/g, '_');
    for (const it of f.items.slice(0, 2)) await T.put('diag', { id: sid(f.code + '-' + it.k), form: f.code, k: it.k, note: '2' });
    T.go('diagnostic'); await sleep(1200); }
  let rap = await su(`select data from ra_docs where collection='rapport_diag' and group_id=$1`, [ids.g]);
  ok(rap.length === 1 && rap[0].data.formulaires && rap[0].data.formulaires[0].n === 2, 'RA admin : rapport de diagnostic publié après la notation');
  const nbPub = (await su(`select count(*)::int n from ra_journal where collection='rapport_diag'`))[0].n;
  T.go('tableau'); await sleep(300); T.go('diagnostic'); await sleep(800);
  ok((await su(`select count(*)::int n from ra_journal where collection='rapport_diag'`))[0].n === nbPub, 'RA admin : pas de nouvelle publication quand rien ne change');
  ok(p.errors.length === 0, 'RA admin diagnostic : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();
  p = await open('rainforest-alliance.html', 'editeur@test', 'A'); T = p.w.__T;
  ok(T.S.data.diag.length === 0 && T.S.data.rapport_diag.length === 1, 'RA éditeur : notes du diagnostic non transmises, rapport reçu');
  T.go('diagnostic'); await sleep(300); h = pageHTML(p);
  ok(/Rapport en lecture seule/.test(h) && /Indice de maturité/.test(h) && !/dg-note/.test(h), 'RA éditeur : Diagnostic affiche le rapport, sans les cases de notation');
  ok(T.NAV.flatMap(g => g[1]).find(i => i[0] === 'diagnostic')[2] !== 'lock', 'RA éditeur : pas de cadenas sur Diagnostic (rapport consultable)');
  T.go('audits'); await sleep(300); h = pageHTML(p);
  ok(T.S.data.audits.length === 1 && /Rapport en lecture seule/.test(h) && /Prêt sous conditions/.test(h) && !/data-act="newAud"/.test(h) && !/data-act="editAud"/.test(h), 'RA éditeur : Audit blanc visible en lecture seule, sans saisie');
  ok(await T.put('audits', { id: 'AU2', type: 'Audit blanc' }) === false, 'RA éditeur : saisie d’un audit refusée');
  ok(await T.put('diag', { id: 'X', note: '0' }) === false, 'RA éditeur : saisie du diagnostic refusée');
  { const r = await runAs(U['editeur@test'], `insert into ra_docs(group_id,collection,id,data) values ($1,'rapport_diag','main','{}') on conflict (group_id,collection,id) do update set data = excluded.data`, [ids.g]);
    ok(!!r.error, 'RA éditeur : modification du rapport refusée par la base'); }
  { const r = await runAs(U['editeur@test'], `insert into ra_docs(group_id,collection,id,data) values ($1,'audits','AU9','{}')`, [ids.g]);
    ok(!!r.error, 'RA éditeur : écriture directe d’un audit refusée par la base'); }
  ok(p.errors.length === 0, 'RA éditeur diagnostic : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- l'éditeur recharge : Prime ouverte, Cas toujours fermé ---------- */
  p = await open('rainforest-alliance.html', 'editeur@test', 'A'); T = p.w.__T;
  ok(T.S.data.primes.length === 1 && T.S.data.cas.length === 0, 'RA éditeur après accès : primes reçues, cas toujours non transmis');
  T.go('prime'); await sleep(200); ok(!/Module réservé/.test(pageHTML(p)), 'RA éditeur après accès : page Prime ouverte');
  T.go('cas'); await sleep(200); ok(/Module réservé/.test(pageHTML(p)), 'RA éditeur après accès : page Évaluer et traiter toujours fermée');
  ok(await T.put('primes', { id: 'V2', montant: 5 }) === true, 'RA éditeur après accès : saisie d’une prime acceptée');
  p.close();

  /* ---------- Fairtrade (même base) ---------- */
  p = await open('fairtrade.html', 'editeur@test', 'A'); T = p.w.__T;
  T.go('ftargent'); await sleep(200); ok(/Module réservé/.test(pageHTML(p)), 'Fairtrade éditeur : Prime et différentiel fermé');
  T.go('prime'); await sleep(200); ok(!/Module réservé/.test(pageHTML(p)), 'Fairtrade éditeur : Prime ouverte (accès donné sur le groupe)');
  ok(p.errors.length === 0, 'Fairtrade : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- RSPO ---------- */
  p = await open('rspo.html', 'editeur@test', 'A'); T = p.w.__T; VM = p.w.__VM;
  ok(VM.charge && T.S.data.plaintes.length === 0 && T.S.data.producteurs.length === 1, 'RSPO éditeur : plaintes non transmises, producteurs reçus');
  T.go('plaintes'); await sleep(200); ok(/Module réservé/.test(pageHTML(p)), 'RSPO éditeur : page Plaintes fermée');
  T.go('equipe'); await sleep(200); ok(/Module réservé/.test(pageHTML(p)), 'RSPO éditeur : Équipe et journal fermé');
  ok(await T.put('plaintes', { id: 'PL2' }) === false, 'RSPO éditeur : saisie d’une plainte refusée');
  ok(p.errors.length === 0, 'RSPO éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();
  p = await open('rspo.html', 'admin@test', 'A'); T = p.w.__T;
  ok(T.S.data.plaintes.length === 1, 'RSPO admin : plaintes reçues');
  T.go('acces'); await sleep(900); ok(/editeur@test/.test(pageHTML(p)) && !/Audits interne/.test(pageHTML(p)), 'RSPO admin : page des accès (sans le module Audits propre à l’hévéa)');
  ok(p.errors.length === 0, 'RSPO admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- Hévéa ---------- */
  p = await open('hevea.html', 'admin@test', 'A');
  ok(p.w.__VM.charge && p.w.__VM.cat.length === 8, 'Hévéa admin : verrou chargé (8 modules au catalogue)');
  p.w.__T.go('acces'); await sleep(900); ok(/Audits interne/.test(pageHTML(p)), 'Hévéa admin : le module Audits figure dans la page des accès');
  ok(p.errors.length === 0, 'Hévéa : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();

  /* ---------- ISO 9001 ---------- */
  p = await open('iso9001.html', 'editeur@test', 'B'); T = p.w.__T; VM = p.w.__VM;
  ok(VM.charge && !Object.keys(T.S.store['reg_RAP-Q-01'] || {}).length && Object.keys(T.S.store['reg_REG-Q-09'] || {}).length === 1, 'ISO éditeur : rapport d’audit interne non transmis, registre des NC reçu');
  T.go('doc', 'RAP-Q-01'); await sleep(200); ok(/Module réservé/.test(pageHTML(p)), 'ISO éditeur : le rapport d’audit interne est fermé');
  T.go('doc', 'REG-Q-09'); await sleep(200); ok(!/Module réservé/.test(pageHTML(p)), 'ISO éditeur : le registre des non-conformités reste ouvert');
  T.go('registres'); await sleep(200); ok(/réservé à l’administrateur/.test(pageHTML(p)), 'ISO éditeur : les registres réservés sont signalés dans la liste');
  T.go('parametres'); await sleep(200); ok(/Module réservé/.test(pageHTML(p)), 'ISO éditeur : Paramètres fermé');
  T.go('diag'); await sleep(200); ok(/Rapport en lecture seule/.test(pageHTML(p)) && /Maturité/.test(pageHTML(p)) && !/data-diag=/.test(pageHTML(p)), 'ISO éditeur : Diagnostic initial affiché en rapport, sans notation');
  { let refus = false; try { await T.merge('matrice', '4.1', { diag: '2' }); } catch (e) { refus = true; } ok(refus, 'ISO éditeur : note de diagnostic refusée par la base');
    let okStatut = true; try { await T.merge('matrice', '4.1', { statut: 'Partiel' }); } catch (e) { okStatut = false; } ok(okStatut, 'ISO éditeur : la matrice de conformité reste modifiable'); }
  ok(/Accès aux modules/.test(p.doc.querySelector('#nav').innerHTML), 'ISO éditeur : entrée « Accès aux modules » dans le menu');
  let thrown = false; try { await T.put('reg_RAP-Q-01', 'R2', {}); } catch (e) { thrown = true; } ok(thrown, 'ISO éditeur : saisie dans un registre réservé refusée');
  ok(p.errors.length === 0, 'ISO éditeur : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();
  p = await open('iso9001.html', 'admin@test', 'B'); T = p.w.__T;
  T.go('acces'); await sleep(900); h = pageHTML(p);
  ok(/editeur@test/.test(h) && /Audits internes/.test(h) && /Signalements éthiques/.test(h), 'ISO 9001 admin : page des accès avec les registres sensibles');
  const c2 = p.doc.querySelector('.vm-chk[data-m="reg_audit"]'); c2.checked = true; c2.dispatchEvent(new p.w.Event('change')); await sleep(900);
  acc = await su(`select module from iso_module_access where group_id=$1`, [ids.ig]); ok(acc.length === 1, 'ISO admin : accès aux audits internes donné');
  ok(p.errors.length === 0, 'ISO admin : aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 3).join(' | ') : ''));
  p.close();
  p = await open('iso9001.html', 'editeur@test', 'B'); T = p.w.__T;
  ok(Object.keys(p.w.__T.S.store['reg_RAP-Q-01'] || {}).length === 1, 'ISO éditeur après accès : rapport d’audit interne reçu');
  p.close();
  for (const f of ['iso14001.html', 'iso45001.html', 'iso22000.html']) {
    p = await open(f, 'admin@test', 'B'); ok(p.w.__VM.charge && p.errors.length === 0, f + ' : verrou chargé, aucune erreur JavaScript' + (p.errors.length ? ' — ' + p.errors.slice(0, 2).join(' | ') : '')); p.close();
  }

  console.log(res.join('\n')); console.log(`\n${pass} réussis, ${fail} en échec`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error(e); console.log(res.join('\n')); await pool.end(); process.exit(2); });
