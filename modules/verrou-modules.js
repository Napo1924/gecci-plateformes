/* =====================================================================
   Verrou des modules sensibles (GEC-CI Pro, décembre 2026)
   Les modules listés dans la table <famille>_modules de la base sont réservés
   à l'administrateur du groupe. Lui seul donne ou retire l'accès à une
   personne, depuis la page « Accès aux modules ». Le vrai contrôle est fait
   par la base (règles RLS) : cet écran ne fait qu'afficher ce que la base
   autorise, et explique pourquoi un module est fermé.
   Famille de tables : __VM_FAMILLE__ · type d'application : __VM_TYPE__
   ===================================================================== */
(function () {
  const F = '__VM_FAMILLE__';
  const TYPE = '__VM_TYPE__'; // 'A' : RA, Fairtrade, RSPO, Hévéa ; 'B' : ISO
  const VM = { charge: false, role: null, group: null, client: null, cat: [], ok: new Set(), cols: {}, liste: null, sel: null };
  window.__VM = VM;
  const e_ = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const msg = (t, bad) => { try { toast(t, bad); } catch (x) { console.log(t); } };

  /* ---------- styles propres au module ---------- */
  const st = document.createElement('style');
  st.textContent = `.vm-lock{max-width:760px;margin:24px auto;border:1px solid var(--line,#d7dde6);border-top:4px solid #C9A227;border-radius:12px;padding:22px 24px;background:var(--surface,#fff)}
.vm-lock h1{font-size:20px;margin:6px 0 8px}.vm-lock p{margin:6px 0;line-height:1.55}.vm-eyebrow{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#9a7b12;font-weight:600}
.vm-wrap{display:grid;gap:14px}.vm-card{border:1px solid var(--line,#d7dde6);border-radius:12px;padding:16px 18px;background:var(--surface,#fff)}
.vm-card h2{font-size:16px;margin:0 0 6px}.vm-muted{color:var(--muted,#5b6b7f);font-size:13px}
.vm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:6px 14px;margin-top:10px}
.vm-grid label{display:flex;gap:8px;align-items:flex-start;font-size:13.5px;line-height:1.35;cursor:pointer;padding:6px 8px;border-radius:8px;background:var(--surface2,#f5f7fa)}
.vm-grid input{margin-top:2px}.vm-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.vm-sel{padding:8px 10px;border-radius:8px;border:1px solid var(--line,#d7dde6);font:inherit;min-width:260px;background:var(--surface,#fff);color:inherit}
.vm-tag{display:inline-block;font-size:11.5px;padding:2px 8px;border-radius:999px;background:#f3e9c6;color:#6b5410;font-weight:600;margin-left:6px}
.vm-tag.ok{background:#dcefe4;color:#145c36}.vm-t{width:100%;border-collapse:collapse;font-size:13.5px}.vm-t th,.vm-t td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line2,#e6eaf0);vertical-align:top}
.vm-btn{font:inherit;font-size:13px;padding:6px 12px;border-radius:8px;border:1px solid var(--line,#d7dde6);background:var(--surface,#fff);color:inherit;cursor:pointer}`;
  document.head.appendChild(st);

  /* ---------- lecture des droits ---------- */
  async function charger(client, gid, role) {
    VM.client = client; VM.group = gid; VM.role = role; VM.charge = false;
    try {
      const { data, error } = await client.rpc(F + '_mes_modules', { p_group: gid });
      if (error) throw error;
      VM.cat = (data || []).map(r => ({ module: r.module, libelle: r.libelle, collections: r.collections || [], autorise: !!r.autorise, rapport: !!r.rapport }));
    } catch (x) {
      // Base pas encore migrée : aucun verrou n'est affiché, la base garde ses règles actuelles.
      console.warn('Verrou des modules indisponible', x); VM.cat = [];
    }
    VM.ok = new Set(VM.cat.filter(m => m.autorise).map(m => m.module));
    VM.cols = {}; VM.cat.forEach(m => m.collections.forEach(c => (VM.cols[c] = VM.cols[c] || []).push(m.module)));
    VM.charge = true;
  }
  const estVerrou = (k) => VM.cat.some(m => m.module === k);
  const bloque = (k) => estVerrou(k) && !VM.ok.has(k);
  const colBloquee = (c) => !!VM.cols[c] && !VM.cols[c].some(m => VM.ok.has(m));
  const libelle = (k) => (VM.cat.find(m => m.module === k) || {}).libelle || k;
  const rapport = (k) => bloque(k) && !!(VM.cat.find(m => m.module === k) || {}).rapport; // page en lecture seule
  const ferme = (k) => bloque(k) && !rapport(k); // page entièrement fermée
  VM.bloque = bloque; VM.colBloquee = colBloquee; VM.rapport = rapport;
  const bandeau = (k) => `<div class="vm-card" style="border-left:4px solid #C9A227;margin-bottom:12px"><b>Rapport en lecture seule.</b> <span class="vm-muted">La saisie de « ${e_(libelle(k))} » est réservée à l’administrateur du groupe ou aux personnes à qui il a ouvert ce module.</span></div>`;

  function pageFermee(k) {
    return `<section class="vm-lock"><div class="vm-eyebrow">Module réservé</div><h1>${e_(libelle(k))}</h1>
      <p>Ce module contient des informations sensibles. Il est réservé à l’administrateur du groupe.</p>
      <p>Pour y accéder, demandez à l’administrateur de vous ouvrir ce module depuis la page « Accès aux modules ». Une fois l’accès donné, rechargez la page.</p>
      <p class="vm-muted">Le contrôle est fait par la base de données : même en dehors de cet écran, les informations de ce module ne sont pas transmises à votre compte.</p></section>`;
  }

  /* ---------- page « Accès aux modules » ---------- */
  function modulesIci() {
    if (TYPE === 'A') {
      const cles = new Set(); NAV.forEach(([, its]) => its.forEach(it => cles.add(it[0])));
      return VM.cat.filter(m => cles.has(m.module));
    }
    const codes = new Set((typeof D !== 'undefined' && D.documents ? D.documents : []).map(d => 'reg_' + d.code));
    return VM.cat.filter(m => !m.module.startsWith('reg_') || m.collections.some(c => codes.has(c)));
  }
  async function chargerListe() {
    const { data, error } = await VM.client.rpc(F + '_acces_liste', { p_group: VM.group });
    if (error) throw error;
    const P = {};
    (data || []).forEach(r => { const p = P[r.user_id] = P[r.user_id] || { id: r.user_id, email: r.email, role: r.role, actif: r.actif, mods: new Set() }; if (r.accorde) p.mods.add(r.module); });
    VM.liste = Object.values(P).sort((a, b) => (b.actif - a.actif) || (a.role === 'admin') - (b.role === 'admin') || String(a.email).localeCompare(String(b.email)));
  }
  function htmlAcces() {
    const mods = modulesIci();
    const intro = `<div class="vm-card"><div class="vm-eyebrow">Sécurité · modules sensibles</div><h2 style="font-size:20px;margin:6px 0">Accès aux modules</h2>
      <p class="vm-muted" style="margin:0">Les ${mods.length} modules ci-dessous sont réservés à l’administrateur du groupe. Lui seul peut ouvrir un module à une personne, et le refermer. Chaque changement est inscrit au journal. La personne doit recharger la page pour voir un module qu’on vient de lui ouvrir.</p></div>`;
    if (VM.role !== 'admin') {
      return `<div class="vm-wrap">${intro}<div class="vm-card"><h2>Vos accès</h2><table class="vm-t"><tbody>${mods.map(m => `<tr><td>${e_(m.libelle)}</td><td>${VM.ok.has(m.module) ? '<span class="vm-tag ok">ouvert pour vous</span>' : m.rapport ? '<span class="vm-tag">rapport en lecture seule</span>' : '<span class="vm-tag">réservé</span>'}</td></tr>`).join('')}</tbody></table>
        <p class="vm-muted">Pour un module réservé, adressez votre demande à l’administrateur du groupe.</p></div></div>`;
    }
    if (!VM.liste) return `<div class="vm-wrap">${intro}<div class="vm-card">Chargement des membres…</div></div>`;
    const autres = VM.liste.filter(p => p.role !== 'admin');
    const admins = VM.liste.filter(p => p.role === 'admin');
    if (!VM.sel || !autres.some(p => p.id === VM.sel)) VM.sel = (autres.find(p => p.actif) || autres[0] || {}).id || null;
    const p = autres.find(x => x.id === VM.sel);
    const choix = autres.length ? `<div class="vm-card"><h2>Ouvrir ou fermer des modules pour une personne</h2>
      <div class="vm-row"><select class="vm-sel" id="vm-pers">${autres.map(x => `<option value="${x.id}" ${x.id === VM.sel ? 'selected' : ''}>${e_(x.email)} · ${({ editeur: 'éditeur', lecteur: 'lecteur' })[x.role] || x.role}${x.actif ? '' : ' · retiré du groupe'}</option>`).join('')}</select>
      ${p ? `<span class="vm-muted">${p.mods.size} module(s) ouvert(s) sur ${mods.length}</span>` : ''}</div>
      ${p && !p.actif ? '<p class="vm-muted">Cette personne est retirée du groupe : ses accès restent enregistrés mais n’ont aucun effet tant qu’elle n’est pas réintégrée.</p>' : ''}
      ${p && p.role === 'lecteur' ? '<p class="vm-muted">Rôle lecteur : un module ouvert se consulte, mais ne se modifie pas.</p>' : ''}
      ${p ? `<div class="vm-grid">${mods.map(m => `<label><input type="checkbox" class="vm-chk" data-m="${e_(m.module)}" ${p.mods.has(m.module) ? 'checked' : ''}><span>${e_(m.libelle)}${m.rapport ? ' <span class="vm-muted">(saisie ; rapport visible par tous)</span>' : ''}</span></label>`).join('')}</div>
      <div class="vm-row" style="margin-top:10px"><button class="vm-btn" id="vm-tout">Tout ouvrir</button><button class="vm-btn" id="vm-rien">Tout fermer</button></div>` : ''}</div>`
      : `<div class="vm-card"><h2>Aucun autre membre</h2><p class="vm-muted">Ajoutez d’abord des membres au groupe dans « Équipe et journal ».</p></div>`;
    const resume = `<div class="vm-card"><h2>Qui a accès à quoi</h2><table class="vm-t"><thead><tr><th>Module réservé</th><th>Ouvert pour</th></tr></thead><tbody>${mods.map(m => {
      const qui = autres.filter(x => x.actif && x.mods.has(m.module)).map(x => e_(x.email));
      return `<tr><td>${e_(m.libelle)}${m.rapport ? '<div class="vm-muted">rapport visible par tous les membres</div>' : ''}</td><td>${qui.length ? qui.join('<br>') : '<span class="vm-muted">administrateur seulement</span>'}</td></tr>`; }).join('')}</tbody></table>
      <p class="vm-muted">Administrateur${admins.length > 1 ? 's' : ''} (accès complet) : ${admins.map(x => e_(x.email)).join(', ') || '—'}</p></div>`;
    return `<div class="vm-wrap">${intro}${choix}${resume}</div>`;
  }
  async function basculer(mod, oui) {
    const { error } = await VM.client.rpc(F + '_acces_donner', { p_group: VM.group, p_user: VM.sel, p_module: mod, p_accorde: oui });
    if (error) { msg('Changement refusé : ' + error.message, true); return false; }
    return true;
  }
  function brancher(redessiner) {
    const s = document.getElementById('vm-pers'); if (s) s.onchange = () => { VM.sel = s.value; redessiner(); };
    document.querySelectorAll('.vm-chk').forEach(c => c.onchange = async () => {
      c.disabled = true; const ok = await basculer(c.dataset.m, c.checked);
      if (ok) { msg((c.checked ? 'Module ouvert : ' : 'Module fermé : ') + libelle(c.dataset.m)); await chargerListe(); } else c.checked = !c.checked;
      redessiner();
    });
    const tout = (oui) => async () => {
      const p = (VM.liste || []).find(x => x.id === VM.sel); if (!p) return;
      for (const m of modulesIci()) if (p.mods.has(m.module) !== oui) { if (!(await basculer(m.module, oui))) break; }
      await chargerListe(); msg(oui ? 'Tous les modules sont ouverts pour cette personne.' : 'Tous les modules sont fermés pour cette personne.'); redessiner();
    };
    const a = document.getElementById('vm-tout'), b = document.getElementById('vm-rien');
    if (a) a.onclick = tout(true); if (b) b.onclick = tout(false);
  }

  /* ---------- application de type A (RA, Fairtrade, RSPO, Hévéa) ---------- */
  if (TYPE === 'A') {
    if (typeof ICONS !== 'undefined') ICONS.lock = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';
    const icones = {};
    function marquerNav() {
      NAV.forEach(([, its]) => its.forEach(it => {
        if (!(it[0] in icones)) icones[it[0]] = it[2];
        it[2] = ferme(it[0]) ? 'lock' : icones[it[0]];
      }));
      if (!NAV.some(([, its]) => its.some(it => it[0] === 'acces')) && VM.cat.length) {
        const g = NAV.find(x => x[0] === 'GEC-CI') || NAV[NAV.length - 1];
        const i = g[1].findIndex(it => it[0] === 'parametres');
        g[1].splice(i < 0 ? g[1].length : i, 0, ['acces', 'Accès aux modules', 'lock']);
      }
    }
    // Chaque page verrouillée passe par ce contrôle, même si un autre module la redéfinit plus tard.
    const orig = {};
    function garder(k) {
      if (Object.getOwnPropertyDescriptor(PAGES, k)?.get) return;
      orig[k] = PAGES[k];
      Object.defineProperty(PAGES, k, { configurable: true, enumerable: true,
        get() {
          if (!bloque(k)) return orig[k];
          if (rapport(k) && RAPPORTS_A[k]) return (...a) => RAPPORTS_A[k](orig[k], a);
          return () => pageFermee(k);
        }, set(v) { orig[k] = v; } });
    }
    // Rapport de diagnostic : publié par l'administrateur (ou une personne qui a l'accès), lu par tous les membres.
    if (typeof COLS !== 'undefined' && COLS.includes('diag') && !COLS.includes('rapport_diag')) { COLS.push('rapport_diag'); if (!S.data.rapport_diag) S.data.rapport_diag = []; }
    const pct = (v) => v == null ? '—' : Math.round(v * 100) + ' %';
    function calculRapportDiag() {
      if (typeof diagScores !== 'function') return null;
      const ds = diagScores();
      return { id: 'main', idx: ds.idx, label: ds.label, B: ds.B, lvl: ds.lvl,
        formulaires: ds.forms.map(f => ({ code: f.code, dom: f.dom, score: f.score, n: f.n, total: (f.items || []).length, B: f.B })) };
    }
    let dernierRapport = null, publication = null;
    function publierRapportDiag() {
      if (!VM.charge || bloque('diagnostic') || S.mode !== 'db' || S.readonly || !estVerrou('diagnostic')) return;
      const r = calculRapportDiag(); if (!r) return;
      const canon = (o) => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().filter(x => !['publie_le', 'publie_par', '_maj', '_par'].includes(x)).reduce((z, x) => (z[x] = v[x], z), {}) : v);
      const cle = canon(r); const cur = (S.data.rapport_diag || []).find(x => x.id === 'main');
      if (cle === dernierRapport) return;
      if (!cur && !r.formulaires.some(f => f.n)) { dernierRapport = cle; return; } // rien à publier tant que le diagnostic n'est pas commencé
      if (cur && canon(cur) === cle) { dernierRapport = cle; return; }
      dernierRapport = cle; clearTimeout(publication);
      publication = setTimeout(() => { P0(  'rapport_diag', { ...r, publie_le: new Date().toISOString(), publie_par: VM.email || '' }).catch(() => { dernierRapport = null; }); }, 400);
    }
    VM.publierRapportDiag = publierRapportDiag;
    const RAPPORTS_A = {
      diagnostic: () => {
        const r = (S.data.rapport_diag || []).find(x => x.id === 'main');
        if (!r) return `<section class="vm-lock"><div class="vm-eyebrow">Rapport de diagnostic</div><h1>Aucun rapport publié pour le moment</h1><p>Le rapport apparaîtra ici dès que l’administrateur aura noté le diagnostic.</p><p class="vm-muted">La saisie du diagnostic est réservée à l’administrateur du groupe.</p></section>`;
        const ton = (v) => v == null ? '' : v >= .7 ? 'ok' : v >= .4 ? 'warn' : 'bad';
        return bandeau('diagnostic') + `<div class="vm-wrap"><div class="vm-card"><div class="vm-eyebrow">Rapport de diagnostic</div><h2 style="font-size:20px;margin:6px 0">Indice de maturité : ${pct(r.idx)}</h2>
          <p style="margin:4px 0"><b>${e_(r.label)}</b>${r.B ? ` · <b style="color:var(--bad,#B42318)">${r.B} point(s) bloquant(s) ouvert(s)</b>` : ''}</p>
          <p class="vm-muted">Publié le ${r.publie_le ? new Date(r.publie_le).toLocaleString('fr-FR') : '—'}${r.publie_par ? ' par ' + e_(r.publie_par) : ''}.</p></div>
          <div class="vm-card"><h2>Résultat par formulaire</h2><table class="vm-t"><thead><tr><th>Formulaire</th><th>Domaine</th><th>Score</th><th>Points notés</th><th>Bloquants</th></tr></thead><tbody>${(r.formulaires || []).map(f => `<tr><td>${e_(f.code)}</td><td>${e_(f.dom)}</td><td><span class="vm-tag ${ton(f.score) === 'ok' ? 'ok' : ''}">${pct(f.score)}</span></td><td>${f.n} / ${f.total}</td><td>${f.B || 0}</td></tr>`).join('')}</tbody></table></div></div>`;
      },
      audits: (f, a) => {
        const ro = S.readonly; S.readonly = true; let h;
        try { h = f(...a); } finally { S.readonly = ro; }
        return bandeau('audits') + String(h).replace(/ data-act="(editAud|newAud)"/g, '').replace(/ class="clk"/g, '');
      },
    };
    PAGES.acces = () => {
      setTimeout(async () => {
        if (VM.role === 'admin' && !VM.liste) { try { await chargerListe(); } catch (x) { msg('Liste des accès indisponible : ' + (x.message || x), true); } render(); return; }
        brancher(() => render());
      }, 0);
      return htmlAcces();
    };
    const R = window.__SUPA && window.__SUPA.ready;
    if (R) window.__SUPA.ready = async function () {
      const sb = await R.apply(this, arguments);
      await charger(sb.client, sb.ctx.group.id, sb.ctx.role); VM.email = sb.ctx.user && sb.ctx.user.email;
      VM.cat.forEach(m => garder(m.module)); marquerNav();
      return sb;
    };
    // Tableau de bord : les indicateurs et alertes d'un module fermé ne sont pas calculés pour cette personne.
    if (typeof derive === 'function') {
      const D0 = derive;
      derive = function () {
        const d = D0.apply(this, arguments);
        if (VM.charge && VM.cat.length) { marquerNav(); publierRapportDiag(); }
        if (VM.charge && d) {
          if (Array.isArray(d.K)) d.K = d.K.map(k => ferme(k.go) ? { ...k, val: '—', hint: 'Module réservé à l’administrateur', lv: '' } : k);
          if (Array.isArray(d.alerts)) d.alerts = d.alerts.filter(a => !ferme(a[2]));
        }
        return d;
      };
    }
    // Écriture : message clair avant d'appeler la base, sans passer toute l'application en lecture seule.
    let P0 = null;
    if (typeof put === 'function') {
      P0 = put;
      put = async function (col) {
        if (VM.charge && S.mode === 'db' && colBloquee(col)) { msg('Enregistrement refusé : ce registre fait partie d’un module réservé à l’administrateur.', true); return false; }
        return P0.apply(this, arguments);
      };
    }
    if (typeof handleDbErr === 'function') {
      const H0 = handleDbErr;
      handleDbErr = function (e) {
        if (VM.charge && e && e.code === 'invalid_argument' && VM.role && VM.role !== 'lecteur') {
          msg(/Module réservé/.test(e.message || '') ? 'Enregistrement refusé. ' + e.message + '.' : 'Enregistrement refusé : ce registre fait partie d’un module réservé à l’administrateur.', true);
          render(); return;
        }
        return H0.apply(this, arguments);
      };
    }
    // Configuration : un éditeur n'enregistre que ce qu'il a changé (la base contrôle chaque clé).
    if (typeof saveCfg === 'function') {
      const C0 = saveCfg;
      saveCfg = async function (patch) {
        if (!(VM.charge && S.mode === 'db' && VM.role !== 'admin' && db)) return C0.apply(this, arguments);
        S.cfg = { ...S.cfg, ...patch };
        try { const cur = await db.doc('config/main').get(); await db.doc('config/main').set({ ...(cur.exists ? cur.data() : {}), ...patch }); }
        catch (e) { handleDbErr(e); }
        try { render(); } catch (x) { }
      };
    }
  }

  /* ---------- application de type B (ISO 9001, 14001, 45001, 22000) ---------- */
  if (TYPE === 'B') {
    const garde = {};
    function garder(k, test) {
      if (Object.getOwnPropertyDescriptor(PAGES, k)?.get) return;
      garde[k] = PAGES[k];
      Object.defineProperty(PAGES, k, { configurable: true, enumerable: true,
        get() { const f = garde[k]; return (m, arg) => { const b = test(arg); if (b) { m.innerHTML = pageFermee(b); return; } return f(m, arg); }; },
        set(v) { garde[k] = v; } });
    }
    function garderRapportDiag() {
      if (Object.getOwnPropertyDescriptor(PAGES, 'diag')?.get) return;
      garde.diag = PAGES.diag;
      Object.defineProperty(PAGES, 'diag', { configurable: true, enumerable: true,
        get() { return (m, arg) => {
          if (!rapport('diag')) return garde.diag(m, arg);
          const ds = diagStats(); const ch = Object.entries(ds.by || {});
          m.innerHTML = bandeau('diag') + `<div class="vm-wrap"><div class="vm-card"><div class="vm-eyebrow">Rapport de diagnostic initial</div><h2 style="font-size:20px;margin:6px 0">Maturité : ${ds.pct == null ? '—' : ds.pct + ' %'}</h2>
            <p class="vm-muted">${ds.n || 0} article(s) noté(s) sur ${D.clauses.length}.</p></div>
            <div class="vm-card"><h2>Maturité par chapitre</h2><table class="vm-t"><thead><tr><th>Chapitre</th><th>Maturité</th><th>Articles notés</th></tr></thead><tbody>${ch.length ? ch.map(([c, v]) => `<tr><td>${e_(c)}</td><td>${v.m ? Math.round(100 * v.p / v.m) + ' %' : '—'}</td><td>${v.m / 2}</td></tr>`).join('') : '<tr><td colspan="3" class="vm-muted">Aucun article noté pour le moment.</td></tr>'}</tbody></table></div></div>`;
        }; }, set(v) { garde.diag = v; } });
    }
    const regBloque = (code) => { const c = 'reg_' + code; return colBloquee(c) ? (VM.cols[c] || [])[0] : null; };
    PAGES.acces = async (m) => {
      if (VM.role === 'admin' && !VM.liste) { m.innerHTML = htmlAcces(); try { await chargerListe(); } catch (x) { msg(x.message || String(x), true); } }
      const dessiner = () => { m.innerHTML = htmlAcces(); brancher(dessiner); };
      dessiner();
    };
    const G0 = openGroup;
    openGroup = async function (g) {
      await charger(sb, g.id, g.role);
      // Pages fermées en entier : Paramètres, Équipe, IA GECI et tout module du catalogue qui a sa propre page.
      VM.cat.filter(x => !x.module.startsWith('reg_') && x.module !== 'diag' && (x.module in PAGES)).forEach(x => garder(x.module, () => bloque(x.module) ? x.module : null));
      garderRapportDiag();
      garder('doc', (code) => regBloque(code));
      const R0 = garde.registres || PAGES.registres;
      if (!Object.getOwnPropertyDescriptor(PAGES, 'registres')?.get) {
        garde.registres = R0;
        Object.defineProperty(PAGES, 'registres', { configurable: true, enumerable: true,
          get() { return (m, arg) => { const r = garde.registres(m, arg);
            m.querySelectorAll('[data-doc]').forEach(b => { if (regBloque(b.dataset.doc)) b.insertAdjacentHTML('beforeend', '<span class="vm-tag">réservé à l’administrateur</span>'); }); return r; }; },
          set(v) { garde.registres = v; } });
      }
      VM.liste = null;
      return G0.apply(this, arguments);
    };
    const N0 = drawNav;
    drawNav = function () {
      if (!VM.charge || !VM.cat.length) return N0.apply(this, arguments);
      const items = NAV().map(([g, its]) => [g, its.slice()]);
      const org = items.find(x => x[0] === 'Organisation') || items[items.length - 1];
      const i = org[1].findIndex(it => it[0] === 'parametres'); org[1].splice(i < 0 ? org[1].length : i, 0, ['acces', 'Accès aux modules']);
      const cad = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-2px;margin-right:4px"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
      $('#nav').innerHTML = items.map(([g, its]) => `<div class="grp">${g}</div>` + its.map(([k, l, c]) => `<button data-p="${k}" class="${S.page === k ? 'on' : ''}"><span>${ferme(k) ? cad : ''}${l}</span>${c ? `<span class="cnt">${c}</span>` : ''}</button>`).join('')).join('');
      $('#nav').onclick = (e) => { const b = e.target.closest('button[data-p]'); if (b) go(b.dataset.p); };
    };
    const P0 = put;
    put = async function (c) {
      if (VM.charge && colBloquee(c)) { toast('Enregistrement refusé : ce registre est réservé à l’administrateur.', true); throw new Error('module réservé'); }
      return P0.apply(this, arguments);
    };
  }
})();
