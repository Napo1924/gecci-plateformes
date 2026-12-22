/* =====================================================================
   Lot 0 · Cabinet GEC-CI ouvert à tous (GEC-CI Pro, décembre 2026)
   Demande d'Emmanuel du 22/12/2026 : le Cabinet GEC-CI est visible par tous les
   membres et mis en avant (première page de chaque session, entrée en tête du menu,
   bandeau sur le tableau de bord) ; la page « IA GECI — Enterprise OS » est réservée
   à l'administrateur (le verrou lui-même est dans la base, table <famille>_modules).
   Sur la plateforme Rainforest Alliance, les modules Fairtrade sont retirés : ils
   restent sur la plateforme Fairtrade, avec leurs données.
   Contenus : uniquement des éléments fournis par GEC-CI (affiches et vidéos de
   sites/c, présentations PDF, coordonnées, conditions commerciales déjà validées).
   Aucun prix n'est inventé : l'accompagnement est chiffré après le diagnostic gratuit.
   Plateforme : __CG_PF__ · type d'application : __CG_TYPE__
   ===================================================================== */
(function () {
  const PF = '__CG_PF__';
  const TYPE = '__CG_TYPE__'; // 'A' : RA, Fairtrade, RSPO, Hévéa ; 'B' : ISO
  const DRAPEAU = 'gecci-cabinet-vu';
  const C = 'sites/c/';
  const e_ = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const REFS = {
    ra: { nom: 'Rainforest Alliance cacao', vid: 'gecci', pres: 'GEC-CI_Rainforest_Alliance_Cacao_Presentation.pdf', img: 'cacao-planteur.jpg' },
    ft: { nom: 'Fairtrade cacao', vid: 'gecci-ft', pres: 'GEC-CI_Fairtrade_Cacao_Presentation.pdf', img: 'cacao-feves.jpg' },
    rspo: { nom: 'RSPO palmier à huile', vid: 'gecci-rspo', pres: '', img: 'palmier-plantation.jpg' },
    hevea: { nom: 'Hévéa', vid: 'gecci-hevea', pres: 'GEC-CI_Hevea_Presentation.pdf', img: 'hevea-saignee.jpg' },
    iso9001: { nom: 'ISO 9001', vid: 'gecci-iso9001', pres: 'GEC-CI_ISO_9001_Presentation.pdf', img: '' },
    iso14001: { nom: 'ISO 14001', vid: 'gecci-iso14001', pres: 'GEC-CI_ISO_14001_Presentation.pdf', img: '' },
    iso45001: { nom: 'ISO 45001', vid: 'gecci-iso45001', pres: 'GEC-CI_ISO_45001_Presentation.pdf', img: '' },
    iso22000: { nom: 'ISO 22000', vid: 'gecci-iso22000', pres: 'GEC-CI_ISO_22000_Presentation.pdf', img: '' },
  };
  const ICI = REFS[PF] || REFS.ra;
  // Vidéos présentes dans sites/c/video (chaque vidéo a son affiche « -poster.jpg »).
  const GENRES = { promo: 'Promotion', explicative: 'Explication', accompagnement: 'Accompagnement', comparatif: 'Comparatif' };
  const VIDEOS = [
    ['gecci', ['promo', 'explicative', 'accompagnement', 'comparatif'], 'Rainforest Alliance cacao'],
    ['gecci-ft', ['promo', 'explicative'], 'Fairtrade cacao'],
    ['gecci-rspo', ['promo', 'explicative'], 'RSPO palmier à huile'],
    ['gecci-hevea', ['promo', 'explicative'], 'Hévéa'],
    ['gecci-iso9001', ['promo', 'explicative', 'accompagnement', 'comparatif'], 'ISO 9001'],
    ['gecci-iso14001', ['promo', 'explicative', 'accompagnement', 'comparatif'], 'ISO 14001'],
    ['gecci-iso45001', ['promo', 'explicative', 'accompagnement', 'comparatif'], 'ISO 45001'],
    ['gecci-iso22000', ['promo', 'explicative', 'accompagnement', 'comparatif'], 'ISO 22000'],
  ].flatMap(([p, gs, ref]) => gs.map(g => ({ src: `${C}video/${p}-${g}.mp4`, affiche: `${C}video/${p}-${g}-poster.jpg`, titre: `${ref} · ${GENRES[g]}`, ici: p === ICI.vid })));
  const PRES = [
    ['GEC-CI_Rainforest_Alliance_Cacao_Presentation.pdf', 'Rainforest Alliance cacao'], ['GEC-CI_Fairtrade_Cacao_Presentation.pdf', 'Fairtrade cacao'],
    ['GEC-CI_Hevea_Presentation.pdf', 'Hévéa'], ['GEC-CI_ISO_9001_Presentation.pdf', 'ISO 9001'], ['GEC-CI_ISO_14001_Presentation.pdf', 'ISO 14001'],
    ['GEC-CI_ISO_45001_Presentation.pdf', 'ISO 45001'], ['GEC-CI_ISO_22000_Presentation.pdf', 'ISO 22000'],
  ];
  const PRESTATIONS = [
    ['Certification agricole', 'Rainforest Alliance (norme 2020 v1.4), Fairtrade cacao, RSPO et hévéa : diagnostic, système de gestion interne, traçabilité, inspections internes, audit blanc et préparation de l’audit de certification.'],
    ['Normes ISO', 'ISO 9001 (qualité), ISO 14001 (environnement), ISO 45001 (santé et sécurité au travail) et ISO 22000 (sécurité des aliments) : mise en place du système de management, documentation, audit interne et préparation à la certification.'],
    ['Audit', 'Audits internes et audits blancs, revue documentaire, entretiens, observations sur le terrain, rapport de constats et plan d’actions correctives.'],
    ['Formation', 'Formations des équipes des coopératives et des entreprises (exigences des normes, inspection interne, travail des enfants, traçabilité) et parcours Lead Auditor ISO.'],
    ['Structuration des coopératives', 'Gouvernance, transparence, registre des membres, procédures et outils de gestion adaptés au terrain ivoirien.'],
    ['Digitalisation', 'Plateformes GEC-CI Pro pour suivre les membres, les parcelles, la traçabilité, les preuves et la conformité de votre structure.'],
  ];
  const PHOTOS = [['gecci/cabinet-bureau-1-s.jpg', 'Le cabinet GEC-CI'], ['gecci/formation-groupe-1.jpg', 'Formation en groupe'], ['gecci/atelier-travail-groupe-s.jpg', 'Atelier de travail'], ['gecci/pdg-terrain-cooperative.jpg', 'Sur le terrain avec une coopérative']];
  const WA = 'https://wa.me/2250555494594?text=' + encodeURIComponent('Bonjour GEC-CI, je souhaite un diagnostic gratuit pour ma structure (plateforme ' + ICI.nom + ').');

  const st = document.createElement('style');
  st.textContent = `.cg{display:grid;gap:16px;max-width:1180px}.cg *{box-sizing:border-box}
.cg-hero{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:18px;align-items:center;border-radius:16px;padding:24px 26px;background:linear-gradient(135deg,#0A1628,#173363);color:#fff}
.cg-hero h1{font-size:26px;line-height:1.2;margin:6px 0 10px;color:#fff}.cg-hero p{margin:6px 0;line-height:1.55;color:#E8EEF5}
.cg-eyebrow{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#D9B23A;font-weight:700}
.cg-hero img{width:100%;border-radius:12px;display:block;aspect-ratio:4/3;object-fit:cover}
.cg-cta{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}.cg-cta a,.cg-cta button{font:inherit;font-weight:600;font-size:14px;padding:10px 16px;border-radius:10px;text-decoration:none;border:0;cursor:pointer}
.cg-wa{background:#1FA855;color:#fff}.cg-or{background:#D9B23A;color:#0A1628}.cg-bl{background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.35)!important}
.cg-card{border:1px solid var(--line,#d7dde6);border-radius:14px;padding:18px 20px;background:var(--surface,#fff)}
.cg-card h2{font-size:18px;margin:0 0 4px}.cg-muted{color:var(--muted,#5b6b7f);font-size:13.5px;margin:2px 0 10px}
.cg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.cg-presta{border-radius:12px;padding:14px;background:var(--surface2,#f5f7fa);border-left:4px solid #D9B23A}.cg-presta b{display:block;margin-bottom:4px}
.cg-vid{border-radius:12px;overflow:hidden;background:#0A1628}.cg-vid video{width:100%;display:block;aspect-ratio:16/9;background:#0A1628}
.cg-vid div{padding:8px 10px;color:#E8EEF5;font-size:13px;font-weight:600}.cg-vid.ici div{color:#D9B23A}
.cg-photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}.cg-photos figure{margin:0}.cg-photos img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px;display:block}
.cg-photos figcaption{font-size:12.5px;color:var(--muted,#5b6b7f);margin-top:4px}
.cg-t{width:100%;border-collapse:collapse;font-size:14px}.cg-t th,.cg-t td{text-align:left;padding:9px 8px;border-bottom:1px solid var(--line2,#e6eaf0);vertical-align:top}
.cg-prix{font-weight:700;white-space:nowrap}.cg-docs{display:flex;flex-wrap:wrap;gap:8px}.cg-docs a{font-size:13.5px;padding:8px 12px;border-radius:999px;background:var(--surface2,#f5f7fa);color:inherit;text-decoration:none;border:1px solid var(--line,#d7dde6)}
.cg-docs a.ici{background:#F3E9C6;border-color:#D9B23A;font-weight:600}
.cg-contact{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}.cg-contact div{font-size:14px;line-height:1.5}
.cg-band{display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap;border-radius:14px;padding:14px 18px;margin:0 0 14px;background:linear-gradient(135deg,#0A1628,#173363);color:#fff}
.cg-band b{color:#D9B23A}.cg-band span{color:#E8EEF5;font-size:14px}.cg-band button{font:inherit;font-weight:600;padding:8px 14px;border-radius:10px;border:0;background:#D9B23A;color:#0A1628;cursor:pointer}
.cg-rail{display:block;width:calc(100% - 20px);margin:10px;padding:10px 12px;border-radius:10px;border:1px solid #D9B23A;background:rgba(217,178,58,.12);color:#F3E9C6;font:inherit;font-size:13px;text-align:left;cursor:pointer}
.cg-rail b{display:block;color:#D9B23A;font-size:13.5px}
@media (max-width:820px){.cg-hero{grid-template-columns:1fr}.cg-hero h1{font-size:22px}}`;
  document.head.appendChild(st);

  function videoHTML(v) {
    return `<div class="cg-vid ${v.ici ? 'ici' : ''}"><video controls preload="none" playsinline poster="${v.affiche}"><source src="${v.src}" type="video/mp4"></video><div>${e_(v.titre)}</div></div>`;
  }
  function cabinetHTML(lots) {
    const vids = VIDEOS.filter(v => v.ici).concat(VIDEOS.filter(v => !v.ici));
    const pres = PRES.slice().sort((a, b) => (b[0] === ICI.pres) - (a[0] === ICI.pres));
    const hero = ICI.img ? C + 'img/' + ICI.img : C + 'img/gecci/cabinet-bureau-1-s.jpg';
    return `<div class="cg">
  <section class="cg-hero"><div><div class="cg-eyebrow">Groupe Expertise Consulting-CI · La satisfaction, notre priorité</div>
    <h1>Votre cabinet de certification, d’audit, de formation et de conseil</h1>
    <p>GEC-CI accompagne les coopératives agricoles et les entreprises de Côte d’Ivoire et d’Afrique jusqu’à la certification : Rainforest Alliance, Fairtrade, RSPO, hévéa, ISO 9001, 14001, 45001 et 22000.</p>
    <p>Nous préparons votre structure sur le terrain, avec vos producteurs et vos équipes. L’organisme certificateur décide : aucune certification n’est garantie, mais rien n’est laissé au hasard.</p>
    <div class="cg-cta"><a class="cg-wa" href="${WA}" target="_blank" rel="noopener">Demander un diagnostic gratuit sur WhatsApp</a><a class="cg-or" href="tel:+2250555494594">Appeler le +225 05 55 49 45 94</a><a class="cg-bl" href="mailto:groupeexpertiseconsulting@gmail.com">Écrire à GEC-CI</a></div></div>
    <img src="${hero}" alt="GEC-CI sur le terrain" loading="lazy"></section>

  <section class="cg-card"><h2>Nos prestations</h2><p class="cg-muted">Une seule équipe, du diagnostic à l’audit de certification.</p>
    <div class="cg-grid">${PRESTATIONS.map(([t, d]) => `<div class="cg-presta"><b>${e_(t)}</b>${e_(d)}</div>`).join('')}</div></section>

  ${lots && lots.length ? `<section class="cg-card"><h2>L’accompagnement GEC-CI en ${lots.length} lots</h2><p class="cg-muted">Chaque lot a son livrable et son indicateur de réussite. Le prix est établi après le diagnostic gratuit, selon la taille de votre structure.</p>
    <table class="cg-t"><thead><tr><th>Lot</th><th>Prestation</th><th>Livrable</th></tr></thead><tbody>${lots.map(r => `<tr><td><b>${e_(r[0])}</b></td><td>${e_(r[1])}</td><td>${e_(r[2])}</td></tr>`).join('')}</tbody></table></section>` : ''}

  <section class="cg-card"><h2>Catalogue et tarifs</h2><p class="cg-muted">Tarifs communiqués par la direction de GEC-CI. Les autres prestations sont chiffrées sur devis.</p>
    <table class="cg-t"><thead><tr><th>Prestation</th><th>Conditions</th><th>Tarif</th></tr></thead><tbody>
      <tr><td><b>Diagnostic de votre structure</b></td><td>Point de départ de tout accompagnement. Hors de Côte d’Ivoire, les modalités de déplacement se discutent avec vous.</td><td class="cg-prix">Gratuit</td></tr>
      <tr><td><b>Formation Lead Auditor PECB, parcours Premium</b><br>ISO 9001, ISO 14001 ou ISO 45001</td><td>Par référentiel et par participant, hors frais PECB. 70 % à l’inscription, 30 % après la remise du coupon d’examen PECB. Formateur : M. SIDIBÉ Abdoulaye.</td><td class="cg-prix">480 000 FCFA</td></tr>
      <tr><td><b>Accompagnement à la certification</b><br>Rainforest Alliance, Fairtrade, RSPO, hévéa, ISO</td><td>Prix calculé après le diagnostic, lot par lot, selon le nombre de membres, de magasins et de villages. Paiement échelonné 30 / 40 / 30.</td><td class="cg-prix">Sur devis</td></tr>
      <tr><td><b>Formations des équipes et audits internes</b></td><td>Programme adapté à votre structure et à votre référentiel.</td><td class="cg-prix">Sur devis</td></tr>
    </tbody></table></section>

  <section class="cg-card"><h2>Nos vidéos et affiches</h2><p class="cg-muted">Touchez une affiche pour lancer la vidéo. Les vidéos de cette plateforme sont en tête.</p>
    <div class="cg-grid">${vids.map(videoHTML).join('')}</div></section>

  <section class="cg-card"><h2>Le cabinet en images</h2><div class="cg-photos">${PHOTOS.map(([f, l]) => `<figure><img src="${C}img/${f}" alt="${e_(l)}" loading="lazy"><figcaption>${e_(l)}</figcaption></figure>`).join('')}</div></section>

  <section class="cg-card"><h2>Présentations à télécharger</h2><div class="cg-docs">${pres.map(([f, l]) => `<a class="${f === ICI.pres ? 'ici' : ''}" href="${C}docs/${f}" target="_blank" rel="noopener">Présentation ${e_(l)} (PDF)</a>`).join('')}<a href="${C}docs/GECI-POL-001_Politique_qualite_impartialite_V1.0.pdf" target="_blank" rel="noopener">Politique qualité et impartialité (PDF)</a></div></section>

  <section class="cg-card"><h2>Nous contacter</h2><div class="cg-contact">
    <div><b>Téléphone et WhatsApp</b><br>+225 05 55 49 45 94<br>+225 07 57 88 13 49<br>+225 01 71 24 84 11</div>
    <div><b>E-mail</b><br>groupeexpertiseconsulting@gmail.com<br>dg.gecci@gmail.com</div>
    <div><b>Adresse</b><br>Rue Hermankono, Quartier Divo<br>BP 04 Divo 8754, Côte d’Ivoire</div>
    <div><b>Horaires</b><br>Du lundi au vendredi : 8 h à 12 h et 14 h à 18 h<br>Samedi : 9 h à 13 h</div></div></section>
</div>`;
  }
  const bandeauDash = () => `<div class="cg-band"><span><b>GEC-CI vous accompagne</b> · certification, audit, formation et conseil. Le diagnostic de votre structure est gratuit.</span><button type="button" data-cg-go="1">Découvrir le Cabinet GEC-CI</button></div>`;
  function premiereVisite() { try { return !sessionStorage.getItem(DRAPEAU); } catch (x) { return false; } }
  function marquerVu() { try { sessionStorage.setItem(DRAPEAU, '1'); } catch (x) { } }
  const iaGeciFermee = () => { const VM = window.__VM; return !!(VM && VM.charge && VM.bloque && VM.bloque('geci')); };

  /* ---------- application de type A (RA, Fairtrade, RSPO, Hévéa) ---------- */
  if (TYPE === 'A') {
    // Plateforme Rainforest Alliance : les modules Fairtrade vivent sur la plateforme Fairtrade.
    if (PF === 'ra') {
      const i = NAV.findIndex(g => g[0] === 'Fairtrade cacao'); if (i >= 0) NAV.splice(i, 1);
      NAV.forEach(g => { g[1] = g[1].filter(it => !['ftpreuves', 'ftargent', 'ftpdf', 'ftgouv', 'manuelft'].includes(it[0])); });
      ['ftpreuves', 'ftargent', 'ftpdf', 'ftgouv', 'manuelft'].forEach(k => { delete PAGES[k]; });
      if (['ftpreuves', 'ftargent', 'ftpdf', 'ftgouv', 'manuelft'].includes(S.page)) S.page = 'tableau';
    }
    // Cabinet GEC-CI : en tête du menu.
    NAV.forEach(g => { g[1] = g[1].filter(it => it[0] !== 'gecci'); });
    NAV.unshift(['Découvrir GEC-CI', [['gecci', 'Cabinet GEC-CI', 'star']]]);
    const ancien = PAGES.gecci;
    PAGES.gecci = function () {
      marquerVu();
      let suite = '';
      try { suite = ancien ? String(ancien.apply(this, arguments)).replace(/^\s*<section class="phead"[\s\S]*?<\/section>/, '') : ''; } catch (x) { suite = ''; }
      const lots = (typeof REF !== 'undefined' && REF.lots && REF.lots.length) ? REF.lots : null;
      return cabinetHTML(lots) + (suite ? `<div class="section-title" style="margin-top:18px"><h2>Identité, logos et équipe GEC-CI</h2></div>${suite}` : '');
    };
    const T0 = PAGES.tableau;
    if (T0) PAGES.tableau = function () { return bandeauDash() + T0.apply(this, arguments); };
    // Première page de chaque session : le Cabinet GEC-CI.
    if (premiereVisite()) { S.page = 'gecci'; try { history.replaceState(null, '', '#gecci'); } catch (x) { } }
    document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-cg-go]'); if (b) { ev.preventDefault(); go('gecci'); } });
    // Menu latéral : rappel du Cabinet, et lien vers la console IA GECI réservé à l'administrateur.
    const R0 = render;
    render = function () {
      const r = R0.apply(this, arguments);
      try {
        const rail = document.querySelector('.rail');
        if (rail && !rail.querySelector('.cg-rail')) {
          const fl = rail.querySelector('.flag');
          const b = document.createElement('button'); b.type = 'button'; b.className = 'cg-rail'; b.dataset.cgGo = '1';
          b.innerHTML = '<b>Cabinet GEC-CI</b>Prestations, formations, vidéos. Diagnostic gratuit.';
          if (fl) fl.before(b); else rail.appendChild(b);
        }
        if (iaGeciFermee()) document.querySelectorAll('.rail .foot a[href="console.html"]').forEach(a => { const br = a.previousElementSibling; if (br && br.tagName === 'BR') br.remove(); a.remove(); });
      } catch (x) { }
      return r;
    };
  }

  /* ---------- application de type B (ISO 9001, 14001, 45001, 22000) ---------- */
  if (TYPE === 'B') {
    PAGES.gecci = (m) => { marquerVu(); m.innerHTML = cabinetHTML(null); };
    const D0 = PAGES.dash;
    if (D0) PAGES.dash = (m, arg) => {
      const r = D0(m, arg);
      const poser = () => { if (!m.querySelector('.cg-band')) m.insertAdjacentHTML('afterbegin', bandeauDash()); };
      if (r && typeof r.then === 'function') return r.then(x => { poser(); return x; });
      poser(); return r;
    };
    document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-cg-go]'); if (b) { ev.preventDefault(); go('gecci'); } });
    const G0 = openGroup;
    openGroup = async function (g) {
      if (premiereVisite()) { try { localStorage.setItem('iso-page-' + N.key, 'gecci'); } catch (x) { } }
      return G0.apply(this, arguments);
    };
  }
})();
