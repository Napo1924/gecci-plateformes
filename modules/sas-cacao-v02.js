/* =====================================================================
   Module « Projet de norme Rainforest Alliance cacao v0.2 » (SAS-Cocoa)
   1. SSRTE (CLMRS) : les 30 exigences du module v0.2, rendues OBLIGATOIRES
      par GEC-CI pour tous les groupes (chez Rainforest Alliance le module est
      optionnel). Notation 1 à 5, sept thèmes, indicateurs et constats graves.
   2. Arbres d’ombrage : densité, nombre d’espèces et espèces locales.
   3. Géolocalisation : point GPS pour toutes les parcelles, polygone au-delà
      d’un seuil de surface.
   Tous les seuils et délais sont des paramètres (page « Paramètres du projet
   de norme ») car le texte est un projet qui peut changer d’ici mars 2027.
   GEC-CI prépare ; l’organisme certificateur décide.
   ===================================================================== */
(function () {
  const SAS_DEF = {
    niveauCible: 3,
    ind: Object.fromEntries(Object.entries(SAS_IND).map(([k, v]) => [k, v.seuil])),
    clmrs: { periodeMois: 24, delaiSensibJours: 30, delaiSoutienMois: 6, suiviMinMois: 3, suiviMaxMois: 6, ageMin: 5, ageMax: 17, conservationAns: 5, visitesMaxJour: 10, dureeMinMinutes: 10, debutDonnees: '' },
    bbox: { latMin: 4.3, latMax: 10.8, lonMin: -8.7, lonMax: -2.4 },
    ombrage: { minArbresHa: 25, minEspeces: 3, minLocales: 1, echeance: 'Deuxième audit de certification', dateEcheance: '' },
    geo: { seuilPolygoneHa: 4, decimales: 6, echeance: 'Premier audit de surveillance', dateEcheance: '' },
  };
  const merge = (a, b) => { const o = Array.isArray(a) ? [...a] : { ...a }; Object.keys(b || {}).forEach(k => { o[k] = (a && typeof a[k] === 'object' && a[k] && !Array.isArray(a[k]) && typeof b[k] === 'object' && b[k]) ? merge(a[k], b[k]) : b[k]; }); return o; };
  const PRM = () => merge(SAS_DEF, S.cfg.sas02 || {});
  const SASCOLS = ['clmrs_eval', 'clmrs_menages', 'clmrs_visites', 'clmrs_suivi', 'clmrs_personnel', 'clmrs_acteurs', 'ombrage_inv'];
  SASCOLS.forEach(c => { if (!COLS.includes(c)) COLS.push(c); if (!S.data[c]) S.data[c] = []; });
  { const L9 = loadDemo; loadDemo = function () { L9(); SASCOLS.forEach(c => { if (!S.data[c]) S.data[c] = []; }); }; }
  const DD = (c) => (S.data[c] || []).filter(x => !x._annule);
  Object.assign(REG_LBL, { clmrs_eval: 'SSRTE · auto-évaluation', clmrs_menages: 'SSRTE · registre des ménages', clmrs_visites: 'SSRTE · visites', clmrs_suivi: 'SSRTE · suivi des cas', clmrs_personnel: 'SSRTE · personnel', clmrs_acteurs: 'SSRTE · parties prenantes', ombrage_inv: 'Inventaires d’ombrage' });
  const nextId = (col, pre) => { const n = Math.max(0, ...DD(col).map(x => +(String(x.id).split('-').pop()) || 0)) + 1; return pre + '-' + String(n).padStart(4, '0'); };
  const P0 = (v) => v == null ? '—' : nf(v, v % 1 ? 1 : 0) + ' %';
  const monthsBetween = (a, b) => (new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / (864e5 * 30.44);
  const LV = ['', 'Pas en place', 'En développement', 'Établi', 'Avancé', 'Exemplaire'];
  const lvCls = (l) => l >= 4 ? 'ok' : l === 3 ? 'info' : l === 2 ? 'warn' : 'bad';

  /* ---------------- indicateurs SSRTE (calculés sur les registres) ---------------- */
  function sasInd() {
    const p = PRM(), c = p.clmrs; const out = {};
    const men = DD('clmrs_menages').filter(m => m.cible !== false && m.statut !== 'Sorti du champ');
    const vis = DD('clmrs_visites');
    const since = addMonths(todayISO, -c.periodeMois);
    const debut = c.debutDonnees || (vis.length ? vis.map(v => v.date).sort()[0] : '');
    const mois = debut ? Math.max(0, Math.min(c.periodeMois, monthsBetween(debut, todayISO))) : 0;
    const prorata = c.periodeMois ? mois / c.periodeMois : 1;
    const vSuivi = men.filter(m => vis.some(v => v.menage === m.id && v.type === 'Suivi du ménage' && v.date >= since && v.date <= todayISO));
    out['3.2.1a'] = { num: vSuivi.length, den: men.length, seuil: p.ind['3.2.1a'] == null ? null : Math.round(p.ind['3.2.1a'] * prorata * 10) / 10, prorata, nodata: !men.length };
    const cas = DD('cas').filter(k => k.type === 'Travail des enfants');
    const SU = by(DD('clmrs_suivi'), 'cas');
    const age = (k) => daysBetween(k.date, todayISO);
    const dSout = c.delaiSoutienMois * 30.44;
    const e1 = cas.filter(k => age(k) > dSout || SU[k.id]?.soutienDate);
    out['3.3.1a'] = { num: e1.filter(k => SU[k.id]?.soutienDate && daysBetween(k.date, SU[k.id].soutienDate) <= dSout).length, den: e1.length, seuil: p.ind['3.3.1a'] };
    const e2 = cas.filter(k => age(k) > c.delaiSensibJours || SU[k.id]?.sensibDate);
    out['3.3.1b'] = { num: e2.filter(k => SU[k.id]?.sensibDate && daysBetween(k.date, SU[k.id].sensibDate) <= c.delaiSensibJours).length, den: e2.length, seuil: p.ind['3.3.1b'] };
    const dMax = c.suiviMaxMois * 30.44, dMin = c.suiviMinMois * 30.44;
    const e3 = cas.filter(k => age(k) > dMax || k.visite1);
    out['3.3.2a'] = { num: e3.filter(k => k.visite1 && daysBetween(k.date, k.visite1) <= dMax).length, den: e3.length, seuil: p.ind['3.3.2a'] };
    const e4 = cas.filter(k => k.visite1 && (k.visite2 || daysBetween(k.visite1, todayISO) > dMax));
    out['3.3.2b'] = { num: e4.filter(k => k.visite2 && daysBetween(k.visite1, k.visite2) >= dMin && daysBetween(k.visite1, k.visite2) <= dMax).length, den: e4.length, seuil: p.ind['3.3.2b'] };
    const e5 = cas.filter(k => SU[k.id]?.encoreTE1);
    out['3.3.3a'] = { num: e5.filter(k => SU[k.id]?.soutienContinu).length, den: e5.length, seuil: p.ind['3.3.3a'] };
    Object.values(out).forEach(o => { o.val = o.den ? Math.round(1000 * o.num / o.den) / 10 : null; o.below = o.seuil != null && o.val != null && o.val < o.seuil; });
    return out;
  }

  /* ---------------- contrôles de crédibilité des données (2.1.3, 2.1.5, 2.1.6) ---------------- */
  function sasQualite() {
    const p = PRM(); const b = p.bbox; const iss = [];
    const men = DD('clmrs_menages'), vis = DD('clmrs_visites'); const PRD = by(S.data.producteurs || [], 'id'); const M = by(men, 'id');
    vis.forEach(v => {
      if (!(v.lat && v.lon)) iss.push(['warn', '2.1.3', `Visite ${v.id} : point GPS absent`]);
      else if (+v.lat < b.latMin || +v.lat > b.latMax || +v.lon < b.lonMin || +v.lon > b.lonMax) iss.push(['bad', '2.1.3', `Visite ${v.id} : point GPS hors des limites du système`]);
      if (v.duree !== '' && v.duree != null && +v.duree < p.clmrs.dureeMinMinutes) iss.push(['warn', '2.1.3', `Visite ${v.id} : durée de ${v.duree} min, inférieure au minimum crédible`]);
      if (!v.agent) iss.push(['warn', '2.1.6', `Visite ${v.id} : agent non renseigné`]);
      if (!M[v.menage]) iss.push(['bad', '2.1.5', `Visite ${v.id} : ménage ${v.menage || '—'} absent du registre`]);
      if (v.type === 'Suivi du ménage' && M[v.menage] && +M[v.menage].enfants5_17 > 0 && !(+v.enfantsVus >= 0 && v.enfantsVus !== '')) iss.push(['warn', '2.1.6', `Visite ${v.id} : nombre d’enfants interrogés non renseigné`]);
    });
    const perDay = {}; vis.forEach(v => { if (v.agent && v.date) { const k = v.agent + '|' + v.date; perDay[k] = (perDay[k] || 0) + 1; } });
    Object.entries(perDay).filter(([, n]) => n > p.clmrs.visitesMaxJour).forEach(([k, n]) => { const [a, d] = k.split('|'); iss.push(['warn', '2.1.3', `${a} : ${n} visites le ${dfr(d)}, au-delà du maximum crédible`]); });
    const seen = {}; vis.forEach(v => { const k = v.menage + '|' + v.date + '|' + v.type; if (seen[k]) iss.push(['warn', '2.1.6', `Visites ${seen[k]} et ${v.id} en double (même ménage, même jour, même type)`]); else seen[k] = v.id; });
    men.forEach(m => {
      if (!m.producteur) iss.push(['warn', '2.1.5', `Ménage ${m.id} : exploitant non relié au registre des membres`]);
      else if (!PRD[m.producteur]) iss.push(['bad', '2.1.5', `Ménage ${m.id} : membre ${m.producteur} absent du registre des membres du groupe`]);
      else if (PRD[m.producteur].statut && /exclu|sorti|inactif/i.test(PRD[m.producteur].statut)) iss.push(['warn', '2.1.5', `Ménage ${m.id} : membre ${m.producteur} ne figure plus parmi les membres actifs`]);
    });
    const dupM = {}; men.forEach(m => { if (m.producteur) { if (dupM[m.producteur]) iss.push(['warn', '2.1.6', `Membre ${m.producteur} rattaché à deux ménages (${dupM[m.producteur]} et ${m.id})`]); else dupM[m.producteur] = m.id; } });
    return iss;
  }

  /* ---------------- notation (modèle de maturité v0.2) ---------------- */
  function sasScore() {
    const p = PRM(); const E = by(DD('clmrs_eval'), 'n'); const I = sasInd();
    const reqs = SAS_CL.map(r => {
      const e = E[r.n] || null; const rep = e?.rep || {}; const yes = r.q.filter((_, i) => rep[i]).length; const f = yes / r.q.length;
      let lvl = !e ? 1 : !yes ? 1 : f === 1 ? 5 : f >= .75 ? 4 : f >= .45 ? 3 : 2; const why = [];
      if (!e) why.push('non évaluée');
      (r.ind || []).forEach(k => { const o = I[k]; if (k === '3.2.1a' && o.nodata) { lvl = 1; why.push('aucun ménage ciblé dans le registre (données absentes)'); } else if (o.below) { lvl = Math.min(lvl, 2); why.push(`indicateur ${k} sous le seuil (${P0(o.val)} pour ${P0(o.seuil)})`); } });
      const grave = !!(r.grave && e?.grave); if (grave) { lvl = 1; why.push('constat grave'); }
      return { ...r, e, yes, lvl, why, grave };
    });
    const themes = SAS_THEMES.map(([k, lab]) => { const rs = reqs.filter(r => r.th === k); const sc = rs.reduce((s, r) => s + r.lvl, 0) / rs.length; return { k, lab, n: rs.length, score: Math.round(sc * 10) / 10 }; });
    const score = Math.round(themes.reduce((s, t) => s + t.score, 0) / themes.length * 10) / 10;
    const minTh = Math.min(...themes.map(t => t.score));
    let niveau = Math.min(Math.floor(score), Math.floor(minTh) + 1);
    const graves = reqs.filter(r => r.grave); if (graves.length) niveau = Math.min(niveau, 2);
    niveau = Math.max(1, niveau);
    const sous = reqs.filter(r => r.lvl < p.niveauCible); const nonEval = reqs.filter(r => !r.e);
    return { reqs, themes, score, niveau, graves, sous, nonEval, I, cible: p.niveauCible };
  }

  /* ---------------- ombrage et géolocalisation ---------------- */
  function sasTerrain() {
    const p = PRM(); const inv = DD('ombrage_inv').slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const last = {}; inv.forEach(i => { if (!last[i.parcelle]) last[i.parcelle] = i; });
    const pas = (S.data.parcelles || []).filter(pa => pa.statut !== 'Exclue');
    const rows = pas.map(pa => {
      const iv = last[pa.id]; const surf = +pa.surface || 0;
      const esp = iv ? (iv.especes || []).filter(e => e.nom) : [];
      const total = iv ? (+iv.total || esp.reduce((s, e) => s + (+e.nombre || 0), 0)) : null;
      const dens = iv && surf ? Math.round(total / surf * 10) / 10 : (pa.ombrage !== '' && pa.ombrage != null ? +pa.ombrage : null);
      const nEsp = iv ? esp.length : null, nLoc = iv ? esp.filter(e => e.locale).length : null;
      const ombOk = dens != null && dens >= p.ombrage.minArbresHa && nEsp != null && nEsp >= p.ombrage.minEspeces && nLoc != null && nLoc >= p.ombrage.minLocales;
      const omb = [];
      if (dens == null) omb.push('densité non mesurée'); else if (dens < p.ombrage.minArbresHa) omb.push(`${nf(dens, 1)} arbres/ha (minimum ${p.ombrage.minArbresHa})`);
      if (nEsp == null) omb.push('espèces non inventoriées'); else if (nEsp < p.ombrage.minEspeces) omb.push(`${nEsp} espèce(s) (minimum ${p.ombrage.minEspeces})`);
      if (nLoc != null && nLoc < p.ombrage.minLocales) omb.push(`${nLoc} espèce(s) locale(s) (minimum ${p.ombrage.minLocales})`);
      const dec = (v) => (String(v).split('.')[1] || '').length;
      const geo = [];
      if (!(pa.lat && pa.lon)) geo.push('point GPS absent'); else if (dec(pa.lat) < p.geo.decimales || dec(pa.lon) < p.geo.decimales) geo.push(`point GPS à moins de ${p.geo.decimales} décimales`);
      if (surf >= p.geo.seuilPolygoneHa && !pa.polygone) geo.push(`polygone manquant (${nf(surf, 2)} ha, seuil ${p.geo.seuilPolygoneHa} ha)`);
      return { pa, iv, dens, nEsp, nLoc, ombOk, omb, geo, geoOk: !geo.length };
    });
    return { rows, p, ombOk: rows.filter(r => r.ombOk).length, geoOk: rows.filter(r => r.geoOk).length, n: rows.length };
  }
  const echeance = (date, lib) => date ? (() => { const j = daysBetween(todayISO, date); return chip(`${esc(lib)} : ${dfr(date)} (${j >= 0 ? 'dans ' + j + ' j' : 'dépassé de ' + (-j) + ' j'})`, j < 0 ? 'bad' : j < 90 ? 'warn' : 'info'); })() : chip(`${esc(lib)} : date à saisir`, 'warn');

  /* ---------------- alertes du tableau de bord ---------------- */
  { const D0 = derive; derive = function () { const d = D0(); try {
      const sc = sasScore(); const al = d.alerts;
      if (sc.graves.length) al.unshift(['bad', `SSRTE : ${sc.graves.length} constat(s) grave(s) — niveau global plafonné à 2 (module obligatoire GEC-CI)`, 'ssrte']);
      if (sc.nonEval.length) al.push(['bad', `SSRTE obligatoire : ${sc.nonEval.length} exigence(s) sur 30 pas encore évaluée(s)`, 'ssrte']);
      else if (sc.sous.length) al.push(['warn', `SSRTE : ${sc.sous.length} exigence(s) sous le niveau cible ${sc.cible}`, 'ssrte']);
      Object.entries(sc.I).filter(([, o]) => o.below).forEach(([k, o]) => al.push(['warn', `SSRTE indicateur ${k} : ${P0(o.val)} pour un seuil de ${P0(o.seuil)}`, 'ssrte']));
      const q = sasQualite().filter(x => x[0] === 'bad'); if (q.length) al.push(['bad', `SSRTE : ${q.length} problème(s) de crédibilité des données`, 'ssrtereg']);
      const t = sasTerrain(); if (t.n) { if (t.n - t.geoOk) al.push(['warn', `Projet SAS-Cacao : ${t.n - t.geoOk} parcelle(s) sans géolocalisation conforme (${t.p.geo.echeance.toLowerCase()})`, 'sasterrain']); if (t.n - t.ombOk) al.push(['warn', `Projet SAS-Cacao : ${t.n - t.ombOk} parcelle(s) sous l’objectif d’ombrage (${t.p.ombrage.echeance.toLowerCase()})`, 'sasterrain']); }
    } catch (e) { } return d; }; }

  /* ---------------- navigation ---------------- */
  { const i = NAV.findIndex(g => g[0] === 'Référentiel');
    NAV.splice(i < 0 ? NAV.length : i, 0, ['Projet norme RA cacao v0.2', [['ssrte', 'SSRTE · 30 exigences (obligatoire)', 'child'], ['ssrtereg', 'SSRTE · ménages et visites', 'user'], ['ssrtecas', 'SSRTE · suivi des cas', 'cycle'], ['ssrteeq', 'SSRTE · personnel et acteurs', 'people'], ['sasterrain', 'Ombrage et géolocalisation', 'map'], ['sasparam', 'Paramètres du projet de norme', 'gear']]]); }
  const avert = `<div class="card read" style="border-left:4px solid var(--amber)"><b>Projet de norme, pas la norme en vigueur.</b> Ces pages suivent la version 0.2 du projet Rainforest Alliance pour le cacao (consultation jusqu’au 18 janvier 2027, publication annoncée pour mars 2027). Les audits actuels restent faits sur la norme v1.4. Les seuils et délais se modifient dans « Paramètres du projet de norme ». GEC-CI prépare, l’organisme certificateur décide.</div>`;

  /* ---------------- page : 30 exigences SSRTE ---------------- */
  PAGES.ssrte = () => {
    const sc = sasScore(); const f = S.filters.ssth || '';
    const tiles = sc.themes.map(t => `<button class="card" data-act="setf" data-f="ssth" data-v="${f === String(t.k) ? '' : t.k}" style="text-align:left;cursor:pointer;font:inherit;color:inherit;${f === String(t.k) ? 'outline:2px solid var(--accent)' : ''}"><div class="kpi ${lvCls(Math.floor(t.score))}"><span class="lab">Thème ${t.k} · ${esc(t.lab)}</span><span class="val">${nf(t.score, 1)} / 5</span><span class="hint">${t.n} exigence(s)</span></div></button>`).join('');
    const rows = sc.reqs.filter(r => !f || String(r.th) === f).map(r => `<tr class="clk" tabindex="0" data-act="sasEval" data-n="${r.n}"><td class="code"><b>${r.n}</b>${r.ici ? '<div class="note">critère de base ICI</div>' : ''}</td><td>${esc(r.sujet)}<div class="note">Thème ${r.th}</div></td><td class="num">${r.e ? r.yes + ' / ' + r.q.length : '—'}</td><td>${chip(r.lvl + ' · ' + LV[r.lvl], lvCls(r.lvl))}${r.grave ? ' ' + chip('Constat grave', 'bad') : ''}${r.why.length ? `<div class="note">${esc(r.why.join(' ; '))}</div>` : ''}</td><td>${esc(r.e?.responsable || '—')}<div class="note">${r.e?.date ? dfr(r.e.date) : ''}</div></td></tr>`);
    const irows = Object.entries(sc.I).map(([k, o]) => `<tr><td class="code">${k}</td><td>${esc(SAS_IND[k].lab)}</td><td class="num">${o.num} / ${o.den}</td><td class="num"><b>${P0(o.val)}</b></td><td class="num">${o.seuil == null ? 'à définir' : P0(o.seuil)}${o.prorata != null && o.prorata < 1 ? `<div class="note">au prorata (${Math.round(o.prorata * 100)} % de la période)</div>` : ''}</td><td>${o.val == null ? chip(k === '3.2.1a' && o.nodata ? 'Aucune donnée' : 'Sans objet', k === '3.2.1a' && o.nodata ? 'bad' : '') : o.below ? chip('Sous le seuil', 'bad') : chip('Atteint', 'ok')}</td></tr>`);
    return phead('Projet de norme RA cacao v0.2 · module SSRTE (CLMRS) · obligatoire chez GEC-CI', 'Les 30 exigences du système de suivi et de remédiation du travail des enfants', 'Chaque exigence est notée de 1 (pas en place) à 5 (exemplaire) à partir d’une liste de contrôle. Un indicateur sous son seuil plafonne l’exigence au niveau 2. Un constat grave la ramène au niveau 1 et plafonne le niveau global à 2. Le niveau global est la moyenne des sept thèmes, arrondie vers le bas, et ne dépasse jamais d’un niveau le thème le plus faible.', 'cas',
      `${chip('Niveau global ' + sc.niveau + ' · ' + LV[sc.niveau], lvCls(sc.niveau))}${chip('Score ' + nf(sc.score, 1) + ' / 5', 'info')}${chip((30 - sc.nonEval.length) + ' / 30 évaluées', sc.nonEval.length ? 'warn' : 'ok')}${sc.graves.length ? chip(sc.graves.length + ' constat(s) grave(s)', 'bad') : ''}${chip('Obligatoire pour tous les groupes GEC-CI', 'gold')}`) + avert +
      `<div class="card read"><b>Choix de GEC-CI :</b> Rainforest Alliance présente ce module comme optionnel. GEC-CI le rend obligatoire dans ses plateformes : les 30 exigences sont évaluées pour chaque groupe, et le tableau de bord signale toute exigence non évaluée ou sous le niveau cible (${sc.cible}). Les listes de contrôle sont celles de GEC-CI ; la liste officielle de l’auditeur n’est pas encore publiée.</div>
      <div class="grid g4" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px">${tiles}</div>
      <div class="card"><h2>Indicateurs des critères de base <span class="sub">calculés sur les registres · seuils provisoires</span></h2>${tableHTML(['Code', 'Indicateur', { l: 'Effectif', num: 1 }, { l: 'Valeur', num: 1 }, { l: 'Seuil', num: 1 }, 'État'], irows)}<p class="note">Sources : registre des ménages et visites (3.2.1), fiches « évaluer et traiter » de type travail des enfants avec leurs dates de suivi 1 et 2, et page « SSRTE · suivi des cas » pour la sensibilisation, le soutien et le soutien continu.</p></div>
      <div class="toolbar"><h2 style="margin:0;font-size:17px">Auto-évaluation des 30 exigences ${f ? '<span class="note">· thème ' + f + '</span>' : ''}</h2><span class="sp"></span>${exportBtn('clmrs_eval')}</div>` +
      tableHTML(['N°', 'Sujet', { l: 'Points', num: 1 }, 'Niveau', 'Responsable · date'], rows);
  };
  function evalForm(r) {
    const e = by(DD('clmrs_eval'), 'n')[r.n] || {}; const rep = e.rep || {};
    return `<p class="note">Thème ${r.th} · ${esc(SAS_THEMES[r.th - 1][1])}${r.ici ? ' · reprend un critère de base ICI' : ''}</p>
    <div class="card read" style="background:var(--surface2)"><b>Texte du projet v0.2</b><p style="margin:6px 0 0">${esc(r.txt)}</p></div>
    <h3>Liste de contrôle GEC-CI</h3><div class="list">${r.q.map((q, i) => `<label class="chk"><input type="checkbox" id="se-q${i}" ${rep[i] ? 'checked' : ''}> ${esc(q)}</label>`).join('')}</div>
    ${r.grave ? `<label class="chk" style="margin-top:10px;color:var(--bad)"><input type="checkbox" id="se-grave" ${e.grave ? 'checked' : ''}> Constat grave relevé : ${esc(r.grave)}</label>` : ''}
    <div class="form" style="margin-top:10px"><label class="wide">Preuves (documents, registres, photos)<textarea class="inp" id="se-preuves" rows="3">${esc(e.preuves || '')}</textarea></label>
    <label class="wide">Commentaire et actions prévues<textarea class="inp" id="se-com" rows="3">${esc(e.commentaire || '')}</textarea></label>
    <label>Responsable<input class="inp" id="se-resp" value="${esc(e.responsable || '')}"></label><label>Date d’évaluation<input class="inp" type="date" id="se-date" value="${e.date || todayISO}"></label></div>`;
  }

  /* ---------------- page : ménages et visites ---------------- */
  PAGES.ssrtereg = (d) => {
    const men = DD('clmrs_menages'), vis = DD('clmrs_visites'); const p = PRM(); const since = addMonths(todayISO, -p.clmrs.periodeMois);
    const last = (m, t) => vis.filter(v => v.menage === m.id && v.type === t).map(v => v.date).sort().pop();
    const mrows = men.map(m => { const s = last(m, 'Suivi du ménage'), u = last(m, 'Visite inopinée');
      return `<tr class="clk" tabindex="0" data-act="sasMen" data-id="${m.id}"><td class="code">${m.id}</td><td>${m.producteur ? pname(d, m.producteur) : '—'}<div class="note">${esc(m.village || '')}</div></td><td class="num">${m.enfants5_17 ?? '—'}<div class="note">${m.filles ?? 0} F · ${m.garcons ?? 0} G</div></td><td>${m.risque ? chip(esc(m.risque), m.risque === 'Élevé' ? 'bad' : m.risque === 'Moyen' ? 'warn' : 'ok') : '—'}</td><td>${s ? (s >= since ? chip(dfr(s), 'ok') : chip(dfr(s), 'bad')) : chip('Aucune', 'bad')}</td><td>${u ? (u >= since ? chip(dfr(u), 'ok') : chip(dfr(u), 'bad')) : chip('Aucune', 'warn')}</td><td>${m.cible === false ? chip('Non ciblé', '') : chip(esc(m.statut || 'Ciblé'), 'info')}</td></tr>`; });
    const vrows = vis.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 200).map(v => `<tr class="clk" tabindex="0" data-act="sasVis" data-id="${v.id}"><td class="code">${v.id}</td><td>${dfr(v.date)}</td><td>${esc(v.type)}</td><td class="code">${esc(v.menage)}</td><td>${esc(v.agent || '—')}</td><td class="num">${v.enfantsVus ?? '—'}</td><td>${v.teIdentifie ? chip('Travail des enfants', 'bad') : chip('Non', 'ok')}</td><td class="num">${v.duree ? v.duree + ' min' : '—'}</td><td>${v.lat && v.lon ? 'oui' : chip('GPS absent', 'warn')}</td></tr>`);
    const q = sasQualite(); const qrows = q.map(x => `<tr><td>${chip(x[0] === 'bad' ? 'Bloquant' : 'À vérifier', x[0])}</td><td class="code">${x[1]}</td><td>${esc(x[2])}</td></tr>`);
    const I = sasInd()['3.2.1a'];
    return phead('Projet de norme RA cacao v0.2 · SSRTE 2.1.1 à 2.1.6 · 3.2.1 · 3.2.2', 'Registre des ménages ciblés, visites et crédibilité des données', `Chaque ménage ciblé reçoit une visite de suivi en personne et une visite inopinée au moins une fois tous les ${p.clmrs.periodeMois} mois. La visite de suivi comprend un entretien avec chaque enfant de ${p.clmrs.ageMin} à ${p.clmrs.ageMax} ans présent. Le registre des ménages est aligné sur le registre des membres du groupe. Aucun nom d’enfant n’est saisi.`, 'producteurs',
      `${chip(men.length + ' ménage(s)', 'info')}${chip('3.2.1 : ' + P0(I.val), I.below || I.nodata ? 'bad' : 'ok')}${chip(vis.length + ' visite(s)', 'info')}${chip(q.length + ' contrôle(s) à traiter', q.some(x => x[0] === 'bad') ? 'bad' : q.length ? 'warn' : 'ok')}`) + avert +
      `<div class="toolbar"><h2 style="margin:0;font-size:17px">Registre des ménages ciblés <span class="note">2.1.5</span></h2><span class="sp"></span>${exportBtn('clmrs_menages')}<button class="btn" data-act="sasMenSync" ${canWrite() ? '' : 'disabled'}>Ajouter les membres actifs absents</button><button class="btn primary" data-act="sasMen" ${canWrite() ? '' : 'disabled'}>+ Ménage</button></div>` +
      tableHTML(['N°', 'Exploitant · village', { l: 'Enfants 5 à 17 ans', num: 1 }, 'Risque', 'Dernière visite de suivi', 'Dernière visite inopinée', 'Statut'], mrows, { empty: 'Aucun ménage. Le bouton « Ajouter les membres actifs absents » crée un ménage par membre actif du registre.' }) +
      `<div class="toolbar"><h2 style="margin:0;font-size:17px">Visites <span class="note">2.1.1 · 200 dernières</span></h2><span class="sp"></span>${exportBtn('clmrs_visites')}<button class="btn primary" data-act="sasVis" ${canWrite() && men.length ? '' : 'disabled'}>+ Visite</button></div>` +
      tableHTML(['N°', 'Date', 'Type', 'Ménage', 'Agent', { l: 'Enfants vus', num: 1 }, 'Résultat', { l: 'Durée', num: 1 }, 'GPS'], vrows, { empty: 'Aucune visite enregistrée.' }) +
      `<div class="card"><h2>Contrôles automatiques de crédibilité <span class="sub">2.1.3 · 2.1.5 · 2.1.6</span></h2>${tableHTML(['Gravité', 'Exigence', 'Constat'], qrows, { empty: 'Aucun problème détecté.' })}<p class="note">Limites GPS, durée minimale et nombre maximal de visites par agent et par jour se règlent dans les paramètres. Documentez chaque correction dans le commentaire de l’exigence 2.1.3.</p></div>`;
  };
  function menForm(m) {
    m = m || { cible: true, statut: 'Ciblé', risque: 'Moyen' }; const P = S.data.producteurs || [];
    return `<div class="form"><label class="wide">Exploitant (registre des membres)<select class="inp" id="sm-prod"><option value="">—</option>${P.map(p => `<option value="${p.id}" ${m.producteur === p.id ? 'selected' : ''}>${p.id} · ${esc(p.nom || '')} ${esc(p.prenoms || '')}</option>`).join('')}</select></label>
    <label>Village<input class="inp" id="sm-vil" value="${esc(m.village || '')}"></label><label>Niveau de risque (1.1.12)${selH('sm-risk', ['Faible', 'Moyen', 'Élevé'], m.risque)}</label>
    <label>Filles de ${PRM().clmrs.ageMin} à ${PRM().clmrs.ageMax} ans<input class="inp" type="number" min="0" id="sm-f" value="${m.filles ?? ''}"></label><label>Garçons de ${PRM().clmrs.ageMin} à ${PRM().clmrs.ageMax} ans<input class="inp" type="number" min="0" id="sm-g" value="${m.garcons ?? ''}"></label>
    <label>Statut${selH('sm-st', ['Ciblé', 'Sorti du champ'], m.statut || 'Ciblé')}</label><label class="chk"><input type="checkbox" id="sm-cib" ${m.cible !== false ? 'checked' : ''}> Ménage ciblé par le SSRTE</label></div><p class="note">Aucun nom d’enfant : seulement des effectifs par sexe.</p>`;
  }
  function visForm(v) {
    v = v || { date: todayISO, type: 'Suivi du ménage' };
    return `<div class="form"><label>Date<input class="inp" type="date" id="sv-date" value="${v.date}"></label><label>Type${selH('sv-type', ['Suivi du ménage', 'Visite inopinée', 'Visite de suivi de cas', 'Sensibilisation du ménage'], v.type)}</label>
    <label class="wide">Ménage<select class="inp" id="sv-men">${DD('clmrs_menages').map(m => `<option value="${m.id}" ${v.menage === m.id ? 'selected' : ''}>${m.id} · ${esc(m.village || '')} ${m.producteur ? '· ' + esc(m.producteur) : ''}</option>`).join('')}</select></label>
    <label>Agent (identifiant)<input class="inp" id="sv-agent" value="${esc(v.agent || '')}" list="sv-agents"><datalist id="sv-agents">${DD('clmrs_personnel').map(a => `<option value="${esc(a.code || a.id)}">`).join('')}</datalist></label><label>Durée (minutes)<input class="inp" type="number" min="0" id="sv-duree" value="${v.duree ?? ''}"></label>
    <label>Enfants de 5 à 17 ans interrogés<input class="inp" type="number" min="0" id="sv-vus" value="${v.enfantsVus ?? ''}"></label><label class="chk"><input type="checkbox" id="sv-te" ${v.teIdentifie ? 'checked' : ''}> Travail des enfants identifié</label>
    <label>Latitude<input class="inp" id="sv-lat" value="${v.lat ?? ''}" placeholder="5.812345"></label><label>Longitude<input class="inp" id="sv-lon" value="${v.lon ?? ''}" placeholder="-6.612345"></label>
    <label class="wide">Observations<textarea class="inp" id="sv-obs" rows="2">${esc(v.obs || '')}</textarea></label></div><p class="note">Si un travail des enfants est identifié, ouvrez aussi une fiche dans « Évaluer et traiter » : c’est elle qui porte le cas et ses visites de suivi.</p>`;
  }

  /* ---------------- page : suivi des cas (3.2.3 à 3.3.4) ---------------- */
  PAGES.ssrtecas = () => {
    const cas = DD('cas').filter(k => k.type === 'Travail des enfants'); const SU = by(DD('clmrs_suivi'), 'cas'); const p = PRM().clmrs;
    const rows = cas.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).map(k => { const s = SU[k.id] || {};
      const sens = s.sensibDate ? (daysBetween(k.date, s.sensibDate) <= p.delaiSensibJours ? chip(dfr(s.sensibDate), 'ok') : chip(dfr(s.sensibDate) + ' (hors délai)', 'warn')) : (daysBetween(k.date, todayISO) > p.delaiSensibJours ? chip('En retard', 'bad') : chip('À faire', 'warn'));
      const sout = s.soutienDate ? (daysBetween(k.date, s.soutienDate) <= p.delaiSoutienMois * 30.44 ? chip(dfr(s.soutienDate), 'ok') : chip(dfr(s.soutienDate) + ' (hors délai)', 'warn')) : (daysBetween(k.date, todayISO) > p.delaiSoutienMois * 30.44 ? chip('En retard', 'bad') : chip('À faire', 'warn'));
      const doc = [s.voie ? 'voie' : '', s.causes ? 'causes' : ''].filter(Boolean);
      return `<tr class="clk" tabindex="0" data-act="sasCas" data-id="${k.id}"><td class="code">${k.id}</td><td>${dfr(k.date)}<div class="note">${esc(k.village || '')}</div></td><td>${doc.length === 2 ? chip('Documenté', 'ok') : chip('Voie ou causes manquantes', 'warn')}</td><td>${sens}</td><td>${sout}</td><td>${k.visite1 ? dfr(k.visite1) : '—'} · ${k.visite2 ? dfr(k.visite2) : '—'}</td><td>${s.encoreTE1 ? (s.soutienContinu ? chip('Soutien continu', 'ok') : chip('Soutien continu manquant', 'bad')) : '—'}${s.encoreTE2 ? (s.revision ? ' ' + chip('Révisé', 'ok') : ' ' + chip('Révision 3.3.4 à faire', 'bad')) : ''}</td><td>${chip(esc(k.statut), k.statut === 'Clos' ? 'ok' : 'info')}</td></tr>`; });
    return phead('Projet de norme RA cacao v0.2 · SSRTE 3.2.3 à 3.3.4', 'Suivi de chaque cas de travail des enfants', `Les cas restent ouverts dans « Évaluer et traiter ». Cette page ajoute ce que demande le module : voie d’orientation et causes profondes, sensibilisation du ménage dans les ${p.delaiSensibJours} jours, soutien dans les ${p.delaiSoutienMois} mois, visites de suivi tous les ${p.suiviMinMois} à ${p.suiviMaxMois} mois, soutien continu et révision si le travail persiste. Un enfant sort du suivi après deux visites consécutives sans travail des enfants.`, 'cas',
      `${chip(cas.length + ' cas de travail des enfants', 'info')}${chip(cas.filter(k => !SU[k.id]?.sensibDate && daysBetween(k.date, todayISO) > p.delaiSensibJours).length + ' sensibilisation(s) en retard', 'warn')}`) + avert +
      `<div class="toolbar"><h2 style="margin:0;font-size:17px">Cas</h2><span class="sp"></span>${exportBtn('clmrs_suivi')}<button class="btn" data-go="cas">Ouvrir « Évaluer et traiter »</button></div>` +
      tableHTML(['Cas', 'Identifié le', '3.2.3', 'Sensibilisation 3.3.1', 'Soutien 3.3.1', 'Suivi 1 · suivi 2 (3.3.2)', '3.3.3 · 3.3.4', 'Statut'], rows, { empty: 'Aucun cas de travail des enfants dans « Évaluer et traiter ».' });
  };
  function casSuiviForm(k) {
    const s = by(DD('clmrs_suivi'), 'cas')[k.id] || {};
    return `<p class="note">Cas ${k.id} identifié le ${dfr(k.date)} · ${esc(k.village || '')} · ${k.age ?? '—'} ans · ${esc(k.sexe || '')}</p><div class="form">
    <label class="wide">Voie d’orientation appliquée (arbre de décision 1.1.3)<input class="inp" id="sc-voie" value="${esc(s.voie || '')}" placeholder="ex. centre social, inspection du travail, école"></label>
    <label class="wide">Causes profondes identifiées<textarea class="inp" id="sc-causes" rows="2">${esc(s.causes || '')}</textarea></label>
    <label>Sensibilisation du ménage le<input class="inp" type="date" id="sc-sens" value="${s.sensibDate || ''}"></label><label>Soutien additionnel fourni le<input class="inp" type="date" id="sc-sout" value="${s.soutienDate || ''}"></label>
    <label class="wide">Nature du soutien et bénéficiaire (enfant ou ménage)<input class="inp" id="sc-nat" value="${esc(s.soutien || '')}" placeholder="ex. kit scolaire, extrait de naissance, classe passerelle"></label>
    <label class="chk wide"><input type="checkbox" id="sc-dom" ${s.dommages ? 'checked' : ''}> Soutien pour réparer les dommages déjà causés</label>
    <label class="chk wide"><input type="checkbox" id="sc-te1" ${s.encoreTE1 ? 'checked' : ''}> Encore en situation de travail des enfants à la visite de suivi 1</label>
    <label class="chk wide"><input type="checkbox" id="sc-cont" ${s.soutienContinu ? 'checked' : ''}> Soutien continu apporté après la visite (3.3.3)</label>
    <label class="chk wide"><input type="checkbox" id="sc-te2" ${s.encoreTE2 ? 'checked' : ''}> Encore en situation de travail des enfants à la visite de suivi 2</label>
    <label class="chk wide"><input type="checkbox" id="sc-rev" ${s.revision ? 'checked' : ''}> Révision supplémentaire du soutien faite (3.3.4)</label></div>
    <p class="note">Les dates des visites de suivi 1 et 2 se saisissent dans la fiche du cas (« Évaluer et traiter »).</p>`;
  }

  /* ---------------- page : personnel et parties prenantes ---------------- */
  PAGES.ssrteeq = () => {
    const pe = DD('clmrs_personnel'), ac = DD('clmrs_acteurs'); const yAgo = addMonths(todayISO, -12);
    const prow = pe.map(a => { const pb = []; if (!a.salaireOk) pb.push('salaire minimum non confirmé'); if (!a.formation || a.formation < yAgo) pb.push('formation à jour'); if (!a.observation || a.observation < yAgo) pb.push('observation terrain'); if (!a.evaluation || a.evaluation < yAgo) pb.push('évaluation annuelle'); if (!a.conflits) pb.push('déclaration de conflits d’intérêts');
      return `<tr class="clk" tabindex="0" data-act="sasPers" data-id="${a.id}"><td class="code">${esc(a.code || a.id)}</td><td>${esc(a.fonction || '—')}</td><td>${a.formation ? dfr(a.formation) : '—'}</td><td>${a.observation ? dfr(a.observation) : '—'}</td><td>${a.evaluation ? dfr(a.evaluation) : '—'}</td><td>${pb.length ? chip('Manque : ' + pb.join(', '), 'warn') : chip('À jour', 'ok')}</td></tr>`; });
    const arow = ac.map(a => `<tr class="clk" tabindex="0" data-act="sasAct" data-id="${a.id}"><td>${esc(a.nom)}</td><td>${esc(a.type || '—')}</td><td>${esc(a.role || '—')}</td><td>${a.contact ? dfr(a.contact) : '—'}</td><td>${a.orientation ? chip('Voie d’orientation', 'ok') : ''}</td></tr>`);
    return phead('Projet de norme RA cacao v0.2 · SSRTE 1.1.2 · 1.1.5 · 1.1.6 · 1.1.11', 'Personnel du SSRTE et parties prenantes', 'Chaque agent est payé au moins au salaire minimum légal, formé avant le terrain, observé et évalué chaque année, et signe une déclaration de conflits d’intérêts. Les parties prenantes locales et publiques sont cartographiées pour la prévention et les voies d’orientation.', 'formation', chip(pe.length + ' agent(s)', 'info') + chip(ac.length + ' partie(s) prenante(s)', 'info')) + avert +
      `<div class="toolbar"><h2 style="margin:0;font-size:17px">Personnel du SSRTE</h2><span class="sp"></span>${exportBtn('clmrs_personnel')}<button class="btn primary" data-act="sasPers" ${canWrite() ? '' : 'disabled'}>+ Agent</button></div>` +
      tableHTML(['Identifiant', 'Fonction', 'Formation', 'Observation terrain', 'Évaluation', 'État'], prow, { empty: 'Aucun agent enregistré.' }) +
      `<div class="toolbar"><h2 style="margin:0;font-size:17px">Parties prenantes</h2><span class="sp"></span>${exportBtn('clmrs_acteurs')}<button class="btn primary" data-act="sasAct" ${canWrite() ? '' : 'disabled'}>+ Partie prenante</button></div>` +
      tableHTML(['Nom', 'Type', 'Rôle possible', 'Dernier contact', ''], arow, { empty: 'Aucune partie prenante enregistrée (ex. centre social, inspection du travail, école, chef de village).' });
  };
  function persForm(a) { a = a || {};
    return `<div class="form"><label>Identifiant de l’agent<input class="inp" id="sp-code" value="${esc(a.code || '')}" placeholder="AG-01"></label><label>Fonction<input class="inp" id="sp-fct" value="${esc(a.fonction || '')}" placeholder="Agent de suivi communautaire"></label>
    <label>Dernière formation SSRTE et sauvegarde de l’enfant<input class="inp" type="date" id="sp-form" value="${a.formation || ''}"></label><label>Dernière observation sur le terrain<input class="inp" type="date" id="sp-obs" value="${a.observation || ''}"></label>
    <label>Dernière évaluation des compétences<input class="inp" type="date" id="sp-eval" value="${a.evaluation || ''}"></label><label>Villages ou ménages à éviter (liens personnels)<input class="inp" id="sp-liens" value="${esc(a.liens || '')}"></label>
    <label class="chk wide"><input type="checkbox" id="sp-sal" ${a.salaireOk ? 'checked' : ''}> Rémunération au moins égale au salaire minimum légal (bulletin vérifié)</label>
    <label class="chk wide"><input type="checkbox" id="sp-res" ${a.ressources ? 'checked' : ''}> Ressources fournies : internet, transport et casque, carburant, matériel de sensibilisation</label>
    <label class="chk wide"><input type="checkbox" id="sp-ci" ${a.conflits ? 'checked' : ''}> Déclaration de conflits d’intérêts signée</label></div><p class="note">Le nom complet et le salaire restent dans le dossier du personnel, pas ici.</p>`; }
  function actForm(a) { a = a || {};
    return `<div class="form"><label class="wide">Nom<input class="inp" id="sa-nom" value="${esc(a.nom || '')}"></label><label>Type${selH('sa-type', ['Service public', 'École', 'Centre social', 'Autorité locale', 'ONG ou association', 'Acheteur ou exportateur', 'Autre'], a.type)}</label>
    <label>Dernier contact<input class="inp" type="date" id="sa-date" value="${a.contact || ''}"></label><label class="wide">Rôle possible (prévention, atténuation, résolution)<input class="inp" id="sa-role" value="${esc(a.role || '')}"></label>
    <label class="chk wide"><input type="checkbox" id="sa-or" ${a.orientation ? 'checked' : ''}> Voie d’orientation confirmée pour les enfants identifiés</label></div>`; }

  /* ---------------- page : ombrage et géolocalisation ---------------- */
  PAGES.sasterrain = (d) => {
    const T = sasTerrain(); const p = T.p; const f = S.filters.sasf || 'toutes';
    const list = T.rows.filter(r => f === 'toutes' || (f === 'omb' && !r.ombOk) || (f === 'geo' && !r.geoOk));
    const rows = list.map(r => `<tr class="clk" tabindex="0" data-act="sasInv" data-pa="${r.pa.id}"><td class="code">${r.pa.id}</td><td>${pname(d, r.pa.producteur)}</td><td class="num">${nf(r.pa.surface, 2)}</td><td>${r.geoOk ? chip('Conforme', 'ok') : chip(esc(r.geo.join(' ; ')), 'bad')}</td><td class="num">${r.dens == null ? '—' : nf(r.dens, 1)}</td><td class="num">${r.nEsp ?? '—'}${r.nLoc != null ? `<div class="note">${r.nLoc} locale(s)</div>` : ''}</td><td>${r.ombOk ? chip('Objectif atteint', 'ok') : chip(esc(r.omb.join(' ; ')), 'warn')}</td><td>${r.iv ? dfr(r.iv.date) : '—'}</td></tr>`);
    return phead('Projet de norme RA cacao v0.2 · environnement et géodonnées', 'Arbres d’ombrage et géolocalisation des parcelles', `Ombrage : au moins ${p.ombrage.minArbresHa} arbres par hectare, de ${p.ombrage.minEspeces} espèces dont au moins ${p.ombrage.minLocales} locale(s), à atteindre au ${p.ombrage.echeance.toLowerCase()}. Géolocalisation : un point GPS pour toutes les parcelles et un polygone à partir de ${p.geo.seuilPolygoneHa} ha, au ${p.geo.echeance.toLowerCase()}. Les parcelles exclues ne sont pas comptées.`, 'parcelles',
      `${chip(`${T.geoOk} / ${T.n} parcelles géolocalisées`, T.geoOk < T.n ? 'bad' : 'ok')}${chip(`${T.ombOk} / ${T.n} à l’objectif d’ombrage`, T.ombOk < T.n ? 'warn' : 'ok')}${echeance(p.geo.dateEcheance, 'Échéance géolocalisation')}${echeance(p.ombrage.dateEcheance, 'Échéance ombrage')}`) + avert +
      `<div class="toolbar"><div class="pill-sel">${[['toutes', 'Toutes'], ['geo', 'Géolocalisation à corriger'], ['omb', 'Ombrage sous l’objectif']].map(([v, l]) => `<button data-act="setf" data-f="sasf" data-v="${v}" aria-pressed="${f === v}">${l}</button>`).join('')}</div><span class="sp"></span>${exportBtn('ombrage_inv')}<button class="btn" data-go="parcelles">Corriger GPS et polygones</button></div>` +
      tableHTML(['Parcelle', 'Membre', { l: 'ha', num: 1 }, 'Géolocalisation', { l: 'Arbres / ha', num: 1 }, { l: 'Espèces', num: 1 }, 'Ombrage', 'Dernier inventaire'], rows, { empty: (S.data.parcelles || []).length ? 'Aucune parcelle dans ce filtre.' : 'Enregistrez d’abord des parcelles.' }) +
      `<p class="note">Cliquez sur une parcelle pour saisir un inventaire d’ombrage (nombre d’arbres par espèce et espèce locale ou non). Sans inventaire, la densité saisie dans la fiche parcelle est reprise, mais les espèces restent à inventorier. Le statut « locale » est déclaré par l’inventaire ; la liste officielle des espèces reconnues n’est pas encore publiée.</p>`;
  };
  const ESP = ['Fraké (Terminalia superba)', 'Framiré (Terminalia ivorensis)', 'Akpi (Ricinodendron heudelotii)', 'Fromager (Ceiba pentandra)', 'Iroko (Milicia excelsa)', 'Petit cola (Garcinia kola)', 'Avocatier', 'Oranger', 'Manguier', 'Cocotier', 'Kolatier'];
  function invForm(pa, iv) {
    iv = iv || { date: todayISO, especes: [] }; const es = (iv.especes || []).concat(Array(Math.max(0, 8 - (iv.especes || []).length)).fill({}));
    return `<p class="note">Parcelle ${pa.id} · ${nf(pa.surface, 2)} ha</p><div class="form"><label>Date de l’inventaire<input class="inp" type="date" id="oi-date" value="${iv.date}"></label><label>Inventorié par<input class="inp" id="oi-par" value="${esc(iv.par || '')}"></label></div>
    <datalist id="oi-esp">${ESP.map(e => `<option value="${esc(e)}">`).join('')}</datalist>
    <div class="tw"><table class="t"><thead><tr><th>Espèce</th><th class="num">Nombre d’arbres</th><th>Locale</th></tr></thead><tbody>${es.map((e, i) => `<tr><td><input class="inp" id="oi-n${i}" list="oi-esp" value="${esc(e.nom || '')}"></td><td><input class="inp" type="number" min="0" id="oi-c${i}" value="${e.nombre ?? ''}" style="max-width:110px"></td><td><input type="checkbox" id="oi-l${i}" ${e.locale ? 'checked' : ''} aria-label="Espèce locale"></td></tr>`).join('')}</tbody></table></div>
    <p class="note">Ne comptez que les arbres d’ombrage établis dans la parcelle. Les noms proposés sont des exemples à confirmer.</p>`;
  }

  /* ---------------- page : paramètres ---------------- */
  PAGES.sasparam = () => {
    const p = PRM(); const n = (id, v, step = 1) => `<input class="inp" type="number" step="${step}" id="${id}" value="${v ?? ''}">`;
    return phead('Projet de norme RA cacao v0.2 · paramètres', 'Seuils et délais du projet de norme', 'Les valeurs proposées sont celles du projet v0.2 publié en décembre 2026. Modifiez-les ici quand Rainforest Alliance publiera la version définitive : tous les calculs suivent. Laisser un seuil vide le rend « à définir ».', 'parcours', chip('Version de référence : projet v0.2', 'gold')) +
      `<div class="card"><h2>SSRTE (CLMRS)</h2><div class="form">
      <label>Niveau cible GEC-CI par exigence (1 à 5)${n('pp-cible', p.niveauCible)}</label><label>Période de suivi et de visite inopinée (mois)${n('pp-per', p.clmrs.periodeMois)}</label>
      ${Object.keys(SAS_IND).map(k => `<label>Seuil ${k} (%)${n('pp-i-' + k.replace('.', '_').replace('.', '_'), p.ind[k], .1)}</label>`).join('')}
      <label>Sensibilisation du ménage (jours)${n('pp-sens', p.clmrs.delaiSensibJours)}</label><label>Soutien additionnel (mois)${n('pp-sout', p.clmrs.delaiSoutienMois)}</label>
      <label>Intervalle de suivi minimum (mois)${n('pp-smin', p.clmrs.suiviMinMois)}</label><label>Intervalle de suivi maximum (mois)${n('pp-smax', p.clmrs.suiviMaxMois)}</label>
      <label>Âge minimum interrogé${n('pp-amin', p.clmrs.ageMin)}</label><label>Âge maximum interrogé${n('pp-amax', p.clmrs.ageMax)}</label>
      <label>Conservation des registres (ans)${n('pp-cons', p.clmrs.conservationAns)}</label><label>Début des données du système<input class="inp" type="date" id="pp-deb" value="${p.clmrs.debutDonnees || ''}"></label>
      <label>Visites maximum par agent et par jour (GEC-CI)${n('pp-vmax', p.clmrs.visitesMaxJour)}</label><label>Durée minimum crédible d’une visite (min, GEC-CI)${n('pp-dmin', p.clmrs.dureeMinMinutes)}</label>
      <label>Latitude minimum${n('pp-la1', p.bbox.latMin, .01)}</label><label>Latitude maximum${n('pp-la2', p.bbox.latMax, .01)}</label><label>Longitude minimum${n('pp-lo1', p.bbox.lonMin, .01)}</label><label>Longitude maximum${n('pp-lo2', p.bbox.lonMax, .01)}</label></div>
      <p class="note">Les deux valeurs marquées GEC-CI sont des réglages internes de contrôle de crédibilité : le projet n’en fixe pas. Les limites GPS par défaut couvrent la Côte d’Ivoire.</p></div>
      <div class="card"><h2>Arbres d’ombrage</h2><div class="form"><label>Arbres par hectare minimum${n('pp-oha', p.ombrage.minArbresHa)}</label><label>Nombre d’espèces minimum${n('pp-oesp', p.ombrage.minEspeces)}</label><label>Espèces locales minimum${n('pp-oloc', p.ombrage.minLocales)}</label>
      <label>Échéance (libellé)<input class="inp" id="pp-oech" value="${esc(p.ombrage.echeance)}"></label><label>Date de cette échéance pour le groupe<input class="inp" type="date" id="pp-odate" value="${p.ombrage.dateEcheance || ''}"></label></div><p class="note">Le projet dit « 3 espèces dont des espèces locales » sans fixer de nombre : le minimum de 1 espèce locale est un choix GEC-CI à confirmer.</p></div>
      <div class="card"><h2>Géolocalisation</h2><div class="form"><label>Polygone à partir de (ha)${n('pp-gha', p.geo.seuilPolygoneHa, .01)}</label><label>Décimales GPS minimum${n('pp-gdec', p.geo.decimales)}</label>
      <label>Échéance (libellé)<input class="inp" id="pp-gech" value="${esc(p.geo.echeance)}"></label><label>Date de cette échéance pour le groupe<input class="inp" type="date" id="pp-gdate" value="${p.geo.dateEcheance || ''}"></label></div></div>
      <div class="toolbar"><button class="btn" data-act="sasParamReset" ${canWrite() ? '' : 'disabled'}>Revenir aux valeurs du projet v0.2</button><span class="sp"></span><button class="btn primary" data-act="sasParamSave" ${canWrite() ? '' : 'disabled'}>Enregistrer les paramètres</button></div>`;
  };

  /* ---------------- actions ---------------- */
  const num = (id) => { const v = val(id); return v === '' ? null : +v; };
  Object.assign(ACT, {
    sasEval: (el) => { const r = SAS_CL.find(x => x.n === el.dataset.n); S.editing = r; drawer(`${r.n} · ${r.sujet}`, evalForm(r), 'sasEvalSave'); },
    sasEvalSave: async () => { const r = S.editing; const rep = {}; r.q.forEach((_, i) => { if (chk('se-q' + i)) rep[i] = true; });
      if (await put('clmrs_eval', { id: 'CL-' + r.n.replace(/\./g, '_'), n: r.n, rep, grave: r.grave ? chk('se-grave') : false, preuves: val('se-preuves'), commentaire: val('se-com'), responsable: val('se-resp'), date: val('se-date') || todayISO })) { closeDrawer(); toast('Exigence ' + r.n + ' enregistrée.'); } },
    sasMen: (el) => { const m = el.dataset.id ? DD('clmrs_menages').find(x => x.id === el.dataset.id) : null; S.editing = m; drawer(m ? 'Ménage ' + m.id : 'Nouveau ménage ciblé', menForm(m), 'sasMenSave'); },
    sasMenSave: async () => { const ed = S.editing; const f = +val('sm-f') || 0, g = +val('sm-g') || 0;
      const o = { ...(ed || {}), id: ed?.id || nextId('clmrs_menages', 'MEN'), producteur: val('sm-prod'), village: val('sm-vil'), risque: val('sm-risk'), filles: f, garcons: g, enfants5_17: f + g, statut: val('sm-st'), cible: chk('sm-cib'), maj: todayISO };
      if (await put('clmrs_menages', o)) { closeDrawer(); toast('Ménage ' + o.id + ' enregistré.'); } },
    sasMenSync: async () => { const have = new Set(DD('clmrs_menages').map(m => m.producteur)); const P = (S.data.producteurs || []).filter(p => !have.has(p.id) && !/exclu|sorti|inactif/i.test(p.statut || ''));
      if (!P.length) return toast('Tous les membres actifs ont déjà un ménage dans le registre.');
      let n = Math.max(0, ...DD('clmrs_menages').map(x => +(String(x.id).split('-').pop()) || 0));
      for (const p of P) { n++; await put('clmrs_menages', { id: 'MEN-' + String(n).padStart(4, '0'), producteur: p.id, village: p.village || '', risque: 'Moyen', filles: '', garcons: '', enfants5_17: '', statut: 'Ciblé', cible: true, maj: todayISO }); }
      toast(P.length + ' ménage(s) ajouté(s). Complétez le nombre d’enfants et le niveau de risque.'); },
    sasVis: (el) => { const v = el.dataset.id ? DD('clmrs_visites').find(x => x.id === el.dataset.id) : null; S.editing = v; drawer(v ? 'Visite ' + v.id : 'Nouvelle visite', visForm(v), 'sasVisSave'); },
    sasVisSave: async () => { const ed = S.editing; if (!val('sv-men')) return toast('Choisissez le ménage.', true);
      const o = { ...(ed || {}), id: ed?.id || nextId('clmrs_visites', 'VIS'), date: val('sv-date') || todayISO, type: val('sv-type'), menage: val('sv-men'), agent: val('sv-agent'), duree: num('sv-duree') ?? '', enfantsVus: num('sv-vus') ?? '', teIdentifie: chk('sv-te'), lat: val('sv-lat'), lon: val('sv-lon'), obs: val('sv-obs'), saisi: new Date().toISOString() };
      if (await put('clmrs_visites', o)) { closeDrawer(); toast('Visite ' + o.id + ' enregistrée.' + (o.teIdentifie ? ' Ouvrez aussi la fiche du cas dans « Évaluer et traiter ».' : '')); } },
    sasCas: (el) => { const k = DD('cas').find(x => x.id === el.dataset.id); S.editing = k; drawer('Suivi SSRTE du cas ' + k.id, casSuiviForm(k), 'sasCasSave'); },
    sasCasSave: async () => { const k = S.editing; const cur = by(DD('clmrs_suivi'), 'cas')[k.id] || {};
      const o = { ...cur, id: 'SU-' + safeId(k.id), cas: k.id, voie: val('sc-voie'), causes: val('sc-causes'), sensibDate: val('sc-sens'), soutienDate: val('sc-sout'), soutien: val('sc-nat'), dommages: chk('sc-dom'), encoreTE1: chk('sc-te1'), soutienContinu: chk('sc-cont'), encoreTE2: chk('sc-te2'), revision: chk('sc-rev'), maj: todayISO };
      if (await put('clmrs_suivi', o)) { closeDrawer(); toast('Suivi du cas ' + k.id + ' enregistré.'); } },
    sasPers: (el) => { const a = el.dataset.id ? DD('clmrs_personnel').find(x => x.id === el.dataset.id) : null; S.editing = a; drawer(a ? 'Agent ' + (a.code || a.id) : 'Nouvel agent SSRTE', persForm(a), 'sasPersSave'); },
    sasPersSave: async () => { const ed = S.editing; const o = { ...(ed || {}), id: ed?.id || nextId('clmrs_personnel', 'AGT'), code: val('sp-code'), fonction: val('sp-fct'), formation: val('sp-form'), observation: val('sp-obs'), evaluation: val('sp-eval'), liens: val('sp-liens'), salaireOk: chk('sp-sal'), ressources: chk('sp-res'), conflits: chk('sp-ci') };
      if (await put('clmrs_personnel', o)) { closeDrawer(); toast('Agent enregistré.'); } },
    sasAct: (el) => { const a = el.dataset.id ? DD('clmrs_acteurs').find(x => x.id === el.dataset.id) : null; S.editing = a; drawer(a ? a.nom : 'Nouvelle partie prenante', actForm(a), 'sasActSave'); },
    sasActSave: async () => { const ed = S.editing; if (!val('sa-nom')) return toast('Saisissez le nom.', true); const o = { ...(ed || {}), id: ed?.id || nextId('clmrs_acteurs', 'ACT'), nom: val('sa-nom'), type: val('sa-type'), contact: val('sa-date'), role: val('sa-role'), orientation: chk('sa-or') };
      if (await put('clmrs_acteurs', o)) { closeDrawer(); toast('Partie prenante enregistrée.'); } },
    sasInv: (el) => { const pa = (S.data.parcelles || []).find(x => x.id === el.dataset.pa); const iv = DD('ombrage_inv').filter(i => i.parcelle === pa.id).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]; S.editing = { pa, iv }; drawer('Inventaire d’ombrage · ' + pa.id, invForm(pa, iv), 'sasInvSave'); },
    sasInvSave: async () => { const { pa, iv } = S.editing; const especes = [];
      for (let i = 0; i < 20; i++) { if (!document.getElementById('oi-n' + i)) break; const nom = val('oi-n' + i); if (nom) especes.push({ nom, nombre: +val('oi-c' + i) || 0, locale: chk('oi-l' + i) }); }
      const date = val('oi-date') || todayISO; const same = iv && iv.date === date;
      const o = { id: same ? iv.id : nextId('ombrage_inv', 'OMB'), parcelle: pa.id, date, par: val('oi-par'), especes, total: especes.reduce((s, e) => s + e.nombre, 0) };
      if (await put('ombrage_inv', o)) { closeDrawer(); toast('Inventaire enregistré : ' + o.total + ' arbres, ' + especes.length + ' espèce(s).'); } },
    sasParamSave: async () => { const ind = {}; Object.keys(SAS_IND).forEach(k => { ind[k] = num('pp-i-' + k.replace('.', '_').replace('.', '_')); });
      const v = { niveauCible: Math.min(5, Math.max(1, num('pp-cible') || 3)), ind,
        clmrs: { periodeMois: num('pp-per') || 24, delaiSensibJours: num('pp-sens') ?? 30, delaiSoutienMois: num('pp-sout') ?? 6, suiviMinMois: num('pp-smin') ?? 3, suiviMaxMois: num('pp-smax') ?? 6, ageMin: num('pp-amin') ?? 5, ageMax: num('pp-amax') ?? 17, conservationAns: num('pp-cons') ?? 5, visitesMaxJour: num('pp-vmax') ?? 10, dureeMinMinutes: num('pp-dmin') ?? 10, debutDonnees: val('pp-deb') },
        bbox: { latMin: num('pp-la1') ?? 4.3, latMax: num('pp-la2') ?? 10.8, lonMin: num('pp-lo1') ?? -8.7, lonMax: num('pp-lo2') ?? -2.4 },
        ombrage: { minArbresHa: num('pp-oha') ?? 25, minEspeces: num('pp-oesp') ?? 3, minLocales: num('pp-oloc') ?? 1, echeance: val('pp-oech') || SAS_DEF.ombrage.echeance, dateEcheance: val('pp-odate') },
        geo: { seuilPolygoneHa: num('pp-gha') ?? 4, decimales: num('pp-gdec') ?? 6, echeance: val('pp-gech') || SAS_DEF.geo.echeance, dateEcheance: val('pp-gdate') } };
      await saveCfg({ sas02: v }); toast('Paramètres du projet de norme enregistrés.'); },
    sasParamReset: async () => { await saveCfg({ sas02: null }); toast('Valeurs du projet v0.2 rétablies.'); },
  });
})();
