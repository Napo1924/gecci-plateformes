  /* =====================================================================
     Lot 10b · plateformes ISO (9001, 14001, 45001, 22000)
     S'appuie sur le socle commun (lecture Excel, assistant d'import,
     pièces jointes dans le stockage privé « gecci-pro ») et ajoute :
     - preuves documentaires jointes à chaque article de la matrice ;
       « Conforme » réservé à l'administrateur (contrôlé par la base),
       avec au moins un document joint quand la norme impose une
       information documentée ;
     - maîtrise des documents : fichier de la version, soumission,
       approbation par l'administrateur seulement (contrôlée par la base),
       revue annuelle ;
     - import Excel ou CSV dans chaque registre et documents joints
       à une ligne de registre ;
     - notifications à l'administrateur (cloche).
     ===================================================================== */
  S.mode = 'db';
  const admin = () => S.role === 'admin';
  const maintenant = () => new Date().toISOString();
  GX.ecrireDoc = async (c, rec) => { const { id, ...d } = rec; await put(c, id, { ...d, _maj: maintenant(), _par: S.user.email }); };
  async function ajouterPieces(c, rec, sorte) {
    const fs = await GX.choisir('.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx', true); if (!fs.length) return null;
    const pieces = (rec.pieces || []).slice(); let ok = 0;
    for (const f of fs) { try { const m = await GX.envoyer(c, rec.id, f); pieces.push({ ...m, sorte }); ok++; } catch (x) { msg(x.message || String(x), true); } }
    if (!ok) return null;
    const out = { ...rec, pieces };
    try { await GX.ecrireDoc(c, out); msg(ok + ' document(s) ajouté(s).'); return out; } catch (x) { msg('Enregistrement refusé : ' + (x.message || x), true); return null; }
  }
  GX.ajouterPieces = ajouterPieces;
  const selSorte = (id, sortes) => `<select class="inp" id="${id}" style="width:auto">${Object.entries(sortes).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>`;
  const carte = (titre, corps) => `<div class="sec norm gx-iso"><h2>${titre}</h2>${corps}</div>`;

  /* ---------------- notifications à l'administrateur ---------------- */
  GX.notifier = async (n) => {
    if (!GX.client) return;
    try { await GX.client.from('gecci_notifications').insert({ famille: F, group_id: GX.group, plateforme: PF, type: n.type || 'info', titre: String(n.titre || '').slice(0, 200), detail: String(n.detail || '').slice(0, 1000), page: n.page || null, ref: n.ref || null }); } catch (x) { }
  };
  async function chargerNotifs() {
    if (!GX.client || !admin()) return;
    const { data, error } = await GX.client.from('gecci_notifications').select('id,type,titre,detail,page,ref,cree_le,cree_par_email,lu_le').eq('famille', F).eq('group_id', GX.group).order('cree_le', { ascending: false }).limit(50);
    if (!error) { GX.notifs = data || []; cloche(); }
  }
  GX.chargerNotifs = chargerNotifs;
  function cloche() {
    if (!admin()) return; const who = document.querySelector('.rail .who'); if (!who) return;
    let b = who.querySelector('.gx-bell'); const nb = GX.notifs.filter(n => !n.lu_le).length;
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm gx-bell'; b.style.marginTop = '8px'; b.onclick = () => { GX.ouvert = !GX.ouvert; panneau(); }; who.appendChild(b); }
    b.innerHTML = `Notifications${nb ? ` <b>${nb}</b>` : ''}`; panneau();
  }
  function panneau() {
    let p = document.getElementById('gx-panel');
    if (!GX.ouvert) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement('div'); p.id = 'gx-panel'; p.className = 'gx-panel'; document.body.appendChild(p); }
    p.innerHTML = `<div class="gx-row" style="margin:0 0 6px;justify-content:space-between"><b>Notifications</b><span><button class="gx-btn" type="button" data-gx-tout>Tout marquer comme lu</button> <button class="gx-btn" type="button" data-gx-ferme>Fermer</button></span></div>` +
      (GX.notifs.length ? GX.notifs.map(n => `<div class="gx-n ${n.lu_le ? 'lu' : ''}" data-gx-n="${n.id}"><b>${e_(n.titre)}</b>${n.detail ? `<div>${e_(n.detail)}</div>` : ''}<small>${new Date(n.cree_le).toLocaleString('fr-FR')} · ${e_(n.cree_par_email || '')}</small></div>`).join('') : '<p class="gx-muted">Aucune notification.</p>');
    p.querySelector('[data-gx-ferme]').onclick = () => { GX.ouvert = false; panneau(); };
    p.querySelector('[data-gx-tout]').onclick = async () => { await GX.client.rpc('gecci_notif_lue', { p_famille: F, p_group: GX.group, p_id: null }); chargerNotifs(); };
    p.querySelectorAll('[data-gx-n]').forEach(el => el.onclick = async () => {
      const n = GX.notifs.find(x => String(x.id) === el.dataset.gxN); if (!n) return;
      if (!n.lu_le) await GX.client.rpc('gecci_notif_lue', { p_famille: F, p_group: GX.group, p_id: n.id });
      GX.ouvert = false; panneau(); if (n.page && PAGES[n.page]) go(n.page, n.ref || null); chargerNotifs();
    });
  }
  const OG0 = openGroup;
  openGroup = async function (g) {
    GX.client = sb; GX.group = g && g.id; GX.role = g && g.role; GX.email = (S.user && S.user.email) || '';
    const r = await OG0.apply(this, arguments);
    setTimeout(chargerNotifs, 300); if (!GX.minuteur) GX.minuteur = setInterval(chargerNotifs, 60000);
    return r;
  };
  const DN0 = drawNav; drawNav = function () { const r = DN0.apply(this, arguments); try { cloche(); } catch (x) { } return r; };

  /* ---------------- matrice : preuves documentaires et validation « Conforme » ---------------- */
  const SORTES_ART = { preuve: 'Preuve documentaire', enregistrement: 'Enregistrement', photo: 'Photo ou observation', autre: 'Autre document' };
  const PA0 = PAGES.article;
  PAGES.article = function (m, code) {
    PA0.apply(this, arguments);
    const c = D.clauses.find(x => x.code === code); if (!c) return;
    const x = get('matrice', code) || {}; const pieces = x.pieces || [];
    const st = $('#a-st');
    if (st && !admin() && x.statut !== 'Conforme') { const o = [...st.options].find(o => o.value === 'Conforme' || o.text === 'Conforme'); if (o) o.remove(); }
    const docExigee = !!(c.doc && !/^pas d/i.test(c.doc));
    const etat = x.statut === 'Conforme' ? (x.validation ? `${chip('Conforme', 'ok')} validé par ${e_(x.validation.par)} le ${fmtD(String(x.validation.le).slice(0, 10))}` : chip('Conforme', 'ok'))
      : x.soumis ? `${chip('Soumis à l’administrateur', 'warn')} par ${e_(x.soumis.par)} le ${fmtD(String(x.soumis.le).slice(0, 10))}` : chip('Non soumis', '');
    const bloc = carte('Preuves documentaires et validation', `<p>${etat}</p>
      <p class="note">${docExigee ? 'La norme impose ici une information documentée : « Conforme » demande au moins un document joint.' : 'Joignez les documents, enregistrements ou photos qui prouvent la conformité.'} Seul l’administrateur peut déclarer un article « Conforme ».</p>
      ${GX.listeHTML(pieces, SORTES_ART)}
      <div class="row" style="margin-top:8px">${selSorte('gx-s-art', SORTES_ART)}<button class="btn sm" type="button" id="gx-art-pj" ${canEdit() ? '' : 'disabled'}>Ajouter un fichier</button>
      ${!admin() && x.statut !== 'Conforme' ? `<button class="btn sm primary" type="button" id="gx-art-soum" ${canEdit() && pieces.length && !x.soumis ? '' : 'disabled'}>Soumettre à l’administrateur</button>` : ''}</div>`);
    const af = $('#af'); const hote = af ? af.closest('.sec') : null;
    if (hote) hote.insertAdjacentHTML('afterend', bloc); else m.insertAdjacentHTML('beforeend', bloc);
    const pj = $('#gx-art-pj'); if (pj) pj.onclick = async () => { const sorte = ($('#gx-s-art') || {}).value || 'autre'; const out = await ajouterPieces('matrice', { ...(get('matrice', code) || {}), id: code }, sorte); if (out) re(); };
    const so = $('#gx-art-soum'); if (so) so.onclick = async () => {
      try { await GX.ecrireDoc('matrice', { ...(get('matrice', code) || {}), id: code, soumis: { par: S.user.email, le: maintenant() } }); } catch (x2) { return; }
      GX.notifier({ type: 'preuve', titre: `Article ${code} soumis pour « Conforme »`, detail: `${c.titre} · ${(get('matrice', code).pieces || []).length} document(s).`, page: 'article', ref: code });
      msg('Article ' + code + ' soumis à l’administrateur.'); re(); };
    if (af) {
      const O0 = af.onsubmit;
      af.onsubmit = async (e) => {
        e.preventDefault(); const v = fd(e.target); const cur = get('matrice', code) || {};
        if (v.statut === 'Conforme' && cur.statut !== 'Conforme') {
          if (!admin()) return toast('Seul l’administrateur déclare un article « Conforme ». Joignez la preuve et soumettez-la.', true);
          if (docExigee && !(cur.pieces || []).length) return toast('Cet article demande une information documentée : joignez au moins un document avant « Conforme ».', true);
        }
        await O0.call(af, e);
        const apres = get('matrice', code) || {};
        if (admin() && apres.statut === 'Conforme' && cur.statut !== 'Conforme') { try { await GX.ecrireDoc('matrice', { ...apres, id: code, validation: { par: S.user.email, le: maintenant() } }); } catch (x2) { } }
      };
    }
  };

  /* ---------------- maîtrise des documents : fichier, soumission, approbation ---------------- */
  const SORTES_DOC = { document: 'Document (version en vigueur)', signature: 'Page d’approbation signée', diffusion: 'Liste de diffusion signée', autre: 'Autre document' };
  const SORTES_LIGNE = { preuve: 'Pièce justificative', photo: 'Photo', pv: 'Procès-verbal signé', autre: 'Autre document' };
  const PD0 = PAGES.doc;
  PAGES.doc = function (m, code) {
    PD0.apply(this, arguments);
    const d = D.documents.find(x => x.code === code); if (!d) return;
    const x = get('docs', code) || {}; const st = (x.statut || 'À rédiger');
    const sel = $('#d-st');
    if (sel && !admin() && st !== 'Approuvé') { const o = [...sel.options].find(o => o.text === 'Approuvé'); if (o) o.remove(); }
    const aFichier = (x.pieces || []).some(p => p.sorte === 'document');
    const approuveOk = x.approbation && x.approbation.version === (x.version || '');
    const etat = st === 'Approuvé' ? (approuveOk ? `${chip('Approuvé', 'ok')} par ${e_(x.approbation.par)} le ${fmtD(String(x.approbation.le).slice(0, 10))}, version ${e_(x.approbation.version || '—')}` : chip('Approuvé', 'ok'))
      : st === 'En revue' && x.soumis ? `${chip('Soumis pour approbation', 'warn')} par ${e_(x.soumis.par)} le ${fmtD(String(x.soumis.le).slice(0, 10))}` : chip(st, 'warn');
    let bloc = carte('Fichier et approbation', `<p>${etat}</p><p class="note">Déposez le fichier de la version en vigueur, puis soumettez-le. Seul l’administrateur approuve ; la prochaine revue est alors fixée un an plus tard si elle n’est pas renseignée.</p>
      ${GX.listeHTML(x.pieces, SORTES_DOC)}
      <div class="row" style="margin-top:8px">${selSorte('gx-s-doc', SORTES_DOC)}<button class="btn sm" type="button" id="gx-doc-pj" ${canEdit() ? '' : 'disabled'}>Ajouter un fichier</button>
      ${admin() ? `<button class="btn sm primary" type="button" id="gx-doc-app" ${aFichier && x.version && st !== 'Approuvé' ? '' : 'disabled'}>Approuver cette version</button>` : `<button class="btn sm primary" type="button" id="gx-doc-soum" ${canEdit() && aFichier && x.version && st !== 'Approuvé' && st !== 'En revue' ? '' : 'disabled'}>Soumettre pour approbation</button>`}</div>
      ${!x.version ? '<p class="note">Renseignez d’abord la version dans « Maîtrise du document ».</p>' : ''}`);
    if (isRegister(d) && canEdit()) bloc += carte('Importer des lignes', `<p class="note">Importez un fichier Excel ou CSV : chaque colonne est associée à une colonne du registre, chaque ligne est contrôlée avant l’enregistrement.</p><button class="btn sm" type="button" id="gx-reg-imp">Importer (Excel ou CSV)</button>`);
    if (isRegister(d) && S.edit) { const l = get('reg_' + code, S.edit) || {}; bloc += carte(`Documents joints à la ligne ${e_(S.edit)}`, `${GX.listeHTML(l.pieces, SORTES_LIGNE)}<div class="row" style="margin-top:8px">${selSorte('gx-s-ligne', SORTES_LIGNE)}<button class="btn sm" type="button" id="gx-ligne-pj" ${canEdit() ? '' : 'disabled'}>Ajouter un fichier</button></div>`); }
    const mf = $('#mf'); const hote = mf ? mf.closest('.sec') : null;
    if (hote) hote.insertAdjacentHTML('beforebegin', bloc); else m.insertAdjacentHTML('beforeend', bloc);
    const pj = $('#gx-doc-pj'); if (pj) pj.onclick = async () => { const sorte = ($('#gx-s-doc') || {}).value || 'autre'; const out = await ajouterPieces('docs', { ...(get('docs', code) || {}), id: code }, sorte); if (out) { if (sorte === 'document' && (out.statut || 'À rédiger') === 'À rédiger') await GX.ecrireDoc('docs', { ...out, statut: 'En rédaction' }); re(); } };
    const so = $('#gx-doc-soum'); if (so) so.onclick = async () => { try { await GX.ecrireDoc('docs', { ...(get('docs', code) || {}), id: code, statut: 'En revue', soumis: { par: S.user.email, le: maintenant() } }); } catch (x2) { return; } GX.notifier({ type: 'document', titre: `Document ${code} à approuver`, detail: `${d.titre} · version ${x.version || ''}.`, page: 'doc', ref: code }); msg('Document soumis à l’administrateur.'); re(); };
    const ap = $('#gx-doc-app'); if (ap) ap.onclick = async () => {
      const cur = get('docs', code) || {}; if (cur.redacteur && cur.redacteur.toLowerCase() === String(S.user.email).toLowerCase()) return toast('Le rédacteur ne peut pas approuver son propre document.', true);
      const o = { ...cur, id: code, statut: 'Approuvé', approbateur: cur.approbateur || S.user.email, date_approbation: today, revue: cur.revue || new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10), approbation: { par: S.user.email, le: maintenant(), version: cur.version || '' } };
      try { await GX.ecrireDoc('docs', o); msg('Document ' + code + ' approuvé.'); re(); } catch (x2) { } };
    const lp = $('#gx-ligne-pj'); if (lp) lp.onclick = async () => { const id = S.edit; const sorte = ($('#gx-s-ligne') || {}).value || 'autre'; const out = await ajouterPieces('reg_' + code, { ...(get('reg_' + code, id) || {}), id }, sorte); if (out) re(); };
    const im = $('#gx-reg-imp'); if (im) im.onclick = () => {
      const champs = d.champs.map((cc, i) => ({ k: 'c' + i, l: cc, type: isDate(cc) ? 'date' : undefined }));
      GX.importer({ titre: 'Importer dans ' + code, cle: 'iso-' + code, champs, feuille: null,
        preparer: () => ({ n: Object.keys(col('reg_' + code)).length }),
        construire: (o, ctx) => { if (!Object.values(o).some(v => v !== '' && v != null)) throw new Error('ligne vide'); ctx.n++; const id = code + '-' + String(ctx.n).padStart(4, '0'); const rec = { id }; Object.entries(o).forEach(([k, v]) => { if (v !== '' && v != null) rec[k] = String(v); }); return { rec, maj: false }; },
        ecrire: (rec) => GX.ecrireDoc('reg_' + code, rec),
        apres: async (b) => { msg(`${b.total - b.echecs.length} ligne(s) importée(s) dans ${code}.`); if (docState(code) === 'À rédiger') { try { await merge('docs', code, { statut: 'En rédaction' }); } catch (x2) { } } if (!admin()) GX.notifier({ type: 'import', titre: `Import de ${b.total - b.echecs.length} ligne(s) dans ${code}`, detail: `Par ${S.user.email}.`, page: 'doc', ref: code }); re(); },
      });
    };
  };
