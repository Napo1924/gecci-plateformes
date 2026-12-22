// La page reste utilisable si la base n'a pas encore la migration (aucun verrou affiché).
process.env.PGDB = 't2';
const { runAs, pool } = require('./fakesupa');
const fs = require('fs'); const { JSDOM, VirtualConsole } = require('jsdom'); const { makeClient } = require('./fakesupa');
(async () => {
  const A = '00000000-0000-0000-0000-00000000000a', E = '00000000-0000-0000-0000-00000000000e';
  const c = await pool.connect(); await c.query(`insert into auth.users(id,email) values ($1,'admin@test'),($2,'editeur@test') on conflict do nothing`, [A, E]); c.release();
  const g = (await runAs(A, `select public.ra_create_group('Coop') g`)).data[0].g; await runAs(A, `select public.ra_add_member($1,'editeur@test','editeur')`, [g]);
  await runAs(A, `insert into ra_docs(group_id,collection,id,data) values ($1,'primes','V1','{"id":"V1"}'),($1,'config','main','{"structure":"Coop"}')`, [g]);
  let html = fs.readFileSync(require('path').resolve(__dirname, '../../rainforest-alliance.html'), 'utf8').replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase[^"]*"><\/script>/, '');
  html = html.replace('/* >>> MODULE VERROU', 'window.__T = { get S() { return S; }, go: (p) => go(p) };\n/* >>> MODULE VERROU');
  const errs = []; const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(e.message));
  const dom = new JSDOM(html, { url: 'https://x.onrender.com/rainforest-alliance.html', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.supabase = { createClient: () => makeClient({ 'admin@test': A, 'editeur@test': E }, () => 'editeur@test') }; w.scrollTo = () => { }; w.HTMLCanvasElement.prototype.getContext = () => null; } });
  const w = dom.window; for (let i = 0; i < 60 && !(w.__VM && w.__VM.charge); i++) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 600)); w.__T.go('prime'); await new Promise(r => setTimeout(r, 200));
  const okk = w.__VM.charge && w.__VM.cat.length === 0 && w.__T.S.data.primes.length === 1 && !/Module réservé/.test(w.document.querySelector('#page').innerHTML) && errs.length === 0;
  console.log(JSON.stringify({mode: w.__T.S.mode, primes: w.__T.S.data.primes.length, locked: /Module réservé/.test(w.document.querySelector('#page').innerHTML)})); console.log(okk ? 'OK   sans migration : aucune page fermée, primes visibles comme aujourd’hui, aucune erreur' : 'ÉCHEC sans migration ' + JSON.stringify({ cat: w.__VM.cat.length, errs }));
  w.close(); await pool.end(); process.exit(okk ? 0 : 1);
})();
