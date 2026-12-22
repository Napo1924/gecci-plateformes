/* =====================================================================
   Lot 1 · Socle commun GEC-CI Pro (décembre 2026)
   1. Lecture des fichiers Excel (.xlsx) et CSV, sans bibliothèque externe.
   2. Assistant d'import : choix de la feuille, association des colonnes
      (mémorisée), contrôle ligne par ligne, rapport des lignes refusées.
   3. Pièces jointes : documents et photos rangés dans le stockage privé
      « gecci-pro » ; les droits sont ceux du registre (règles de la base).
      Les photos sont réduites avant l'envoi pour économiser le stockage.
   4. Notifications à l'administrateur du groupe (cloche en haut de page).
   Branchements de ce lot : import des membres et des parcelles, pièces
   jointes d'un membre (accord, consentement, engagement, carte).
   Famille de tables : __GX_FAMILLE__ · plateforme : __GX_PF__
   ===================================================================== */
(function () {
  const F = '__GX_FAMILLE__';
  const PF = '__GX_PF__';
  const BUCKET = 'gecci-pro';
  const MAX_FICHIER = 10 * 1024 * 1024;
  const GX = window.GX = { client: null, group: null, role: null, email: '', notifs: [], ouvert: false, ouvrirRef: {} };
  const e_ = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const msg = (t, bad) => { try { toast(t, bad); } catch (x) { console.log(t); } };
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  GX.norm = norm;

  /* ---------------- styles ---------------- */
  const st = document.createElement('style');
  st.textContent = `.gx-ov{position:fixed;inset:0;background:rgba(10,22,40,.55);z-index:9000;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 12px}
.gx-box{background:var(--surface,#fff);color:var(--ink,#0A1628);border-radius:14px;max-width:980px;width:100%;padding:20px 22px;box-shadow:0 20px 60px rgba(0,0,0,.25)}
.gx-box h2{margin:0 0 4px;font-size:20px}.gx-muted{color:var(--muted,#5b6b7f);font-size:13.5px;margin:2px 0 10px}
.gx-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0}.gx-btn{font:inherit;font-size:14px;padding:8px 14px;border-radius:9px;border:1px solid var(--line,#d7dde6);background:var(--surface,#fff);color:inherit;cursor:pointer}
.gx-btn.p{background:#0A1628;color:#fff;border-color:#0A1628}.gx-btn:disabled{opacity:.5;cursor:default}
.gx-t{width:100%;border-collapse:collapse;font-size:13px}.gx-t th,.gx-t td{text-align:left;padding:6px 7px;border-bottom:1px solid var(--line2,#e6eaf0);vertical-align:top}
.gx-t select{font:inherit;font-size:13px;padding:4px 6px;border-radius:6px;border:1px solid var(--line,#d7dde6);max-width:240px;background:var(--surface,#fff);color:inherit}
.gx-scroll{overflow:auto;max-height:300px;border:1px solid var(--line2,#e6eaf0);border-radius:8px}.gx-ok{color:#145c36;font-weight:600}.gx-bad{color:#B42318;font-weight:600}
.gx-bar{height:8px;background:var(--surface2,#eef2f6);border-radius:99px;overflow:hidden}.gx-bar i{display:block;height:100%;background:#D9B23A;width:0}
.gx-files{display:grid;gap:6px;margin-top:6px}.gx-file{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:8px;background:var(--surface2,#f5f7fa);font-size:13px}
.gx-file a{color:inherit;font-weight:600;cursor:pointer;text-decoration:underline}
.gx-bell{position:relative;font:inherit;border:1px solid var(--line,#d7dde6);background:var(--surface,#fff);color:inherit;border-radius:9px;padding:5px 9px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
.gx-bell b{background:#B42318;color:#fff;border-radius:99px;font-size:11px;padding:1px 6px}
.gx-panel{position:fixed;top:56px;right:14px;width:min(420px,calc(100vw - 28px));max-height:70vh;overflow:auto;z-index:8500;background:var(--surface,#fff);color:var(--ink,#0A1628);border:1px solid var(--line,#d7dde6);border-radius:12px;box-shadow:0 14px 40px rgba(0,0,0,.2);padding:12px}
.gx-n{padding:9px 10px;border-radius:9px;margin:4px 0;background:var(--surface2,#f5f7fa);cursor:pointer;font-size:13.5px}.gx-n.lu{opacity:.6}.gx-n small{display:block;color:var(--muted,#5b6b7f);margin-top:2px}`;
  document.head.appendChild(st);

  /* =================================================================
     1. Lecture des fichiers (xlsx et csv)
     ================================================================= */
  async function inflateRaw(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const out = new Response(new Response(bytes).body.pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }
  async function lireZip(buf) {
    const u = new Uint8Array(buf); const dv = new DataView(buf); const files = {};
    let e = -1; for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Ce fichier n’est pas un classeur Excel (.xlsx) valide.');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const meth = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
      files[name] = { meth, csize, off };
      p += 46 + nl + xl + cl;
    }
    return {
      noms: Object.keys(files),
      async texte(name) {
        const f = files[name]; if (!f) return null;
        const lnl = dv.getUint16(f.off + 26, true), lxl = dv.getUint16(f.off + 28, true);
        const start = f.off + 30 + lnl + lxl; const data = u.subarray(start, start + f.csize);
        const raw = f.meth === 0 ? data : f.meth === 8 ? await inflateRaw(data) : null;
        if (!raw) throw new Error('Compression non prise en charge dans ce classeur.');
        return dec.decode(raw);
      },
    };
  }
  const xml = (t) => new DOMParser().parseFromString(t, 'application/xml');
  const tags = (node, nom) => Array.from(node.getElementsByTagName(nom));
  const colIndex = (ref) => { const m = /^([A-Z]+)/.exec(ref || ''); if (!m) return -1; let n = 0; for (const c of m[1]) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; };
  async function lireXlsx(buf) {
    const z = await lireZip(buf);
    const wb = xml(await z.texte('xl/workbook.xml') || '<a/>');
    const rels = xml(await z.texte('xl/_rels/workbook.xml.rels') || '<a/>');
    const cible = {}; tags(rels, 'Relationship').forEach(r => { cible[r.getAttribute('Id')] = r.getAttribute('Target'); });
    const ssx = await z.texte('xl/sharedStrings.xml');
    const ss = ssx ? tags(xml(ssx), 'si').map(si => tags(si, 't').map(t => t.textContent).join('')) : [];
    const feuilles = [];
    for (const sh of tags(wb, 'sheet')) {
      const rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      let t = cible[rid] || ''; t = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
      const sx = await z.texte(t); if (!sx) continue;
      const lignes = [];
      tags(xml(sx), 'row').forEach(r => {
        const ri = (+r.getAttribute('r') || lignes.length + 1) - 1; const ligne = [];
        tags(r, 'c').forEach((c, j) => {
          const ci = c.getAttribute('r') ? colIndex(c.getAttribute('r')) : j; const ty = c.getAttribute('t');
          const v = tags(c, 'v')[0]; let val = v ? v.textContent : '';
          if (ty === 's') val = ss[+val] ?? ''; else if (ty === 'inlineStr') val = tags(c, 't').map(x => x.textContent).join(''); else if (ty === 'b') val = val === '1';
          else if (ty !== 'str' && ty !== 'e' && val !== '' && !isNaN(+val)) val = +val;
          ligne[ci] = val;
        });
        lignes[ri] = Array.from(ligne, x => x ?? '');
      });
      feuilles.push({ nom: sh.getAttribute('name') || 'Feuille', lignes: Array.from(lignes, x => x || []) });
    }
    if (!feuilles.length) throw new Error('Aucune feuille lisible dans ce classeur.');
    return feuilles;
  }
  function lireCsv(buf) {
    let t = new TextDecoder('utf-8').decode(buf);
    if (t.includes('\uFFFD')) t = new TextDecoder('windows-1252').decode(buf);
    t = t.replace(/^\uFEFF/, '');
    const l1 = t.split(/\r?\n/)[0] || ''; const sep = [';', '\t', ','].sort((a, b) => l1.split(b).length - l1.split(a).length)[0];
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; continue; }
      if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return [{ nom: 'CSV', lignes: rows.filter(r => r.some(c => String(c).trim() !== '')) }];
  }
  GX.lireFichier = async (file) => {
    const buf = await file.arrayBuffer(); const nom = (file.name || '').toLowerCase();
    if (nom.endsWith('.xlsx') || nom.endsWith('.xlsm')) return lireXlsx(buf);
    if (nom.endsWith('.csv') || nom.endsWith('.txt')) return lireCsv(buf);
    if (nom.endsWith('.xls')) throw new Error('Ancien format Excel (.xls) : ouvrez le fichier dans Excel et enregistrez-le en .xlsx, puis recommencez.');
    throw new Error('Format non pris en charge : utilisez un fichier Excel (.xlsx) ou CSV.');
  };

  /* ---------------- conversion des valeurs ---------------- */
  const serialVersDate = (n) => { const d = new Date(Math.round((n - 25569) * 86400000)); return d.toISOString().slice(0, 10); };
  function enDate(v) {
    if (v === '' || v == null) return '';
    if (typeof v === 'number' && v > 20000 && v < 80000) return serialVersDate(v);
    const s = String(v).trim(); let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/.exec(s))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
    return null;
  }
  function enNombre(v) {
    if (v === '' || v == null) return '';
    if (typeof v === 'number') return v;
    const s = String(v).replace(/\s|\u00a0/g, '').replace(',', '.'); return s === '' ? '' : isNaN(+s) ? null : +s;
  }
  const VRAI = ['oui', 'o', 'yes', 'y', 'vrai', 'true', 'x', '1', 'ok', 'signe', 'fait'];
  const FAUX = ['non', 'n', 'no', 'faux', 'false', '0', ''];
  function enBool(v) { if (typeof v === 'boolean') return v; const s = norm(v); if (VRAI.includes(s)) return true; if (FAUX.includes(s)) return false; return null; }
  function enChoix(v, opts, syn) {
    if (v === '' || v == null) return '';
    const s = norm(v); const o = opts.find(x => norm(x) === s); if (o) return o;
    if (syn) for (const [k, l] of Object.entries(syn)) if (l.some(x => norm(x) === s)) return k;
    const p = opts.find(x => norm(x).startsWith(s) || s.startsWith(norm(x))); return p || null;
  }
  GX.convertir = (champ, v) => {
    if (typeof v === 'string') v = v.trim();
    switch (champ.type) {
      case 'nombre': return enNombre(v);
      case 'date': return enDate(v);
      case 'annee': { if (v === '' || v == null) return ''; const d = enDate(v); if (d) return +d.slice(0, 4); const n = enNombre(v); return n && n > 1900 && n < 2100 ? Math.round(n) : null; }
      case 'bool': return enBool(v);
      case 'gps': { if (v === '' || v == null) return ''; const t = String(v).replace(/\s|\u00a0/g, '').replace(',', '.'); return t === '' ? '' : isNaN(+t) ? null : t; }
      case 'choix': return enChoix(v, champ.options, champ.syn);
      default: return v == null ? '' : String(v);
    }
  };

  /* =================================================================
     2. Assistant d'import
     options : { titre, cle (mémoire de l'association), champs:[{k,l,type,requis,options,syn,aide}],
                 preparer(lignes) -> ctx, construire(obj, ctx, n) -> {rec, maj} ou lève une erreur,
                 ecrire(rec) -> Promise, apres(bilan) }
     ================================================================= */
  function fenetre(html) {
    fermer(); const ov = document.createElement('div'); ov.className = 'gx-ov'; ov.id = 'gx-ov';
    ov.innerHTML = `<div class="gx-box" role="dialog" aria-modal="true">${html}</div>`; document.body.appendChild(ov);
    ov.addEventListener('click', (ev) => { if (ev.target === ov) fermer(); });
    return ov.firstChild;
  }
  function fermer() { const o = document.getElementById('gx-ov'); if (o) o.remove(); }
  GX.fermer = fermer;
  function telecharger(nom, texte) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + texte], { type: 'text/csv;charset=utf-8' })); a.download = nom;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const csvCell = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  GX.modele = (opt) => telecharger(`modele_${opt.cle}.csv`, opt.champs.map(c => csvCell(c.l)).join(';') + '\n');

  function autoAssocier(champs, entetes, memo) {
    const m = {}; const nh = entetes.map(norm); const pris = new Set();
    const cands = (c) => [c.l, c.k, ...(c.syn_col || [])].map(norm).filter(Boolean);
    // 1. association mémorisée, 2. titre identique, 3. titre qui contient le nom du champ (le plus précis d'abord)
    champs.forEach(c => { if (memo && memo[c.k] != null && memo[c.k] < entetes.length && norm(entetes[memo[c.k]]) === (memo['_' + c.k] || '')) { m[c.k] = memo[c.k]; pris.add(memo[c.k]); } });
    champs.forEach(c => { if (m[c.k] != null) return; const cd = cands(c); const i = nh.findIndex((h, j) => !pris.has(j) && cd.includes(h)); if (i >= 0) { m[c.k] = i; pris.add(i); } });
    const flous = [];
    champs.forEach(c => { if (m[c.k] != null) return; cands(c).filter(x => x.length > 3).forEach(x => nh.forEach((h, j) => { if (h && (h.includes(x) || x.includes(h))) flous.push({ k: c.k, j, sc: Math.min(x.length, h.length) / Math.max(x.length, h.length) }); })); });
    flous.sort((a, b) => b.sc - a.sc).forEach(f => { if (m[f.k] == null && !pris.has(f.j)) { m[f.k] = f.j; pris.add(f.j); } });
    return m;
  }
  function trouverEntete(lignes) {
    let best = 0, sc = -1;
    lignes.slice(0, 15).forEach((l, i) => { const n = l.filter(c => typeof c === 'string' && c.trim() && isNaN(+c)).length; if (n > sc) { sc = n; best = i; } });
    return best;
  }

  GX.importer = async (opt) => {
    if (S.mode === 'db' && !(GX.role === 'admin' || GX.role === 'editeur')) return msg('Import réservé à l’administrateur et aux éditeurs du groupe.', true);
    let feuilles = null, fi = 0, hi = 0, assoc = {}, mode = 'tout';
    const memoK = 'gx-assoc-' + PF + '-' + opt.cle;
    const box = fenetre(`<h2>${e_(opt.titre)}</h2><p class="gx-muted">Fichier Excel (.xlsx) ou CSV. Les colonnes sont associées automatiquement ; vous pouvez corriger chaque association avant l’import. Rien n’est enregistré avant votre confirmation.</p>
      <div class="gx-row"><input type="file" id="gx-file" accept=".xlsx,.xlsm,.csv,.txt"><button class="gx-btn" id="gx-modele" type="button">Télécharger le modèle</button><span class="sp" style="flex:1"></span><button class="gx-btn" id="gx-x" type="button">Fermer</button></div><div id="gx-step"></div>`);
    box.querySelector('#gx-x').onclick = fermer;
    box.querySelector('#gx-modele').onclick = () => GX.modele(opt);
    const step = box.querySelector('#gx-step');
    const lignes = () => feuilles[fi].lignes;
    const entetes = () => (lignes()[hi] || []).map(x => String(x ?? '').trim());
    const donnees = () => lignes().slice(hi + 1).filter(l => l.some(c => String(c ?? '').trim() !== ''));
    function objet(l) { const o = {}; opt.champs.forEach(c => { if (assoc[c.k] != null && assoc[c.k] !== '') o[c.k] = l[assoc[c.k]]; }); return o; }
    function analyser() {
      const ctx = opt.preparer ? opt.preparer() : {}; const res = [];
      donnees().forEach((l, n) => {
        const brut = objet(l); const o = {}; const err = [];
        opt.champs.forEach(c => {
          const v = GX.convertir(c, brut[c.k]);
          if (v === null) err.push(`${c.l} : valeur « ${brut[c.k]} » non reconnue`);
          else o[c.k] = v;
          if (c.requis && (o[c.k] === '' || o[c.k] == null) && v !== null) err.push(`${c.l} manquant`);
        });
        let r = null;
        if (!err.length) { try { r = opt.construire(o, ctx, n); } catch (x) { err.push(x.message || String(x)); } }
        res.push({ n: n + hi + 2, brut, rec: r && r.rec, maj: r && r.maj, err });
      });
      return res;
    }
    function dessiner() {
      const H = entetes(); const res = analyser(); const ok = res.filter(r => !r.err.length); const ko = res.filter(r => r.err.length);
      const nouv = ok.filter(r => !r.maj).length, maj = ok.filter(r => r.maj).length;
      step.innerHTML = `${feuilles.length > 1 ? `<div class="gx-row"><b>Feuille</b><select id="gx-sheet" class="gx-btn">${feuilles.map((f, i) => `<option value="${i}" ${i === fi ? 'selected' : ''}>${e_(f.nom)} (${f.lignes.length} lignes)</option>`).join('')}</select></div>` : ''}
        <div class="gx-row"><b>Ligne des titres</b><select id="gx-head" class="gx-btn">${lignes().slice(0, 15).map((l, i) => `<option value="${i}" ${i === hi ? 'selected' : ''}>Ligne ${i + 1} : ${e_(l.filter(Boolean).slice(0, 4).join(' · ').slice(0, 70))}</option>`).join('')}</select></div>
        <h3 style="margin:12px 0 4px;font-size:16px">Association des colonnes</h3>
        <div class="gx-scroll"><table class="gx-t"><thead><tr><th>Champ de la plateforme</th><th>Colonne de votre fichier</th><th>Exemple</th></tr></thead><tbody>${opt.champs.map(c => {
          const ex = assoc[c.k] != null ? (donnees()[0] || [])[assoc[c.k]] : '';
          return `<tr><td><b>${e_(c.l)}</b>${c.requis ? ' <span class="gx-bad">*</span>' : ''}${c.aide ? `<div class="gx-muted" style="margin:0">${e_(c.aide)}</div>` : ''}</td><td><select data-k="${c.k}"><option value="">— ignorer —</option>${H.map((h, i) => `<option value="${i}" ${assoc[c.k] === i ? 'selected' : ''}>${e_(h || 'Colonne ' + (i + 1))}</option>`).join('')}</select></td><td>${e_(String(ex ?? '').slice(0, 40))}</td></tr>`; }).join('')}</tbody></table></div>
        <h3 style="margin:14px 0 4px;font-size:16px">Contrôle avant import</h3>
        <p><span class="gx-ok">${ok.length} ligne(s) prête(s)</span> (${nouv} nouvelle(s), ${maj} mise(s) à jour) · <span class="${ko.length ? 'gx-bad' : 'gx-ok'}">${ko.length} ligne(s) refusée(s)</span></p>
        ${ko.length ? `<div class="gx-scroll" style="max-height:180px"><table class="gx-t"><thead><tr><th>Ligne</th><th>Motif</th></tr></thead><tbody>${ko.slice(0, 200).map(r => `<tr><td>${r.n}</td><td>${e_(r.err.join(' ; '))}</td></tr>`).join('')}</tbody></table></div><div class="gx-row"><button class="gx-btn" id="gx-rej" type="button">Télécharger les lignes refusées (CSV)</button></div>` : ''}
        <div class="gx-row"><label><input type="radio" name="gx-mode" value="tout" ${mode === 'tout' ? 'checked' : ''}> Ajouter les nouveaux et mettre à jour les existants</label><label><input type="radio" name="gx-mode" value="nouv" ${mode === 'nouv' ? 'checked' : ''}> Ajouter seulement les nouveaux</label></div>
        <div class="gx-row"><button class="gx-btn p" id="gx-go" type="button" ${ok.length ? '' : 'disabled'}>Importer ${mode === 'nouv' ? nouv : ok.length} ligne(s)</button><span class="gx-muted" id="gx-info"></span></div><div class="gx-bar" id="gx-bar" hidden><i></i></div>`;
      const s = step.querySelector('#gx-sheet'); if (s) s.onchange = () => { fi = +s.value; hi = trouverEntete(lignes()); assoc = autoAssocier(opt.champs, entetes(), memo()); dessiner(); };
      step.querySelector('#gx-head').onchange = (ev) => { hi = +ev.target.value; assoc = autoAssocier(opt.champs, entetes(), memo()); dessiner(); };
      step.querySelectorAll('select[data-k]').forEach(x => x.onchange = () => { assoc[x.dataset.k] = x.value === '' ? null : +x.value; dessiner(); });
      step.querySelectorAll('input[name="gx-mode"]').forEach(x => x.onchange = () => { mode = x.value; dessiner(); });
      const rj = step.querySelector('#gx-rej'); if (rj) rj.onclick = () => telecharger(`lignes_refusees_${opt.cle}.csv`, ['Ligne', 'Motif', ...H].map(csvCell).join(';') + '\n' + ko.map(r => [r.n, r.err.join(' ; '), ...(donnees()[r.n - hi - 2] || [])].map(csvCell).join(';')).join('\n'));
      step.querySelector('#gx-go').onclick = () => lancer(mode === 'nouv' ? ok.filter(r => !r.maj) : ok);
    }
    function memo() { try { return JSON.parse(localStorage.getItem(memoK) || 'null'); } catch (x) { return null; } }
    async function lancer(liste) {
      const H = entetes(); const m = {}; Object.entries(assoc).forEach(([k, v]) => { if (v != null) { m[k] = v; m['_' + k] = norm(H[v]); } });
      try { localStorage.setItem(memoK, JSON.stringify(m)); } catch (x) { }
      step.querySelectorAll('button,select,input').forEach(x => x.disabled = true);
      const bar = step.querySelector('#gx-bar'); bar.hidden = false; const info = step.querySelector('#gx-info');
      let fait = 0, echec = []; const file = liste.slice();
      async function ouvrier() { while (file.length) { const r = file.shift(); try { await opt.ecrire(r.rec); } catch (x) { echec.push({ n: r.n, err: x.message || String(x) }); } fait++; bar.firstChild.style.width = Math.round(100 * fait / liste.length) + '%'; info.textContent = `${fait} / ${liste.length}`; } }
      await Promise.all(Array.from({ length: Math.min(6, liste.length) }, ouvrier));
      const bilan = { total: liste.length, crees: liste.filter(r => !r.maj).length, maj: liste.filter(r => r.maj).length, echecs: echec };
      step.innerHTML = `<h3 style="margin:8px 0">Import terminé</h3><p><span class="gx-ok">${liste.length - echec.length} ligne(s) enregistrée(s)</span>${echec.length ? ` · <span class="gx-bad">${echec.length} refusée(s) par la base</span>` : ''}.</p>
        ${echec.length ? `<div class="gx-scroll" style="max-height:160px"><table class="gx-t"><tbody>${echec.slice(0, 100).map(x => `<tr><td>Ligne ${x.n}</td><td>${e_(x.err)}</td></tr>`).join('')}</tbody></table></div>` : ''}
        <div class="gx-row"><button class="gx-btn p" type="button" id="gx-fin">Fermer</button></div>`;
      step.querySelector('#gx-fin').onclick = fermer;
      try { if (opt.apres) await opt.apres(bilan); } catch (x) { }
      try { schedule(); } catch (x) { }
    }
    box.querySelector('#gx-file').onchange = async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      step.innerHTML = '<p class="gx-muted">Lecture du fichier…</p>';
      try { feuilles = await GX.lireFichier(f); } catch (x) { step.innerHTML = `<p class="gx-bad">${e_(x.message || x)}</p>`; return; }
      fi = 0; const pref = feuilles.findIndex(s => opt.feuille && opt.feuille.test(s.nom)); if (pref >= 0) fi = pref;
      hi = trouverEntete(lignes()); assoc = autoAssocier(opt.champs, entetes(), memo()); dessiner();
    };
  };

  /* écriture directe dans la base (un registre), sans passer par le message d'erreur général */
  GX.ecrireDoc = async (col, rec) => {
    if (S.mode !== 'db') { const ok = await put(col, rec); if (!ok) throw new Error('enregistrement impossible'); return; }
    try { await db.collection(col).doc(safeId(rec.id)).set(JSON.parse(JSON.stringify(rec))); }
    catch (e) { throw new Error(/Module réservé|row-level|invalid_argument/i.test((e && (e.message || e.code)) || '') ? 'refusé par la base (droits)' : (e && e.message) || 'erreur de la base'); }
  };

  /* =================================================================
     3. Pièces jointes (stockage privé « gecci-pro »)
     chemin : <famille>/<groupe>/<registre>/<identifiant>/<horodatage>-<nom>
     ================================================================= */
  const nomSur = (s) => String(s || 'fichier').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
  async function reduireImage(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 400 * 1024 || typeof createImageBitmap !== 'function') return file;
    try {
      const bmp = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      const cx = cv.getContext('2d'); if (!cx) return file; cx.drawImage(bmp, 0, 0, cv.width, cv.height);
      const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.8));
      return b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    } catch (x) { return file; }
  }
  GX.envoyer = async (col, id, file) => {
    if (!GX.client || S.mode !== 'db') throw new Error('Les pièces jointes demandent la base de données en ligne.');
    if (!(GX.role === 'admin' || GX.role === 'editeur')) throw new Error('Votre rôle ne permet pas d’ajouter des pièces.');
    const f = await reduireImage(file);
    if (f.size > MAX_FICHIER) throw new Error(`« ${file.name} » dépasse 10 Mo.`);
    const chemin = `${F}/${GX.group}/${col}/${nomSur(id)}/${Date.now()}-${nomSur(f.name)}`;
    const { error } = await GX.client.storage.from(BUCKET).upload(chemin, f, { contentType: f.type || 'application/octet-stream', upsert: false });
    if (error) throw new Error(/row-level|security|denied|Unauthorized/i.test(error.message || '') ? 'Envoi refusé : droits insuffisants sur ce registre.' : (error.message || 'Envoi impossible.'));
    return { chemin, nom: file.name, type: f.type || '', taille: f.size, le: new Date().toISOString(), par: GX.email || '' };
  };
  GX.ouvrir = async (chemin) => {
    const { data, error } = await GX.client.storage.from(BUCKET).createSignedUrl(chemin, 300);
    if (error || !data) return msg('Pièce introuvable ou accès refusé.', true);
    window.open(data.signedUrl, '_blank', 'noopener');
  };
  GX.choisir = (accept, multiple) => new Promise((res) => {
    const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.multiple = !!multiple;
    i.onchange = () => res(Array.from(i.files || [])); i.click();
  });
  const taille = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' ko';
  GX.listeHTML = (pieces, libelles) => (pieces || []).length ? `<div class="gx-files">${pieces.map(p => `<div class="gx-file"><span>${libelles && p.sorte ? `<b>${e_(libelles[p.sorte] || p.sorte)}</b> · ` : ''}<a data-gx-open="${e_(p.chemin)}">${e_(p.nom)}</a></span><span class="gx-muted" style="margin:0">${taille(p.taille || 0)} · ${p.le ? new Date(p.le).toLocaleDateString('fr-FR') : ''}${p.par ? ' · ' + e_(p.par) : ''}</span></div>`).join('')}</div>` : '<p class="gx-muted">Aucune pièce jointe.</p>';
  document.addEventListener('click', (ev) => { const a = ev.target.closest('[data-gx-open]'); if (a) { ev.preventDefault(); GX.ouvrir(a.dataset.gxOpen); } });

  /* =================================================================
     4. Notifications à l'administrateur
     ================================================================= */
  GX.notifier = async (n) => {
    if (!GX.client || S.mode !== 'db') return;
    try { await GX.client.from('gecci_notifications').insert({ famille: F, group_id: GX.group, plateforme: PF, type: n.type || 'info', titre: String(n.titre || '').slice(0, 200), detail: String(n.detail || '').slice(0, 1000), page: n.page || '', ref: n.ref || '' }); } catch (x) { }
  };
  async function chargerNotifs() {
    if (!GX.client || GX.role !== 'admin') return;
    const { data, error } = await GX.client.from('gecci_notifications').select('id,type,titre,detail,page,ref,cree_le,cree_par_email,lu_le').eq('famille', F).eq('group_id', GX.group).order('cree_le', { ascending: false }).limit(50);
    if (!error) { GX.notifs = data || []; poserCloche(); }
  }
  GX.chargerNotifs = chargerNotifs;
  function poserCloche() {
    if (GX.role !== 'admin') return;
    const top = document.querySelector('.topbar'); if (!top) return;
    let b = top.querySelector('.gx-bell');
    const nb = GX.notifs.filter(n => !n.lu_le).length;
    const html = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 21a2 2 0 0 0 4 0"/></svg>${nb ? `<b>${nb}</b>` : ''}`;
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'gx-bell'; b.title = 'Notifications'; b.setAttribute('aria-label', 'Notifications'); b.onclick = () => { GX.ouvert = !GX.ouvert; panneau(); }; const mb = top.querySelector('.menu-btn'); if (mb && mb.nextSibling) top.insertBefore(b, mb.nextSibling); else top.appendChild(b); }
    if (b.innerHTML !== html) b.innerHTML = html;
    panneau();
  }
  function panneau() {
    let p = document.getElementById('gx-panel');
    if (!GX.ouvert) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement('div'); p.id = 'gx-panel'; p.className = 'gx-panel'; document.body.appendChild(p); }
    p.innerHTML = `<div class="gx-row" style="margin:0 0 6px;justify-content:space-between"><b>Notifications</b><span><button class="gx-btn" type="button" data-gx-tout>Tout marquer comme lu</button> <button class="gx-btn" type="button" data-gx-ferme>Fermer</button></span></div>${GX.notifs.length ? GX.notifs.map(n => `<div class="gx-n ${n.lu_le ? 'lu' : ''}" data-gx-n="${n.id}"><b>${e_(n.titre)}</b>${n.detail ? `<div>${e_(n.detail)}</div>` : ''}<small>${new Date(n.cree_le).toLocaleString('fr-FR')}${n.cree_par_email ? ' · ' + e_(n.cree_par_email) : ''}${n.lu_le ? ' · lu' : ''}</small></div>`).join('') : '<p class="gx-muted">Aucune notification.</p>'}`;
    p.querySelector('[data-gx-ferme]').onclick = () => { GX.ouvert = false; panneau(); };
    p.querySelector('[data-gx-tout]').onclick = async () => { await GX.client.rpc('gecci_notif_lue', { p_famille: F, p_group: GX.group, p_id: null }); chargerNotifs(); };
    p.querySelectorAll('[data-gx-n]').forEach(el => el.onclick = async () => {
      const n = GX.notifs.find(x => String(x.id) === el.dataset.gxN); if (!n) return;
      if (!n.lu_le) await GX.client.rpc('gecci_notif_lue', { p_famille: F, p_group: GX.group, p_id: n.id });
      GX.ouvert = false; panneau(); if (n.page && PAGES[n.page]) go(n.page); if (n.ref && GX.ouvrirRef[n.page]) setTimeout(() => GX.ouvrirRef[n.page](n.ref), 50); chargerNotifs();
    });
  }

  /* ---------------- branchement sur la connexion ---------------- */
  const R = window.__SUPA && window.__SUPA.ready;
  if (R) window.__SUPA.ready = async function () {
    const sb = await R.apply(this, arguments);
    GX.client = sb.client; GX.group = sb.ctx.group && sb.ctx.group.id; GX.role = sb.ctx.role; GX.email = (sb.ctx.user && sb.ctx.user.email) || '';
    setTimeout(chargerNotifs, 500); setInterval(chargerNotifs, 60000);
    return sb;
  };
  const R0 = render;
  render = function () { const r = R0.apply(this, arguments); try { if (GX.role === 'admin') poserCloche(); } catch (x) { } return r; };

  /* =================================================================
     Branchements du lot 1 : membres et parcelles (Rainforest Alliance et Fairtrade)
     ================================================================= */
  if (typeof PAGES === 'undefined' || !PAGES.producteurs || typeof ACT === 'undefined') return;
  const peutImporter = () => canWrite() && (S.mode !== 'db' || GX.role === 'admin' || GX.role === 'editeur');
  const CH_MEMBRES = [
    { k: 'id', l: 'Code membre', aide: 'Si le code existe déjà, la fiche est mise à jour', syn_col: ['code', 'code producteur', 'code membre', 'id producteur', 'matricule'] },
    { k: 'nom', l: 'Nom', requis: true, syn_col: ['nom', 'nom du producteur', 'nom producteur', 'last name'] },
    { k: 'prenoms', l: 'Prénoms', syn_col: ['prenom', 'prenoms', 'prenoms du producteur'] },
    { k: 'sexe', l: 'Sexe', type: 'choix', options: ['M', 'F'], syn: { M: ['h', 'homme', 'masculin', 'male'], F: ['femme', 'feminin', 'female'] }, syn_col: ['genre', 'sexe'] },
    { k: 'naissance', l: 'Année de naissance', type: 'annee', syn_col: ['annee de naissance', 'date de naissance', 'naissance', 'ne le'] },
    { k: 'village', l: 'Village', syn_col: ['village', 'localite', 'campement', 'section'] },
    { k: 'tel', l: 'Téléphone', syn_col: ['telephone', 'contact', 'tel', 'numero de telephone', 'cellulaire'] },
    { k: 'carte', l: 'N° carte du producteur', syn_col: ['numero carte', 'carte producteur', 'n carte', 'carte ccc', 'numero carte producteur', 'carte'] },
    { k: 'carteStatut', l: 'Statut de la carte', type: 'choix', options: ['Active', 'Suspendue', 'Perdue / à remplacer', 'Non délivrée'] },
    { k: 'carteDate', l: 'Date de la carte', type: 'date' },
    { k: 'magasin', l: 'Magasin', syn_col: ['magasin', 'section magasin', 'point de collecte'] },
    { k: 'adhesion', l: 'Date d’adhésion', type: 'date', syn_col: ['adhesion', 'date adhesion', 'date d adhesion'] },
    { k: 'exploitation', l: 'Mode d’exploitation', type: 'choix', options: ['Propriétaire exploitant', 'Métayer (abougnon)', 'Métayer (abounan)', 'Gérant', 'Héritier / famille'], syn: { 'Propriétaire exploitant': ['proprietaire', 'proprio'], 'Métayer (abougnon)': ['abougnon'], 'Métayer (abounan)': ['abounan'] } },
    { k: 'statut', l: 'Statut du membre', type: 'choix', options: ['Actif', 'Sous surveillance', 'Suspendu', 'Exclu'] },
    { k: 'travailleurs', l: 'Travailleurs', type: 'nombre', syn_col: ['nombre de travailleurs', 'travailleurs', 'main d oeuvre'] },
    { k: 'menage', l: 'Taille du ménage', type: 'nombre', syn_col: ['taille menage', 'taille du menage', 'menage', 'nombre de personnes'] },
    { k: 'enfants', l: 'Enfants de 5 à 17 ans', type: 'nombre', syn_col: ['enfants 5 17', 'nombre d enfants', 'enfants'] },
    { k: 'enfantsScol', l: 'Enfants scolarisés', type: 'nombre', syn_col: ['enfants scolarises', 'scolarises'] },
    { k: 'accord', l: 'Accord d’adhésion signé', type: 'bool' },
    { k: 'consentement', l: 'Consentement données signé', type: 'bool' },
    { k: 'engagement', l: 'Engagement signé', type: 'bool' },
  ];
  const cleMembre = (p) => norm([p.nom, p.prenoms, p.village].join(' '));
  function importerMembres() {
    GX.importer({ titre: 'Importer des membres', cle: 'membres', champs: CH_MEMBRES, feuille: /gmr|membre|producteur/i,
      preparer: () => {
        const par = { id: new Map(), carte: new Map(), nom: new Map() };
        S.data.producteurs.forEach(p => { par.id.set(p.id, p); if (p.carte) par.carte.set(String(p.carte).trim(), p); par.nom.set(cleMembre(p), p); });
        return { par, vus: { id: new Set(), carte: new Set() }, liste: S.data.producteurs.slice() };
      },
      construire: (o, c) => {
        const ex = (o.id && c.par.id.get(o.id)) || (o.carte && c.par.carte.get(String(o.carte).trim())) || c.par.nom.get(cleMembre(o)) || null;
        if (o.carte) { const autre = c.par.carte.get(String(o.carte).trim()); if (autre && ex && autre.id !== ex.id) throw new Error(`carte ${o.carte} déjà attribuée à ${autre.id}`); if (c.vus.carte.has(o.carte)) throw new Error(`carte ${o.carte} en double dans le fichier`); c.vus.carte.add(o.carte); }
        const enf = +o.enfants || 0, scol = +o.enfantsScol || 0; if (o.enfantsScol !== '' && o.enfants !== '' && scol > enf) throw new Error('plus d’enfants scolarisés que d’enfants de 5 à 17 ans');
        let id = ex ? ex.id : o.id;
        if (!id) { id = nextId(c.liste, 'PR-CI-', 6); }
        if (c.vus.id.has(id)) throw new Error(`code ${id} en double dans le fichier`); c.vus.id.add(id);
        const rec = { ...(ex || {}), id, structure: S.cfg.code };
        Object.entries(o).forEach(([k, v]) => { if (k !== 'id' && v !== '' && v != null) rec[k] = v; });
        rec.nom = String(rec.nom || '').toUpperCase();
        if (!rec.statut) rec.statut = 'Actif';
        if (!rec.carteStatut) rec.carteStatut = rec.carte ? 'Active' : 'Non délivrée';
        ['accord', 'consentement', 'engagement'].forEach(k => { rec[k] = !!rec[k]; });
        rec.importe_le = todayISO;
        if (!ex) c.liste.push(rec);
        return { rec, maj: !!ex };
      },
      ecrire: (rec) => GX.ecrireDoc('producteurs', rec),
      apres: (b) => { msg(`${b.total - b.echecs.length} membre(s) importé(s).`); if (GX.role !== 'admin') GX.notifier({ type: 'import', titre: `Import de ${b.total - b.echecs.length} membre(s)`, detail: `${b.crees} nouveau(x), ${b.maj} mis à jour${b.echecs.length ? ', ' + b.echecs.length + ' refusé(s)' : ''}. Par ${GX.email}.`, page: 'producteurs' }); },
    });
  }
  const CH_PARCELLES = [
    { k: 'producteur', l: 'Membre (code, n° de carte ou nom)', requis: true, syn_col: ['code producteur', 'code membre', 'producteur', 'membre', 'numero carte', 'carte producteur'] },
    { k: 'id', l: 'Code parcelle', syn_col: ['code parcelle', 'id parcelle', 'parcelle', 'numero parcelle'] },
    { k: 'surface', l: 'Superficie mesurée (ha)', type: 'nombre', requis: true, syn_col: ['superficie', 'superficie mesuree', 'surface', 'surface ha', 'superficie ha', 'superficie gps'] },
    { k: 'surfaceDecl', l: 'Superficie déclarée (ha)', type: 'nombre', syn_col: ['superficie declaree', 'surface declaree'] },
    { k: 'annee', l: 'Année de plantation', type: 'annee', syn_col: ['annee de plantation', 'annee creation', 'date de creation', 'age plantation'] },
    { k: 'lat', l: 'Latitude', type: 'gps', syn_col: ['latitude', 'lat', 'y', 'coord y', 'gps latitude'] },
    { k: 'lon', l: 'Longitude', type: 'gps', syn_col: ['longitude', 'lon', 'long', 'x', 'coord x', 'gps longitude'] },
    { k: 'foncier', l: 'Statut foncier', type: 'choix', options: ['Titre foncier', 'Certificat foncier', 'Attestation villageoise', 'Contrat abougnon', 'Contrat abounan', 'Location', 'En litige', 'Aucun document'] },
    { k: 'risque', l: 'Risque de déforestation', type: 'choix', options: ['Non analysé', 'Faible', 'À vérifier', 'Élevé'], syn: { 'Faible': ['bas', 'low'], 'Élevé': ['eleve', 'haut', 'high', 'fort'], 'À vérifier': ['moyen', 'medium', 'a verifier'] } },
    { k: 'statut', l: 'Statut de la parcelle', type: 'choix', options: ['Active', 'Sous surveillance', 'Exclue'] },
    { k: 'zoneProtegee', l: 'Dans une aire protégée', type: 'bool', syn_col: ['aire protegee', 'foret classee', 'zone protegee'] },
    { k: 'ombrage', l: 'Arbres d’ombrage par ha', type: 'nombre', syn_col: ['arbres d ombrage', 'ombrage', 'arbres ombrage ha'] },
    { k: 'usage', l: 'Usage antérieur', syn_col: ['usage anterieur', 'precedent cultural'] },
    { k: 'polygone', l: 'Polygone levé', type: 'bool', syn_col: ['polygone', 'polygone leve', 'cartographie'] },
  ];
  function importerParcelles() {
    if (!S.data.producteurs.length) return msg('Importez ou saisissez d’abord les membres : chaque parcelle doit être rattachée à un membre.', true);
    GX.importer({ titre: 'Importer des parcelles', cle: 'parcelles', champs: CH_PARCELLES, feuille: /parcel|gps|gmr/i,
      preparer: () => {
        const mem = { id: new Map(), carte: new Map(), nom: new Map() };
        S.data.producteurs.forEach(p => { mem.id.set(p.id, p); if (p.carte) mem.carte.set(String(p.carte).trim(), p); mem.nom.set(norm(p.nom + ' ' + p.prenoms), p); });
        const par = new Map(S.data.parcelles.map(x => [x.id, x])); const nb = {}; S.data.parcelles.forEach(x => { nb[x.producteur] = (nb[x.producteur] || 0) + 1; });
        return { mem, par, nb, vus: new Set() };
      },
      construire: (o, c) => {
        const k = String(o.producteur).trim(); const p = c.mem.id.get(k) || c.mem.carte.get(k) || c.mem.nom.get(norm(k));
        if (!p) throw new Error(`membre « ${k} » introuvable`);
        if (!(o.surface > 0)) throw new Error('superficie mesurée absente ou nulle');
        verifierGps(o);
        const ex = o.id ? c.par.get(o.id) : null;
        let id = ex ? ex.id : o.id;
        if (!id) { c.nb[p.id] = (c.nb[p.id] || 0) + 1; id = `PAR-CI-${p.id.slice(-6)}-P` + String(c.nb[p.id]).padStart(2, '0'); while (c.par.has(id) || c.vus.has(id)) { c.nb[p.id]++; id = `PAR-CI-${p.id.slice(-6)}-P` + String(c.nb[p.id]).padStart(2, '0'); } }
        if (c.vus.has(id)) throw new Error(`code ${id} en double dans le fichier`); c.vus.add(id);
        const rec = { ...(ex || {}), id, producteur: p.id };
        Object.entries(o).forEach(([kk, v]) => { if (!['id', 'producteur'].includes(kk) && v !== '' && v != null) rec[kk] = v; });
        appliquerRisque(rec, !!o.risque);
        if (!rec.statut) rec.statut = 'Active';
        if (rec.zoneProtegee) rec.statut = 'Exclue';
        rec.polygone = !!rec.polygone; rec.zoneProtegee = !!rec.zoneProtegee; rec.maj = todayISO;
        return { rec, maj: !!ex };
      },
      ecrire: (rec) => GX.ecrireDoc('parcelles', rec),
      apres: (b) => { msg(`${b.total - b.echecs.length} parcelle(s) importée(s).`); if (GX.role !== 'admin') GX.notifier({ type: 'import', titre: `Import de ${b.total - b.echecs.length} parcelle(s)`, detail: `Par ${GX.email}.`, page: 'parcelles' }); },
    });
  }
  /* ---------------- risque calculé d'une parcelle (lot 2) ---------------- */
  function verifierGps(o) {
    if ((o.lat === '' || o.lat == null) !== (o.lon === '' || o.lon == null)) throw new Error('latitude et longitude vont ensemble');
    if (o.lat !== '' && o.lat != null && (+o.lat < 4 || +o.lat > 11 || +o.lon > -2 || +o.lon < -9)) throw new Error('coordonnées hors de Côte d’Ivoire (latitude positive, longitude négative)');
  }
  const RANG = { 'Non analysé': 0, 'Faible': 1, 'À vérifier': 2, 'Élevé': 3 };
  // Règles GEC-CI (repères : RA 2020 v1.4, exigence 6.1.1, date limite du 1er janvier 2014 ; règlement européen EUDR, 31 décembre 2020 ; exigence 1.2.10 pour le polygone).
  function risqueCalcule(pa) {
    const m = []; let n = 'Faible';
    const monte = (niv, motif) => { m.push(motif); if (RANG[niv] > RANG[n]) n = niv; };
    const ancien = /cacao|cafe|caf\u00e9|culture|vivrier|replant|ancienne/i.test(GX.norm(pa.usage || ''));
    const foret = /foret|forest|defrich|brousse/.test(GX.norm(pa.usage || ''));
    if (pa.zoneProtegee) monte('Élevé', 'parcelle dans une aire protégée ou une forêt classée');
    if (foret) monte('Élevé', 'usage antérieur déclaré : forêt ou défrichement');
    const an = +pa.annee || 0;
    if (an >= 2021 && !ancien) monte('Élevé', `plantée en ${an}, après le 31 décembre 2020 (EUDR) sans preuve d’une culture antérieure`);
    else if (an >= 2021) monte('À vérifier', `plantée en ${an} : vérifier par l’imagerie que le terrain était déjà cultivé avant 2021`);
    else if (an >= 2014 && !ancien) monte('À vérifier', `plantée en ${an}, après le 1er janvier 2014 (Rainforest Alliance 6.1.1) : vérifier l’usage antérieur`);
    if (!an) monte('À vérifier', 'année de plantation inconnue');
    if (!(pa.lat && pa.lon)) monte('À vérifier', 'point GPS manquant : contrôle cartographique impossible');
    if (+pa.surface >= 4 && !pa.polygone) monte('À vérifier', 'polygone obligatoire à partir de 4 ha (exigence 1.2.10)');
    if (/jachere/.test(GX.norm(pa.usage || ''))) monte('À vérifier', 'jachère ancienne : vérifier qu’elle n’était pas redevenue une forêt');
    return { niveau: n, motifs: m };
  }
  GX.risqueCalcule = risqueCalcule;
  // Le risque retenu est le plus élevé entre celui déclaré et celui calculé : le calcul ne baisse jamais un risque.
  function appliquerRisque(rec, declare) {
    const r = risqueCalcule(rec);
    rec.risqueAuto = r.niveau; rec.risqueMotifs = r.motifs; rec.risqueCalculeLe = todayISO;
    const actuel = declare ? rec.risque : (rec.risque && rec.risque !== 'Non analysé' ? rec.risque : '');
    rec.risque = actuel && RANG[actuel] >= RANG[r.niveau] ? actuel : r.niveau;
    if (rec.zoneProtegee) rec.statut = 'Exclue';
  }
  if (typeof parcelleWarn === 'function') { const W0 = parcelleWarn; parcelleWarn = function (pa) { const r = W0.apply(this, arguments); (pa && pa.risqueMotifs || []).forEach(x => r.push('Risque calculé : ' + x)); return r; }; }
  ACT.gxRisques = async () => {
    if (!peutImporter()) return;
    const L = S.data.parcelles.filter(x => x.statut !== 'Exclue' || x.zoneProtegee); let n = 0, h = 0;
    for (const pa of L) { const rec = { ...pa }; appliquerRisque(rec, false); if (rec.risque !== pa.risque || JSON.stringify(rec.risqueMotifs) !== JSON.stringify(pa.risqueMotifs || [])) { try { await GX.ecrireDoc('parcelles', rec); n++; if (rec.risque === 'Élevé') h++; } catch (x) { } } }
    msg(`${L.length} parcelle(s) analysée(s), ${n} mise(s) à jour${h ? ', dont ' + h + ' en risque élevé' : ''}.`);
  };

  /* ---------------- import du GMR : membres et parcelles en une fois (lot 2) ---------------- */
  const CH_GMR = CH_MEMBRES.map(c => c.k === 'id' ? { ...c, syn_col: [...c.syn_col, 'member id', 'code membre', 'id membre'] } : c).concat(
    CH_PARCELLES.filter(c => c.k !== 'producteur').map(c => ({ ...c, k: 'pa_' + c.k, requis: false, l: c.l.startsWith('Parcelle') || c.l.startsWith('Code parcelle') ? c.l : c.l + ' (parcelle)',
      syn_col: [...(c.syn_col || []), ...({ id: ['farm id', 'plot id', 'code champ'], surface: ['farm size', 'plot size', 'area ha', 'superficie totale'], lat: ['gps lat'], lon: ['gps long'], annee: ['year of planting', 'planting year'] }[c.k] || [])] })));
  function importerGmr() {
    GX.importer({ titre: 'Importer le GMR (registre des membres et de leurs parcelles)', cle: 'gmr', champs: CH_GMR, feuille: /gmr|registre|membre/i,
      preparer: () => {
        const par = { id: new Map(), carte: new Map(), nom: new Map() };
        S.data.producteurs.forEach(p => { par.id.set(p.id, p); if (p.carte) par.carte.set(String(p.carte).trim(), p); par.nom.set(cleMembre(p), p); });
        const pars = new Map(S.data.parcelles.map(x => [x.id, x])); const nb = {}; S.data.parcelles.forEach(x => { nb[x.producteur] = (nb[x.producteur] || 0) + 1; });
        return { par, liste: S.data.producteurs.slice(), pars, nb, vusP: new Set(), membresFichier: new Map() };
      },
      construire: (o, c) => {
        // membre : une même personne peut revenir sur plusieurs lignes (une par parcelle)
        const cleF = o.id || (o.carte && 'C:' + o.carte) || 'N:' + cleMembre(o);
        let mem = c.membresFichier.get(cleF);
        if (!mem) {
          const ex = (o.id && c.par.id.get(o.id)) || (o.carte && c.par.carte.get(String(o.carte).trim())) || c.par.nom.get(cleMembre(o)) || null;
          if (!o.nom && !ex) throw new Error('Nom manquant');
          const enf = +o.enfants || 0, scol = +o.enfantsScol || 0; if (o.enfantsScol !== '' && o.enfants !== '' && scol > enf) throw new Error('plus d’enfants scolarisés que d’enfants de 5 à 17 ans');
          const id = ex ? ex.id : (o.id || nextId(c.liste, 'PR-CI-', 6));
          const rec = { ...(ex || {}), id, structure: S.cfg.code };
          CH_MEMBRES.forEach(f => { if (f.k !== 'id' && o[f.k] !== '' && o[f.k] != null) rec[f.k] = o[f.k]; });
          rec.nom = String(rec.nom || '').toUpperCase(); if (!rec.statut) rec.statut = 'Actif'; if (!rec.carteStatut) rec.carteStatut = rec.carte ? 'Active' : 'Non délivrée';
          ['accord', 'consentement', 'engagement'].forEach(k => { rec[k] = !!rec[k]; }); rec.importe_le = todayISO;
          if (!ex) c.liste.push(rec);
          mem = { rec, maj: !!ex, ecrit: false }; c.membresFichier.set(cleF, mem);
        }
        // parcelle de la ligne
        let pa = null;
        const v = (k) => o['pa_' + k];
        if (v('surface') !== '' && v('surface') != null) {
          if (!(v('surface') > 0)) throw new Error('superficie de la parcelle nulle');
          const po = { lat: v('lat'), lon: v('lon') }; verifierGps(po);
          const ex = v('id') ? c.pars.get(v('id')) : null; const pid = mem.rec.id;
          let id = ex ? ex.id : v('id');
          if (!id) { do { c.nb[pid] = (c.nb[pid] || 0) + 1; id = `PAR-CI-${pid.slice(-6)}-P` + String(c.nb[pid]).padStart(2, '0'); } while (c.pars.has(id) || c.vusP.has(id)); }
          if (c.vusP.has(id)) throw new Error(`parcelle ${id} en double dans le fichier`); c.vusP.add(id);
          pa = { ...(ex || {}), id, producteur: pid };
          CH_PARCELLES.forEach(f => { if (!['id', 'producteur'].includes(f.k) && v(f.k) !== '' && v(f.k) != null) pa[f.k] = v(f.k); });
          pa.polygone = !!pa.polygone; pa.zoneProtegee = !!pa.zoneProtegee; if (!pa.statut) pa.statut = 'Active'; pa.maj = todayISO;
          appliquerRisque(pa, v('risque') !== '' && v('risque') != null);
        }
        return { rec: { mem, pa }, maj: mem.maj && !pa };
      },
      ecrire: async (r) => { if (!r.mem.ecrit) { r.mem.ecrit = true; await GX.ecrireDoc('producteurs', r.mem.rec); } if (r.pa) await GX.ecrireDoc('parcelles', r.pa); },
      apres: (b) => { msg(`GMR importé : ${b.total - b.echecs.length} ligne(s).`); if (GX.role !== 'admin') GX.notifier({ type: 'import', titre: `Import du GMR (${b.total - b.echecs.length} ligne(s))`, detail: `Par ${GX.email}.`, page: 'producteurs' }); },
    });
  }
  ACT.gxImpGmr = () => importerGmr();

  /* ---------------- import du registre des pesées (lot 2) ---------------- */
  const CH_PESEES = [
    { k: 'ticket', l: 'N° du ticket de pesée', syn_col: ['ticket', 'numero ticket', 'n ticket', 'bon de pesee', 'numero bon'] },
    { k: 'date', l: 'Date', type: 'date', requis: true, syn_col: ['date', 'date de pesee', 'date achat', 'date d achat'] },
    { k: 'magasin', l: 'Magasin', syn_col: ['magasin', 'point d achat', 'section'] },
    { k: 'producteur', l: 'Membre (code, n° de carte ou nom)', requis: true, syn_col: ['code producteur', 'code membre', 'producteur', 'membre', 'nom du producteur'] },
    { k: 'carte', l: 'N° carte présentée', syn_col: ['numero carte', 'carte producteur', 'carte presentee', 'n carte'] },
    { k: 'parcelle', l: 'Parcelle d’origine', syn_col: ['code parcelle', 'parcelle', 'champ'] },
    { k: 'qualite', l: 'Qualité', type: 'choix', options: ['Conforme (bien fermenté, séché, trié)', 'Réfaction : fèves mal séchées', 'Réfaction : corps étrangers', 'Réfaction : fèves ardoisées ou moisies', 'Refus : lot non marchand'], syn: { 'Conforme (bien fermenté, séché, trié)': ['conforme', 'bon', 'bonne', 'ok', 'grade 1'] } },
    { k: 'brut', l: 'Poids brut (kg)', type: 'nombre', requis: true, syn_col: ['poids brut', 'brut', 'poids brut kg'] },
    { k: 'tare', l: 'Tare (kg)', type: 'nombre', syn_col: ['tare', 'tare sacs'] },
    { k: 'refaction', l: 'Réfaction (kg)', type: 'nombre', syn_col: ['refaction', 'reduction qualite'] },
    { k: 'net', l: 'Poids net (kg)', type: 'nombre', aide: 'Contrôle seulement : le poids net est recalculé (brut − tare − réfaction)', syn_col: ['poids net', 'net', 'poids net kg'] },
    { k: 'prix', l: 'Prix payé (FCFA/kg)', type: 'nombre', syn_col: ['prix', 'prix unitaire', 'prix kg', 'prix fcfa kg'] },
    { k: 'paiement', l: 'Mode de paiement', type: 'choix', options: ['Mobile money', 'Virement', 'Circuit prévu par la carte du producteur'], syn: { 'Mobile money': ['orange money', 'mtn money', 'moov money', 'wave', 'mobile'] } },
    { k: 'peseur', l: 'Peseur', syn_col: ['peseur', 'nom du peseur'] },
    { k: 'caissier', l: 'Caissier', syn_col: ['caissier', 'nom du caissier', 'payeur'] },
  ];
  function importerPesees() {
    if (!S.data.producteurs.length || !S.data.parcelles.length) return msg('Importez d’abord le GMR (membres et parcelles) : chaque pesée doit venir d’une parcelle connue.', true);
    GX.importer({ titre: 'Importer le registre des pesées', cle: 'pesees', champs: CH_PESEES, feuille: /pes|achat|ticket/i,
      preparer: () => {
        const mem = { id: new Map(), carte: new Map(), nom: new Map() };
        S.data.producteurs.forEach(p => { mem.id.set(p.id, p); if (p.carte) mem.carte.set(String(p.carte).trim(), p); mem.nom.set(norm(p.nom + ' ' + p.prenoms), p); });
        const tickets = new Map(S.data.achats.filter(a => a.ticket).map(a => [String(a.ticket), a]));
        return { mem, tickets, liste: S.data.achats.slice(), d: derive(), cumul: cumulCert(), vus: new Set() };
      },
      construire: (o, c) => {
        const k = String(o.producteur).trim(); const p = c.mem.id.get(k) || c.mem.carte.get(k) || c.mem.nom.get(norm(k));
        if (!p) throw new Error(`membre « ${k} » introuvable`);
        const tare = +o.tare || 0, ref = +o.refaction || 0;
        if (!(o.brut > 0) || tare < 0 || tare + ref >= o.brut) throw new Error('poids brut, tare et réfaction incohérents');
        if (o.net !== '' && o.net != null && Math.abs((o.brut - tare - ref) - o.net) > 0.5) throw new Error(`poids net du fichier (${o.net} kg) différent du calcul (${o.brut - tare - ref} kg)`);
        const carte = String(o.carte || p.carte || '').trim();
        if (!carte) throw new Error('aucune carte du producteur : achat refusé depuis le 1er septembre 2026');
        const prix = +o.prix || 0; if (!(prix > 0)) throw new Error('prix payé manquant');
        if (S.cfg.prixOfficiel && prix < +S.cfg.prixOfficiel) throw new Error(`prix ${prix} FCFA/kg sous le prix officiel (${S.cfg.prixOfficiel})`);
        if (!o.peseur || !o.caissier) throw new Error('peseur ou caissier manquant');
        if (GX.norm(o.peseur) === GX.norm(o.caissier)) throw new Error('le peseur et le caissier doivent être deux personnes différentes');
        if (String(o.qualite || '').startsWith('Refus')) throw new Error('lot non marchand : à noter au registre qualité, sans achat');
        const parcs = S.data.parcelles.filter(x => x.producteur === p.id && x.statut !== 'Exclue');
        let parc = o.parcelle ? S.data.parcelles.find(x => x.id === String(o.parcelle).trim()) : (parcs.length === 1 ? parcs[0] : null);
        if (!parc) throw new Error(o.parcelle ? `parcelle ${o.parcelle} introuvable` : 'parcelle d’origine à préciser (membre avec plusieurs parcelles ou aucune)');
        if (parc.producteur !== p.id) throw new Error(`parcelle ${parc.id} d’un autre membre`);
        const t = o.ticket ? String(o.ticket).trim() : '';
        if (t && c.vus.has(t)) throw new Error(`ticket ${t} en double dans le fichier`); if (t) c.vus.add(t);
        const ex = t ? c.tickets.get(t) : null;
        const yy = String(o.date).slice(0, 4); const id = ex ? ex.id : nextId(c.liste, 'TRX-' + yy + '-', 6);
        const a = { ...(ex || {}), id, ticket: t || 'PES' + id.slice(3), date: o.date, saisie: todayISO, magasin: o.magasin || (ex && ex.magasin) || mags()[0], producteur: p.id, carte, parcelle: parc.id, qualite: o.qualite || 'Conforme (bien fermenté, séché, trié)', brut: o.brut, tare, refaction: ref, prix, paiement: o.paiement || 'Mobile money', peseur: o.peseur, caissier: o.caissier, importe_le: todayISO };
        Object.assign(a, classify(a, c.d.ctx, c.cumul)); a.montant = a.net * prix;
        if (a.certKg) c.cumul[a.parcelle] = (c.cumul[a.parcelle] || 0) + a.certKg;
        if (!ex) c.liste.push(a);
        return { rec: a, maj: !!ex };
      },
      ecrire: (rec) => GX.ecrireDoc('achats', rec),
      apres: (b) => { msg(`${b.total - b.echecs.length} pesée(s) importée(s).`); if (GX.role !== 'admin') GX.notifier({ type: 'import', titre: `Import de ${b.total - b.echecs.length} pesée(s)`, detail: `Par ${GX.email}.`, page: 'achats' }); },
    });
  }
  ACT.gxImpPes = () => importerPesees();

  ACT.gxImpProd = () => importerMembres();
  ACT.gxImpParc = () => importerParcelles();
  const bouton = (act) => `<button class="btn" data-act="${act}" ${peutImporter() ? '' : 'disabled'}>Importer (Excel ou CSV)</button>`;
  const PP = PAGES.producteurs;
  const btnGmr = () => `<button class="btn" data-act="gxImpGmr" ${peutImporter() ? '' : 'disabled'}>Importer le GMR</button>`;
  PAGES.producteurs = function () { return String(PP.apply(this, arguments)).replace('<button class="btn primary" data-act="newProd"', btnGmr() + bouton('gxImpProd') + '<button class="btn primary" data-act="newProd"'); };
  if (PAGES.parcelles) { const PA = PAGES.parcelles; PAGES.parcelles = function () { return String(PA.apply(this, arguments)).replace('<button class="btn primary" data-act="newParc"', `<button class="btn" data-act="gxRisques" ${peutImporter() ? '' : 'disabled'}>Calculer les risques</button>` + btnGmr() + bouton('gxImpParc') + '<button class="btn primary" data-act="newParc"'); }; }
  if (PAGES.achats) { const PH = PAGES.achats; PAGES.achats = function () { return String(PH.apply(this, arguments)).replace('<button class="btn primary" data-act="newAch"', `<button class="btn" data-act="gxImpPes" ${peutImporter() ? '' : 'disabled'}>Importer le registre des pesées</button>` + '<button class="btn primary" data-act="newAch"'); }; }

  /* pièces jointes d'un membre */
  const SORTES_MEMBRE = { accord: 'Accord d’adhésion', consentement: 'Consentement données', engagement: 'Engagement', carte: 'Carte du producteur', autre: 'Autre document' };
  function blocPieces(p) {
    return `<div class="card" id="gx-pieces" style="margin-top:12px"><h2 style="font-size:16px">Pièces jointes</h2><p class="note">Documents signés et scannés, ou photos lisibles. 10 Mo au plus par fichier ; les photos sont réduites avant l’envoi.</p>
      ${GX.listeHTML(p.pieces, SORTES_MEMBRE)}
      <div class="toolbar" style="margin-top:8px"><select class="inp" id="gx-sorte">${Object.entries(SORTES_MEMBRE).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><button class="btn" data-act="gxPieceProd" data-id="${e_(p.id)}" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button></div></div>`;
  }
  const EP = ACT.editProd;
  ACT.editProd = function (el) {
    const r = EP.apply(this, arguments);
    const p = S.data.producteurs.find(x => x.id === el.dataset.id);
    if (p && S.drawer) { S.drawer = S.drawer.replace('</div><footer>', blocPieces(p) + '</div><footer>'); render(); }
    return r;
  };
  ACT.gxPieceProd = async (el) => {
    const p = S.data.producteurs.find(x => x.id === el.dataset.id); if (!p) return;
    const sorte = (document.getElementById('gx-sorte') || {}).value || 'autre';
    const fs = await GX.choisir('.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx', true); if (!fs.length) return;
    const pieces = (p.pieces || []).slice();
    for (const f of fs) { try { const m = await GX.envoyer('producteurs', p.id, f); pieces.push({ ...m, sorte }); } catch (x) { msg(x.message || String(x), true); } }
    if (pieces.length === (p.pieces || []).length) return;
    const rec = { ...p, pieces }; if (['accord', 'consentement', 'engagement'].includes(sorte)) rec[sorte] = true;
    try { await GX.ecrireDoc('producteurs', rec); msg('Pièce(s) ajoutée(s) au membre ' + p.id + '.'); ACT.editProd({ dataset: { id: p.id } }); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); }
  };

  /* =================================================================
     Lot 2 · documents physiques du contrat et du dossier administratif et juridique
     ================================================================= */
  async function ajouterPieces(col, rec, sorte, champ) {
    const fs = await GX.choisir('.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx', true); if (!fs.length) return null;
    const pieces = (rec[champ || 'pieces'] || []).slice(); let ok = 0;
    for (const f of fs) { try { const m = await GX.envoyer(col, rec.id, f); pieces.push({ ...m, sorte }); ok++; } catch (x) { msg(x.message || String(x), true); } }
    if (!ok) return null;
    const out = { ...rec, [champ || 'pieces']: pieces, maj: todayISO };
    try { await GX.ecrireDoc(col, out); msg(ok + ' document(s) ajouté(s).'); return out; } catch (x) { msg('Enregistrement refusé : ' + x.message, true); return null; }
  }
  GX.ajouterPieces = ajouterPieces;
  const btnAjout = (act, attrs) => `<button class="btn small" data-act="${act}" ${attrs || ''} ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button>`;
  const selSorte = (id, sortes) => `<select class="inp" id="${id}">${Object.entries(sortes).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>`;

  const SORTES_CONTRAT = { contrat: 'Contrat signé', avenant: 'Avenant', commande: 'Bon de commande', pv: 'PV de réception d’un jalon', facture: 'Facture signée', paiement: 'Preuve de paiement', courrier: 'Courrier', autre: 'Autre document' };
  if (PAGES.contrat) {
    const PC = PAGES.contrat;
    PAGES.contrat = function () {
      const h = PC.apply(this, arguments); if (/Module réservé/.test(h)) return h;
      const c = (typeof ctrOf === 'function' && ctrOf()) || { id: 'CTR' };
      return h + `<div class="section-title"><h2>Documents physiques du contrat</h2><span class="muted">scans du contrat signé, des avenants, des PV de jalon et des preuves de paiement</span></div>
        <div class="card">${GX.listeHTML(c.pieces, SORTES_CONTRAT)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-ctr', SORTES_CONTRAT)}${btnAjout('gxPieceCtr')}</div>
        <p class="note">Le contrat signé est la pièce de référence : sans lui, aucun jalon ne devrait être facturé. Un document déposé ne peut plus être modifié ni supprimé.</p></div>`;
    };
    ACT.gxPieceCtr = async () => {
      const c = (typeof ctrOf === 'function' && ctrOf()) || { id: 'CTR' };
      const sorte = (document.getElementById('gx-s-ctr') || {}).value || 'autre';
      const r = await ajouterPieces('contrat', c, sorte); if (r && sorte === 'contrat' && !r.signeScan) { r.signeScan = true; try { await GX.ecrireDoc('contrat', r); } catch (x) { } }
    };
  }

  const NATURES = ['Statuts', 'Règlement intérieur', 'Charte', 'Engagement à respecter', 'Mesure à respecter', 'Changement de règle', 'Procès-verbal d’AG ou de CA', 'Autre'];
  const SORTES_JUR = { original: 'Pièce signée ou officielle', copie: 'Copie', annexe: 'Annexe', autre: 'Autre' };
  if (PAGES.admin) {
    const PJ = PAGES.admin;
    PAGES.admin = function () {
      const h = PJ.apply(this, arguments); if (/Module réservé/.test(h)) return h;
      const JR = {}; S.data.juridique.forEach(r => { if (r.code) JR[r.code] = r; });
      const jur = (typeof GREF !== 'undefined' && GREF.jur) ? GREF.jur : [];
      const regles = S.data.juridique.filter(r => r.type === 'regle').sort((a, b) => String(b.effet || '').localeCompare(String(a.effet || '')));
      const manque = jur.filter(([code]) => (JR[code]?.statut === 'Présent et valide') && !(JR[code]?.pieces || []).length).length;
      return h + `<div class="section-title"><h2>Pièces du dossier juridique</h2><span class="muted">${manque ? manque + ' pièce(s) déclarée(s) « présente » sans scan' : 'chaque pièce déclarée présente a son scan'}</span></div>
        <div class="card"><table class="t"><thead><tr><th>Code</th><th>Pièce</th><th>Statut</th><th>Documents déposés</th><th></th></tr></thead><tbody>${jur.map(([code, piece]) => { const r = JR[code] || {};
          return `<tr><td class="code"><b>${e_(code)}</b></td><td>${e_(piece)}</td><td>${e_(r.statut || 'Manquant')}${r.statut === 'Présent et valide' && !(r.pieces || []).length ? '<div class="note" style="color:var(--bad)">scan manquant</div>' : ''}</td><td>${GX.listeHTML(r.pieces)}</td><td>${btnAjout('gxPieceJur', `data-code="${e_(code)}"`)}</td></tr>`; }).join('')}</tbody></table></div>
        <div class="section-title"><h2>Règles, chartes et engagements de la coopérative</h2><span class="muted">${regles.filter(r => r.etat === 'En vigueur').length} en vigueur</span><span class="sp"></span><button class="btn primary" data-act="gxNewRegle" ${canWrite() ? '' : 'disabled'}>+ Nouvelle règle ou charte</button></div>
        ${regles.length ? `<div class="card"><table class="t"><thead><tr><th>Réf.</th><th>Titre</th><th>Nature</th><th>Version</th><th>Date d’effet</th><th>Adopté par</th><th>État</th><th>Documents</th></tr></thead><tbody>${regles.map(r => `<tr class="clk" tabindex="0" data-act="gxEditRegle" data-id="${e_(r.id)}"><td class="code">${e_(r.id)}</td><td>${e_(r.titre)}${r.remplace ? `<div class="note">remplace ${e_(r.remplace)}</div>` : ''}</td><td>${e_(r.nature)}</td><td>${e_(r.version || '')}</td><td>${r.effet ? dfr(r.effet) : '—'}</td><td>${e_(r.adoptePar || '')}</td><td>${chip(e_(r.etat || 'En projet'), r.etat === 'En vigueur' ? 'ok' : r.etat === 'Abrogé' ? '' : 'warn')}</td><td>${(r.pieces || []).length ? (r.pieces || []).length + ' fichier(s)' : '<span class="note" style="color:var(--bad)">aucun scan</span>'}</td></tr>`).join('')}</tbody></table></div>`
          : '<div class="card"><p class="note">Aucune règle enregistrée. Enregistrez ici les statuts, le règlement intérieur, les chartes, les engagements et les mesures que les membres doivent respecter, avec chaque changement de règle et le document signé.</p></div>'}`;
    };
    ACT.gxPieceJur = async (el) => {
      const code = el.dataset.code; const cur = S.data.juridique.find(r => r.code === code) || { id: code, code, statut: 'Manquant' };
      await ajouterPieces('juridique', cur, 'original');
    };
    function regleForm(r) {
      r = r || { etat: 'En projet' };
      const autres = S.data.juridique.filter(x => x.type === 'regle' && x.id !== r.id);
      return `<div class="form"><label class="wide">Titre<input class="inp" id="gr-t" value="${e_(r.titre || '')}" placeholder="Ex. Charte de non-recours au travail des enfants"></label>
        <label>Nature${selH('gr-n', NATURES, r.nature || 'Charte')}</label><label>Version<input class="inp" id="gr-v" value="${e_(r.version || '')}" placeholder="V1.0"></label>
        <label>Date d’effet<input class="inp" type="date" id="gr-d" value="${e_(r.effet || '')}"></label><label>Adopté par${selH('gr-a', ['Assemblée générale', 'Conseil d’administration', 'Direction', 'Comité de gestion'], r.adoptePar || 'Assemblée générale')}</label>
        <label>État${selH('gr-e', ['En projet', 'En vigueur', 'Abrogé'], r.etat || 'En projet')}</label><label>Remplace${selH('gr-r', [['', '—']].concat(autres.map(x => [x.id, x.id + ' · ' + (x.titre || '')])), r.remplace || '')}</label>
        <label class="wide">Ce que les membres doivent respecter<textarea class="inp" id="gr-c" rows="4">${e_(r.contenu || '')}</textarea></label>
        <label class="wide">Communication aux membres (réunion, affichage, lecture en langue locale)<input class="inp" id="gr-com" value="${e_(r.communication || '')}"></label></div>
        ${r.id ? `<div class="card" style="margin-top:10px"><h2 style="font-size:16px">Documents signés</h2>${GX.listeHTML(r.pieces, SORTES_JUR)}<div class="toolbar">${selSorte('gx-s-regle', SORTES_JUR)}${btnAjout('gxPieceRegle', `data-id="${e_(r.id)}"`)}</div></div>` : '<p class="note">Enregistrez la règle, puis rouvrez-la pour déposer le document signé.</p>'}
        <p class="note">Une règle « En vigueur » sans document signé reste un point faible en audit. Quand une règle en remplace une autre, l’ancienne passe en « Abrogé ».</p>`;
    }
    ACT.gxNewRegle = () => { S.editing = null; drawer('Nouvelle règle, charte ou engagement', regleForm(), 'gxSaveRegle'); };
    ACT.gxEditRegle = (el) => { const r = S.data.juridique.find(x => x.id === el.dataset.id); S.editing = r; drawer(r.id + ' · ' + (r.titre || ''), regleForm(r), 'gxSaveRegle'); };
    ACT.gxSaveRegle = async () => {
      const t = val('gr-t'); if (!t) return msg('Saisissez le titre de la règle.', true);
      const ed = S.editing; const id = ed?.id || nextId(S.data.juridique.filter(x => x.type === 'regle'), 'REGL-', 4);
      const r = { ...(ed || {}), id, type: 'regle', titre: t, nature: val('gr-n'), version: val('gr-v'), effet: val('gr-d'), adoptePar: val('gr-a'), etat: val('gr-e'), remplace: val('gr-r'), contenu: val('gr-c'), communication: val('gr-com'), maj: todayISO };
      try {
        await GX.ecrireDoc('juridique', r);
        if (r.remplace && r.etat === 'En vigueur') { const old = S.data.juridique.find(x => x.id === r.remplace); if (old && old.etat !== 'Abrogé') await GX.ecrireDoc('juridique', { ...old, etat: 'Abrogé', abrogePar: id, maj: todayISO }); }
        msg('Règle ' + id + ' enregistrée.'); closeDrawer();
      } catch (x) { msg('Enregistrement refusé : ' + x.message, true); }
    };
    ACT.gxPieceRegle = async (el) => {
      const r = S.data.juridique.find(x => x.id === el.dataset.id); if (!r) return;
      const sorte = (document.getElementById('gx-s-regle') || {}).value || 'original';
      const out = await ajouterPieces('juridique', r, sorte); if (out) { S.editing = out; drawer(out.id + ' · ' + (out.titre || ''), regleForm(out), 'gxSaveRegle'); }
    };
  }

  /* =================================================================
     Lot 3 · preuves documentaires obligatoires, exigence par exigence
     - chaque preuve attendue cochée doit avoir au moins un document déposé ;
     - contrôles automatiques avant la soumission (présence, format, date, doublons) ;
     - dans un chapitre, une exigence se soumet après la précédente ;
     - la soumission notifie l'administrateur ; lui seul confirme « Conforme »
       (contrôle aussi fait par la base de données).
     ================================================================= */
  if (typeof PRV !== 'undefined' && PRV.items && PRV.items.length && PAGES.preuves && ACT.openPrv) {
    const FAIT = ['Preuve disponible', 'Validée GEC-CI', 'Sans objet'];
    const recDe = (num) => (S.data.preuves || []).find(x => x.num === num) || null;
    const itemDe = (num) => PRV.items.find(i => i.num === num);
    const precedente = (it) => { const L = PRV.items.filter(i => i.num[0] === it.num[0]); const k = L.findIndex(i => i.num === it.num); for (let j = k - 1; j >= 0; j--) { const r = recDe(L[j].num); if (!r || !FAIT.includes(r.statut)) return L[j]; } return null; };
    const suivante = (it) => { const k = PRV.items.findIndex(i => i.num === it.num); return PRV.items.slice(k + 1).find(i => { const r = recDe(i.num); return !r || !FAIT.includes(r.statut); }) || null; };
    const FORMATS = /\.(pdf|jpe?g|png|webp|heic|heif|docx?|xlsx?|csv)$/i;
    function verifier(it, r, dateTxt) {
      const err = [], alerte = []; const pieces = r.pieces || []; const cv = r.couverture || {};
      const coches = Object.keys(cv).filter(k => cv[k]).map(Number);
      if (!pieces.length) err.push('Aucun document déposé : la preuve physique est obligatoire.');
      if (!coches.length) err.push('Cochez au moins une preuve attendue que vos documents couvrent.');
      coches.forEach(i => { if (!pieces.some(p => p.attendu === i)) err.push(`Preuve cochée sans document : « ${(it.preuves_doc || [])[i] || 'preuve ' + (i + 1)} ».`); });
      (it.preuves_doc || []).forEach((t, i) => { if (!cv[i]) alerte.push(`Preuve attendue non fournie : « ${t} ».`); });
      pieces.forEach(p => { if (!FORMATS.test(p.nom || '')) err.push(`Format non reconnu : « ${p.nom} ».`); if (!(p.taille > 0)) err.push(`Fichier vide : « ${p.nom} ».`); });
      const autres = new Map(); (S.data.preuves || []).filter(x => x.num !== it.num).forEach(x => (x.pieces || []).forEach(p => autres.set(p.nom + '|' + p.taille, x.num)));
      pieces.forEach(p => { const n = autres.get(p.nom + '|' + p.taille); if (n) alerte.push(`« ${p.nom} » est aussi déposé pour l’exigence ${n} : vérifiez qu’il prouve bien les deux.`); });
      const d = dateTxt || r.date;
      if (!d) err.push('Indiquez la date de la preuve.');
      else if (d > todayISO) err.push('La date de la preuve est dans le futur.');
      else if (d < addDays(todayISO, -3 * 365)) alerte.push('Preuve datée de plus de 3 ans : vérifiez qu’elle est toujours valable.');
      return { ok: !err.length, err, alerte };
    }
    GX.verifierPreuve = verifier;
    const tampon = (r) => r && r.validation && r.validation.mot === 'Conforme' ? `<span class="chip ok">Conforme · ${e_(r.validation.par || '')} · ${r.validation.le ? new Date(r.validation.le).toLocaleDateString('fr-FR') : ''}</span>` : '';
    function bloc(it, r) {
      r = r || {}; const cv = r.couverture || {}; const v = verifier(it, r); const admin = GX.role === 'admin'; const prev = precedente(it);
      const peutSoumettre = canWrite() && S.mode === 'db' && r.statut !== 'Validée GEC-CI';
      const ligne = (t, i) => { const ps = (r.pieces || []).filter(p => p.attendu === i);
        return `<div class="gx-file" style="display:block"><label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" class="gx-cv" data-i="${i}" ${cv[i] ? 'checked' : ''} ${peutSoumettre ? '' : 'disabled'}><span><b>${e_(t)}</b></span></label>${GX.listeHTML(ps)}<div style="margin-top:4px">${btnAjout('gxPrvPiece', `data-i="${i}"`)}</div></div>`; };
      return `<div class="card" id="gx-prv" style="margin-top:12px;border-left:4px solid #C9A227"><h2 style="font-size:16px">Preuves documentaires déposées <span class="sub">obligatoires</span></h2>
        <p class="note">Cochez chaque preuve attendue que vous fournissez et déposez le document physique scanné ou photographié. La plateforme contrôle la présence, le format, la date et les doublons ; la conformité du contenu est confirmée par l’administrateur.</p>
        ${r.validation && r.validation.mot === 'Conforme' ? `<div class="card" style="background:#dcefe4;margin:6px 0"><b>Conforme</b> · confirmé par ${e_(r.validation.par || '')} le ${new Date(r.validation.le).toLocaleString('fr-FR')}</div>` : ''}
        ${r.validation && r.validation.mot === 'Non conforme' ? `<div class="card" style="background:#fde2e1;margin:6px 0"><b>Non conforme</b> · ${e_(r.validation.motif || '')} · ${e_(r.validation.par || '')} le ${new Date(r.validation.le).toLocaleString('fr-FR')}</div>` : ''}
        <div class="gx-files">${(it.preuves_doc || []).map(ligne).join('')}${ligne('Autre document utile', -1)}</div>
        <div class="card" style="margin-top:10px;background:var(--surface2)"><b>Contrôle automatique</b> ${v.ok ? chip('Prêt à soumettre', 'ok') : chip(v.err.length + ' point(s) bloquant(s)', 'bad')}
          ${v.err.length ? `<ul class="note" style="color:var(--bad)">${v.err.map(x => `<li>${e_(x)}</li>`).join('')}</ul>` : ''}${v.alerte.length ? `<ul class="note">${v.alerte.map(x => `<li>${e_(x)}</li>`).join('')}</ul>` : ''}
          ${prev && !admin ? `<p class="note" style="color:var(--bad)">Terminez d’abord l’exigence ${e_(prev.num)} de ce chapitre : les exigences se soumettent dans l’ordre.</p>` : ''}</div>
        <div class="toolbar" style="margin-top:10px">
          <button class="btn primary" data-act="gxPrvSoumettre" ${peutSoumettre && (admin || !prev) ? '' : 'disabled'}>Soumettre pour vérification</button>
          ${admin ? `<button class="btn" data-act="gxPrvConforme" style="background:#145c36;color:#fff" ${S.mode === 'db' && v.ok ? '' : 'disabled'}>Confirmer : Conforme</button><button class="btn" data-act="gxPrvNonConforme" ${S.mode === 'db' ? '' : 'disabled'}>Déclarer non conforme</button>` : ''}
          <span class="sp"></span>${suivante(it) ? `<button class="btn" data-act="gxPrvSuivante">Exigence suivante : ${e_(suivante(it).num)} →</button>` : ''}</div></div>`;
    }
    function ouvrir(num) {
      const it = itemDe(num); if (!it) return;
      O0({ dataset: { n: num } });
      const r = recDe(num) || {};
      if (S.drawer) {
        let d = S.drawer.replace('</div><footer>', bloc(it, r) + '</div><footer>');
        if (GX.role !== 'admin') d = d.replace(/<option\s*(selected)?\s*>Validée GEC-CI<\/option>/g, '');
        S.drawer = d; render();
      }
    }
    GX.ouvrirRef.preuves = ouvrir;
    const O0 = ACT.openPrv;
    ACT.openPrv = function (el) { ouvrir(el.dataset.n); };
    const courant = () => S.editing && S.editing.num ? { it: itemDe(S.editing.num), r: recDe(S.editing.num) || { id: safeId('PRV-' + S.editing.num), num: S.editing.num } } : null;
    const lireForm = (r) => ({ ...r, refs: val('pv-r'), lieu: val('pv-l'), date: val('pv-d') || r.date || '', par: val('pv-p'), note: val('pv-c'), justif: val('pv-j') });
    async function ecrire(o, message) { try { await GX.ecrireDoc('preuves', { ...o, maj: todayISO }); if (message) msg(message); return true; } catch (x) { msg('Enregistrement refusé : ' + x.message, true); return false; } }
    function refsAuto(r) { return r.refs || (r.pieces || []).map(p => p.nom).join('\n'); }
    document.addEventListener('change', (ev) => {
      const el = ev.target; if (!el.classList || !el.classList.contains('gx-cv')) return; const c = courant(); if (!c) return;
      const cv = { ...(c.r.couverture || {}) }; cv[el.dataset.i] = el.checked; const o = { ...lireForm(c.r), couverture: cv, statut: c.r.statut || 'En cours' };
      ecrire(o).then(() => ouvrir(c.it.num));
    });
    ACT.gxPrvPiece = async (el) => {
      const c = courant(); if (!c) return; const i = +el.dataset.i;
      const fs = await GX.choisir('.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx', true); if (!fs.length) return;
      const pieces = (c.r.pieces || []).slice(); let n = 0;
      for (const f of fs) { try { const m = await GX.envoyer('preuves', c.r.id || safeId('PRV-' + c.it.num), f); pieces.push({ ...m, attendu: i }); n++; } catch (x) { msg(x.message || String(x), true); } }
      if (!n) return; const cv = { ...(c.r.couverture || {}) }; if (i >= 0) cv[i] = true;
      const base = lireForm(c.r); const o = { ...base, id: c.r.id || safeId('PRV-' + c.it.num), num: c.it.num, pieces, couverture: cv, statut: ['À préparer', '', undefined].includes(c.r.statut) ? 'En cours' : c.r.statut };
      if (await ecrire(o, n + ' document(s) déposé(s).')) ouvrir(c.it.num);
    };
    ACT.gxPrvSoumettre = async () => {
      const c = courant(); if (!c) return;
      if (GX.role !== 'admin') { const p = precedente(c.it); if (p) return msg(`Terminez d’abord l’exigence ${p.num} de ce chapitre.`, true); }
      const o = { ...lireForm(c.r), id: c.r.id || safeId('PRV-' + c.it.num), num: c.it.num };
      const v = verifier(c.it, o, o.date); if (!v.ok) { msg('Soumission refusée : ' + v.err[0], true); return ouvrir(c.it.num); }
      o.refs = refsAuto(o); o.statut = 'Preuve disponible'; o.soumis_le = new Date().toISOString(); o.soumis_par = GX.email; delete o.validation;
      if (await ecrire(o, `Exigence ${c.it.num} soumise : l’administrateur est averti.`)) {
        if (GX.role !== 'admin') GX.notifier({ type: 'preuve', titre: `Preuves de l’exigence ${c.it.num} à vérifier`, detail: `${(o.pieces || []).length} document(s) déposé(s) par ${GX.email}.`, page: 'preuves', ref: c.it.num });
        ouvrir(c.it.num);
      }
    };
    ACT.gxPrvConforme = async () => {
      const c = courant(); if (!c || GX.role !== 'admin') return;
      const o = { ...lireForm(c.r), id: c.r.id || safeId('PRV-' + c.it.num), num: c.it.num };
      const v = verifier(c.it, o, o.date); if (!v.ok) return msg('Contrôle automatique non passé : ' + v.err[0], true);
      o.refs = refsAuto(o); o.statut = 'Validée GEC-CI'; o.validePar = o.validePar || GX.email; o.validation = { mot: 'Conforme', par: GX.email, le: new Date().toISOString() };
      if (await ecrire(o, `Exigence ${c.it.num} : Conforme.`)) ouvrir(c.it.num);
    };
    ACT.gxPrvNonConforme = async () => {
      const c = courant(); if (!c || GX.role !== 'admin') return;
      const motif = (window.prompt('Motif de la non-conformité (il sera visible par l’équipe) :') || '').trim(); if (!motif) return;
      const o = { ...lireForm(c.r), id: c.r.id || safeId('PRV-' + c.it.num), num: c.it.num, statut: 'Non conforme', validation: { mot: 'Non conforme', motif, par: GX.email, le: new Date().toISOString() } };
      if (await ecrire(o, `Exigence ${c.it.num} : non conforme. Ouvrez une non-conformité dans le registre.`)) ouvrir(c.it.num);
    };
    ACT.gxPrvSuivante = () => { const c = courant(); if (!c) return; const n = suivante(c.it); if (n) ouvrir(n.num); };
    // le bouton « Enregistrer » du dossier suit les mêmes règles
    ACT.savePrv = async () => {
      const c = courant(); if (!c) return; const st = val('pv-s');
      if (st === 'Validée GEC-CI' && c.r.statut !== 'Validée GEC-CI') return GX.role === 'admin' ? ACT.gxPrvConforme() : msg('Seul l’administrateur confirme la conformité d’une preuve.', true);
      if (st === 'Preuve disponible' && c.r.statut !== 'Preuve disponible') return ACT.gxPrvSoumettre();
      if (st === 'Sans objet' && !val('pv-j')) return msg('Écrivez pourquoi l’exigence ne s’applique pas.', true);
      const o = { ...lireForm(c.r), id: c.r.id || safeId('PRV-' + c.it.num), num: c.it.num, statut: st };
      if (await ecrire(o, 'Exigence ' + c.it.num + ' : ' + st + '.')) closeDrawer();
    };
    // liste : le statut ne se change plus d'un clic ; il passe par le dossier (contrôles et validation)
    const PV = PAGES.preuves;
    PAGES.preuves = function () {
      const h = String(PV.apply(this, arguments));
      return h.replace(/<td onclick="event.stopPropagation\(\)"><select class="inp pv-st" data-n="([^"]+)"[^>]*>[\s\S]*?<\/select><\/td>/g, (m, n) => {
        const num = n.replace(/&amp;/g, '&'); const r = recDe(num) || {}; const st = r.statut || 'À préparer';
        return `<td>${chip(e_(st), PST_CLS[st] || '')}${tampon(r) ? '<div>' + tampon(r) + '</div>' : ''}${(r.pieces || []).length ? `<div class="note">${r.pieces.length} document(s)</div>` : ''}</td>`; });
    };
  }
  /* =================================================================
     Lot 4 · formations : liste de présence et photo obligatoires,
     procès-verbal (PV) généré automatiquement pour chaque session
     ================================================================= */
  if (PAGES.formation && ACT.saveForm && typeof REF !== 'undefined' && REF.themes) {
    const SORTES_FOR = { presence: 'Liste de présence signée', photo: 'Photo de la formation', pv: 'PV signé', support: 'Support de formation', test: 'Fiches de test', autre: 'Autre document' };
    const forDe = (id) => (S.data.formations || []).find(f => f.id === id);
    const aPiece = (f, s) => (f.pieces || []).some(p => p.sorte === s);
    const complet = (f) => f.demo ? !!f.photos : aPiece(f, 'presence') && aPiece(f, 'photo');
    const manque = (f) => [aPiece(f, 'presence') ? '' : 'la liste de présence signée', aPiece(f, 'photo') ? '' : 'la photo de la formation'].filter(Boolean);
    const enAttente = () => S.mode === 'db' ? (S.data.formations || []).filter(f => !f.demo && !complet(f)).sort((a, b) => String(a.date).localeCompare(String(b.date))) : [];
    const theme = (n) => REF.themes.find(m => m.n === +n) || { n, titre: '', public: '', duree: '' };
    const PP = () => by(S.data.producteurs || [], 'id');
    const participantsDe = (f) => (f.participants || []).map(id => PP()[id]).filter(Boolean);
    const inspDe = (f) => String(f.inspecteurs || '').split(',').map(s => s.trim()).filter(Boolean);
    const nbPresents = (f) => (f.participants || []).length || inspDe(f).length;
    GX.forComplet = complet;

    function pvHTML(f) {
      const t = theme(f.theme); const ps = participantsDe(f); const ins = inspDe(f);
      const fem = ps.filter(p => p.sexe === 'F').length; const hom = ps.length - fem;
      const prog = f.testAvant != null && f.testApres != null ? (f.testApres - f.testAvant) : null;
      const pieces = (f.pieces || []).filter(p => p.sorte !== 'pv');
      const lignes = ps.length ? ps.map((p, i) => `<tr><td>${i + 1}</td><td>${e_(p.id)}</td><td>${e_(p.nom)} ${e_(p.prenoms)}</td><td>${e_(p.village || '')}</td><td>${e_(p.sexe || '')}</td><td></td></tr>`).join('')
        : ins.map((n, i) => `<tr><td>${i + 1}</td><td>Inspecteur</td><td>${e_(n)}</td><td></td><td></td><td></td></tr>`).join('');
      return `<div class="gx-pv"><div class="gx-pv-h"><div><b>${e_(S.cfg.structure || '')}</b><br><span>${e_(S.cfg.code || '')}</span></div><div style="text-align:right"><b>PV-${e_(f.id)}</b><br><span>PLAN-FOR-RA-01 · Manuel 4.9</span></div></div>
        <h2>Procès-verbal de session de formation</h2>
        <table class="gx-t"><tbody>
        <tr><th>Thème</th><td>${e_(t.n)}. ${e_(t.titre)}</td></tr>
        <tr><th>Public visé</th><td>${e_(t.public)}</td></tr>
        <tr><th>Date</th><td>${dfr(f.date)}</td></tr><tr><th>Lieu</th><td>${e_(f.lieu || '—')}</td></tr>
        <tr><th>Durée prévue</th><td>${e_(t.duree || '—')}</td></tr><tr><th>Formateur</th><td>${e_(f.formateur || '—')}</td></tr>
        <tr><th>Participants</th><td>${ps.length ? `${ps.length} membre(s) : ${hom} homme(s), ${fem} femme(s)` : ins.length + ' inspecteur(s)'}</td></tr>
        <tr><th>Évaluation</th><td>${f.testAvant != null ? `Test avant : ${f.testAvant} % · Test après : ${f.testApres ?? '—'} %${prog != null ? ` · Progression : ${prog >= 0 ? '+' : ''}${prog} points` : ''}` : 'Test non renseigné'}</td></tr>
        <tr><th>Preuves jointes</th><td>${pieces.length ? pieces.map(p => e_(SORTES_FOR[p.sorte] || p.sorte) + ' : ' + e_(p.nom)).join('<br>') : 'Aucune'}</td></tr>
        <tr><th>Dossier</th><td>${complet(f) ? 'Complet (liste de présence et photo déposées)' : 'Incomplet : il manque ' + manque(f).join(' et ')}</td></tr>
        </tbody></table>
        <h3>Liste des présents</h3>
        <table class="gx-t"><thead><tr><th>N°</th><th>Code</th><th>Nom et prénoms</th><th>Village</th><th>Sexe</th><th>Émargement</th></tr></thead><tbody>${lignes || '<tr><td colspan="6">Aucun participant enregistré.</td></tr>'}</tbody></table>
        <h3>Observations et difficultés</h3><p>${e_(f.observations || '—').replace(/\n/g, '<br>')}</p>
        <h3>Recommandations et suites à donner</h3><p>${e_(f.recommandations || '—').replace(/\n/g, '<br>')}</p>
        <div class="gx-pv-sig"><div>Le formateur<br><br><br>${e_(f.formateur || '')}</div><div>Le responsable du SGI<br><br><br>${e_(S.cfg.rsi || '')}</div><div>Le président du conseil d’administration<br><br><br></div></div>
        <p class="gx-muted">PV établi automatiquement par GEC-CI Pro le ${new Date().toLocaleDateString('fr-FR')} à partir de la session ${e_(f.id)}. Il fait foi une fois imprimé, signé et redéposé dans le dossier de la session.</p></div>`;
    }
    GX.pvHTML = pvHTML;
    const stPV = document.createElement('style');
    stPV.textContent = `.gx-pv{background:var(--surface,#fff);color:inherit;border:1px solid var(--line,#d7dde6);border-radius:12px;padding:18px}.gx-pv h2{text-align:center;margin:14px 0;font-size:18px;text-transform:uppercase;letter-spacing:.03em}.gx-pv h3{font-size:15px;margin:16px 0 6px}
.gx-pv-h{display:flex;justify-content:space-between;gap:12px;border-bottom:2px solid #D9B23A;padding-bottom:8px;font-size:13px}.gx-pv-sig{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:22px;font-size:13px;text-align:center}.gx-pv-sig div{border-top:1px solid var(--line,#d7dde6);padding-top:6px}
.gx-tabs{display:flex;gap:6px;margin:6px 0 12px}.gx-tabs button{font:inherit;font-size:14px;padding:8px 14px;border-radius:9px;border:1px solid var(--line,#d7dde6);background:var(--surface,#fff);color:inherit;cursor:pointer}.gx-tabs button.on{background:#0A1628;color:#fff;border-color:#0A1628}
.gx-alerte{border-left:4px solid #B42318;background:var(--surface2,#fdf2f1);padding:10px 12px;border-radius:8px;margin:10px 0;font-size:14px}`;
    document.head.appendChild(stPV);
    ACT.gxForImprimer = (el) => {
      const f = forDe(el.dataset.id); if (!f) return;
      const w = window.open('', '_blank'); if (!w) return msg('Autorisez l’ouverture de fenêtres pour imprimer le PV.', true);
      w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>PV-${e_(f.id)}</title><style>body{font-family:Arial,sans-serif;color:#0A1628;margin:24px}${stPV.textContent}.gx-t{width:100%;border-collapse:collapse;font-size:13px}.gx-t th,.gx-t td{text-align:left;padding:6px;border:1px solid #ccd3dc}.gx-muted{color:#5b6b7f;font-size:12px}</style></head><body>${pvHTML(f)}</body></html>`);
      w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (x) { } }, 300);
    };

    // page : onglets Sessions / Procès-verbaux, lignes cliquables, statut du dossier calculé sur les pièces
    const PF0 = PAGES.formation;
    PAGES.formation = function (d) {
      let h = String(PF0.apply(this, arguments)); if (/Module réservé/.test(h)) return h;
      h = h.replace(/<tr><td class="code">([^<]+)<\/td>([\s\S]*?)<span class="chip (?:ok|warn)">(?:Dossier complet|Preuve à compléter)<\/span><\/td><\/tr>/g, (m, id, mid) => {
        const f = forDe(id); if (!f) return m;
        const etat = complet(f) ? chip('Dossier complet', 'ok') : chip(f.demo ? 'Preuve à compléter' : 'Il manque ' + manque(f).join(' et '), f.demo ? 'warn' : 'bad');
        return `<tr class="clk" tabindex="0" data-act="gxForOuvrir" data-id="${e_(id)}"><td class="code">${id}</td>${mid}${etat}${(f.pieces || []).length ? `<div class="note">${f.pieces.length} document(s)</div>` : ''}</td></tr>`; });
      const att = enAttente(); const onglet = S.gxForTab || 'sessions';
      const tabs = `<div class="gx-tabs"><button type="button" data-act="gxForTab" data-t="sessions" class="${onglet === 'sessions' ? 'on' : ''}">Sessions</button><button type="button" data-act="gxForTab" data-t="pv" class="${onglet === 'pv' ? 'on' : ''}">Procès-verbaux (PV)</button></div>`;
      const alerte = att.length ? `<div class="gx-alerte"><b>${att.length} session(s) attendent leurs preuves.</b> Une nouvelle session ne peut être enregistrée qu’après le dépôt de la liste de présence signée et de la photo de la session précédente. ${att.map(f => `<a class="link" data-act="gxForOuvrir" data-id="${e_(f.id)}" style="cursor:pointer;text-decoration:underline">${e_(f.id)}</a>`).join(', ')}</div>` : '';
      const i0 = h.indexOf('<div class="toolbar"><h2 style="margin:0;font-size:17px">Sessions</h2>');
      if (onglet === 'pv') {
        const liste = (S.data.formations || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
        const sel = forDe(S.gxForPv) || liste[0];
        const corps = liste.length ? `<div class="toolbar"><label>Session <select class="inp" data-gx-pv-sel>${liste.map(f => `<option value="${e_(f.id)}" ${sel && f.id === sel.id ? 'selected' : ''}>${e_(f.id)} · ${dfr(f.date)} · thème ${e_(f.theme)}</option>`).join('')}</select></label><span class="sp"></span><button class="btn" data-act="gxForOuvrir" data-id="${e_(sel.id)}">Ouvrir le dossier</button><button class="btn primary" data-act="gxForImprimer" data-id="${e_(sel.id)}">Imprimer ou enregistrer en PDF</button></div>${pvHTML(sel)}` : '<p class="note">Aucune session enregistrée : le PV se crée tout seul dès qu’une session est enregistrée.</p>';
        return (i0 > 0 ? h.slice(0, i0) : h) + tabs + `<div class="card"><h2>Procès-verbaux générés automatiquement <span class="sub">un PV par session, à imprimer, faire signer et redéposer dans le dossier</span></h2>${corps}</div>`;
      }
      return i0 > 0 ? h.slice(0, i0) + tabs + alerte + h.slice(i0) : tabs + alerte + h;
    };
    ACT.gxForTab = (el) => { S.gxForTab = el.dataset.t; render(); };
    document.addEventListener('change', (ev) => { const s = ev.target.closest && ev.target.closest('[data-gx-pv-sel]'); if (s) { S.gxForPv = s.value; render(); } });

    // le formulaire de création ne demande plus de cocher « photos archivées » : on dépose les vraies pièces juste après
    if (typeof formForm === 'function') {
      const FF0 = formForm;
      formForm = function () { return FF0().replace(/<label class="chk wide"><input type="checkbox" id="f-ph"> Photos datées et liste signée archivées<\/label>/, '<p class="note wide">Après l’enregistrement, le dossier de la session s’ouvre : déposez la liste de présence signée et la photo de la formation. Sans elles, aucune autre session ne pourra être enregistrée.</p>'); };
    }
    const bloque = () => { const a = enAttente(); if (!a.length) return false; msg(`Déposez d’abord la liste de présence signée et la photo de la session ${a[0].id}.`, true); ACT.gxForOuvrir({ dataset: { id: a[0].id } }); return true; };
    const NF0 = ACT.newForm;
    ACT.newForm = function () { if (bloque()) return; return NF0.apply(this, arguments); };
    const SF0 = ACT.saveForm;
    ACT.saveForm = async function () {
      if (bloque()) return;
      const avant = new Set((S.data.formations || []).map(f => f.id));
      await SF0.apply(this, arguments);
      const nv = (S.data.formations || []).find(f => !avant.has(f.id));
      if (nv && S.mode === 'db') { ACT.gxForOuvrir({ dataset: { id: nv.id } }); }
    };

    // dossier d'une session
    ACT.gxForOuvrir = (el) => {
      const f = forDe(el.dataset.id); if (!f) return;
      const t = theme(f.theme); const peut = canWrite() && S.mode === 'db';
      const coche = (ok, txt) => `<div>${ok ? '<span class="gx-ok">✓</span>' : '<span class="gx-bad">✗</span>'} ${txt}</div>`;
      S.editing = { gxFor: f.id };
      drawer('Session ' + f.id + ' · dossier de formation', `<p><b>${e_(t.n)}. ${e_(t.titre)}</b><br><span class="note">${dfr(f.date)} · ${e_(f.lieu || 'lieu non indiqué')} · formateur : ${e_(f.formateur || 'non indiqué')} · ${nbPresents(f)} présent(s)</span></p>
        <div class="card"><h2>Preuves obligatoires</h2>${coche(aPiece(f, 'presence'), 'Liste de présence signée (scan ou photo lisible)')}${coche(aPiece(f, 'photo'), 'Photo de la formation (groupe au travail, date visible si possible)')}
        ${f.demo ? '<p class="note">Session d’exemple : les pièces jointes demandent une session réelle enregistrée dans la base.</p>' : ''}
        ${GX.listeHTML(f.pieces, SORTES_FOR)}
        <div class="toolbar" style="margin-top:8px">${selSorte('gx-s-for', SORTES_FOR)}<button class="btn small" data-act="gxForPiece" ${peut && !f.demo ? '' : 'disabled'}>Ajouter un fichier</button><button class="btn small" data-act="gxForListe" ${peut && !f.demo ? '' : 'disabled'}>Cocher les présents depuis un fichier Excel</button></div>
        <p class="note">Un document déposé ne peut plus être modifié ni supprimé. Le fichier Excel ne remplace pas la liste signée : il sert seulement à cocher les présents à partir de leur code membre ou de leur nom.</p></div>
        <div class="card"><h2>Pour le PV</h2><div class="form"><label class="wide">Observations et difficultés<textarea class="inp" id="gx-f-obs" rows="3">${e_(f.observations || '')}</textarea></label><label class="wide">Recommandations et suites à donner<textarea class="inp" id="gx-f-rec" rows="3">${e_(f.recommandations || '')}</textarea></label></div></div>`,
        'gxForSave', `<button class="btn" data-act="gxForVoirPv" data-id="${e_(f.id)}">Voir le PV</button>`);
    };
    GX.ouvrirRef.formation = (id) => ACT.gxForOuvrir({ dataset: { id } });
    ACT.gxForVoirPv = (el) => { S.gxForTab = 'pv'; S.gxForPv = el.dataset.id; closeDrawer(); if (S.page !== 'formation') go('formation'); else render(); };
    async function majFor(f, texte) {
      try { await GX.ecrireDoc('formations', f); if (texte) msg(texte); return true; } catch (x) { msg('Enregistrement refusé : ' + x.message, true); return false; }
    }
    ACT.gxForSave = async () => {
      const id = S.editing && S.editing.gxFor; const f = forDe(id); if (!f) return closeDrawer();
      const o = { ...f, observations: val('gx-f-obs'), recommandations: val('gx-f-rec'), maj: todayISO };
      if (await majFor(o, 'Session ' + f.id + ' enregistrée.')) closeDrawer();
    };
    ACT.gxForPiece = async () => {
      const id = S.editing && S.editing.gxFor; const f = forDe(id); if (!f) return;
      const sorte = (document.getElementById('gx-s-for') || {}).value || 'autre';
      const acc = sorte === 'photo' ? '.jpg,.jpeg,.png,.webp' : '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx';
      const fs = await GX.choisir(acc, true); if (!fs.length) return;
      const pieces = (f.pieces || []).slice(); let ok = 0;
      for (const fi of fs) {
        if (sorte === 'photo' && !/^image\//.test(fi.type || '') && !/\.(jpe?g|png|webp)$/i.test(fi.name)) { msg(`« ${fi.name} » n’est pas une photo.`, true); continue; }
        try { const m = await GX.envoyer('formations', f.id, fi); pieces.push({ ...m, sorte }); ok++; } catch (x) { msg(x.message || String(x), true); }
      }
      if (!ok) return;
      const etaitComplet = complet(f);
      const o = { ...f, pieces, maj: todayISO }; o.photos = complet(o); if (o.photos && !o.complet_le) o.complet_le = new Date().toISOString();
      if (!(await majFor(o, ok + ' document(s) ajouté(s) à la session ' + f.id + '.'))) return;
      if (o.photos && !etaitComplet && GX.role !== 'admin') GX.notifier({ type: 'formation', titre: `Formation ${f.id} : dossier complet`, detail: `${theme(f.theme).n}. ${theme(f.theme).titre} · ${dfr(f.date)} · ${nbPresents(f)} présent(s). Liste de présence et photo déposées.`, page: 'formation', ref: f.id });
      ACT.gxForOuvrir({ dataset: { id: f.id } });
    };
    ACT.gxForListe = async () => {
      const id = S.editing && S.editing.gxFor; const f = forDe(id); if (!f) return;
      const fs = await GX.choisir('.xlsx,.csv', false); if (!fs.length) return;
      let feuilles; try { feuilles = await GX.lireFichier(fs[0]); } catch (x) { return msg(x.message || String(x), true); }
      const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const parCode = {}, parNom = {};
      (S.data.producteurs || []).forEach(p => { parCode[norm(p.id)] = p.id; if (p.code) parCode[norm(p.code)] = p.id; parNom[norm(p.nom + ' ' + p.prenoms)] = p.id; parNom[norm(p.prenoms + ' ' + p.nom)] = p.id; });
      const trouves = new Set(f.participants || []); let lignes = 0, nouveaux = 0;
      for (const fe of feuilles) for (const l of fe.lignes) {
        let id = null; const cells = l.map(norm).filter(Boolean); if (!cells.length) continue;
        for (const c of cells) if (parCode[c]) { id = parCode[c]; break; }
        if (!id) for (let i = 0; i < cells.length && !id; i++) id = parNom[cells[i]] || (cells[i + 1] ? parNom[cells[i] + ' ' + cells[i + 1]] : null) || null;
        if (id) { lignes++; if (!trouves.has(id)) { trouves.add(id); nouveaux++; } }
      }
      if (!lignes) return msg('Aucun membre reconnu dans ce fichier : il faut une colonne avec le code membre ou le nom et les prénoms.', true);
      const o = { ...f, participants: [...trouves], maj: todayISO };
      if (await majFor(o, `${lignes} membre(s) reconnu(s), ${nouveaux} ajouté(s) à la liste des présents.`)) ACT.gxForOuvrir({ dataset: { id: f.id } });
    };
  }

  /* =================================================================
     Lot 5 · réclamations : mécanisme complet (exigence 1.5.1) et
     Protocole de résolution de l'Annexe sociale v1.3 (A-08-SCRL-B-CH,
     en vigueur depuis le 1er mars 2026) pour les atteintes aux droits
     ================================================================= */
  if (PAGES.plaintes && ACT.savePl && typeof plForm === 'function') {
    if (typeof COLS !== 'undefined' && !COLS.includes('plaintes_comite')) { COLS.push('plaintes_comite'); if (!S.data.plaintes_comite) S.data.plaintes_comite = []; }
    const CAT_DROITS = ['Travail des enfants', 'Travail forcé', 'Harcèlement', 'Violence ou harcèlement sexuel', 'Discrimination', 'Travailleurs'];
    const CATS = ['Pesée', 'Paiement', 'Prime', 'Travail des enfants', 'Travail forcé', 'Harcèlement', 'Violence ou harcèlement sexuel', 'Discrimination', 'Travailleurs', 'Environnement', 'Foncier', 'Autre'];
    const SORTES_PL = { fiche: 'Fiche de plainte', pv: 'PV du comité', protection: 'Preuve de mise en protection', reponse: 'Réponse écrite au plaignant', correction: 'Preuve de correction', autre: 'Autre document' };
    const QUESTIONS = [
      'La situation met-elle en danger la vie du travailleur, de l’enfant ou des lanceurs d’alerte ?',
      'S’agit-il d’un cas systémique, c’est-à-dire de plusieurs cas du même problème dans la coopérative ?',
      'La situation peut-elle causer des effets négatifs à vie sur le bien-être de la personne (dommages physiques ou psychologiques) ?',
      'Y a-t-il des preuves que la direction ou un membre du personnel savait et a laissé faire ou approuvé ?'];
    const estDroits = (p) => p.voie ? p.voie === 'droits' : CAT_DROITS.includes(p.categorie);
    const semaines = (n) => n * 7;
    function etapes(p) {
      const d0 = p.date || todayISO;
      const audit = estDroits(p) && p.parAuditeur && p.finAudit;
      const L = estDroits(p) ? [
        { k: 'transmis', n: 1, nom: 'Cas transmis au comité de réclamation', ech: addDays(d0, 2) },
        { k: 'protege', n: 2, nom: 'Mise en sécurité immédiate de la personne', ech: addDays(d0, 2) },
        { k: 'graviteLe', n: 3, nom: 'Test de gravité (4 questions)', ech: addDays(d0, semaines(4)) },
        { k: 'corrigeLe', n: 4, nom: 'Corrections et plan d’actions correctives', ech: audit ? addDays(p.finAudit, semaines(10)) : addDays(d0, semaines(12)) },
        { k: 'actionsLe', n: 5, nom: 'Actions correctives sur les causes', ech: audit ? addDays(p.finAudit, semaines(50)) : addDays(d0, semaines(52)) },
        { k: 'suivi1', n: 6, nom: 'Suivi par le comité', ech: null }]
        : [
        { k: 'accuse', n: 1, nom: 'Accusé de réception', ech: addDays(d0, 7) },
        { k: 'enqueteLe', n: 2, nom: 'Examen par le comité', ech: addDays(d0, 21) },
        { k: 'reponse', n: 3, nom: 'Réponse écrite', ech: addDays(d0, 30) },
        { k: 'communique', n: 4, nom: 'Réponse communiquée au plaignant', ech: addDays(d0, 30) }];
      return L.map(e => { const fait = p[e.k] || ''; const retard = e.ech && (fait ? fait > e.ech : todayISO > e.ech); return { ...e, fait, retard, etat: fait ? (retard ? 'Fait hors délai' : 'Fait') : (retard ? 'En retard' : 'À faire') }; });
    }
    const enCours = (p) => etapes(p).find(e => !e.fait);
    const grave = (p) => (p.questions || []).some(x => x === 'oui');
    GX.plEtapes = etapes;
    const comite = () => (S.data.plaintes_comite || []).find(c => c.id === 'COMITE') || { id: 'COMITE', membres: [], canaux: [] };

    // formulaire : catégories des droits, étapes, test de gravité, protection, réponse au plaignant, documents
    const PF1 = plForm;
    plForm = function (p) {
      let h = PF1(p); p = p || {};
      h = h.replace(/<select class="inp" id="l-cat"[^>]*>[\s\S]*?<\/select>/, selH('l-cat', CATS, p.categorie || 'Pesée'));
      h = h.replace(/<label>Accusé de réception le[\s\S]*?<label>Statut/, '<label>Statut');
      const dt = (id, v) => `<input class="inp" type="date" id="${id}" value="${e_(v || '')}">`;
      const tx = (id, v, ph) => `<textarea class="inp" id="${id}" rows="2" placeholder="${e_(ph || '')}">${e_(v || '')}</textarea>`;
      const voie = estDroits(p) ? 'droits' : 'ordinaire';
      const et = p.id ? etapes(p) : [];
      const fiche = et.length ? `<table class="gx-t"><thead><tr><th>Étape</th><th>Échéance</th><th>Fait le</th><th>État</th></tr></thead><tbody>${et.map(e => `<tr><td>${e.n}. ${e_(e.nom)}</td><td>${e.ech ? dfr(e.ech) : 'tout au long'}</td><td>${e.fait ? dfr(e.fait) : '—'}</td><td>${chip(e.etat, e.etat === 'Fait' ? 'ok' : e.etat === 'À faire' ? 'info' : 'bad')}</td></tr>`).join('')}</tbody></table>` : '';
      const droits = `<div class="card" data-gx-voie="droits" ${voie === 'droits' ? '' : 'hidden'}><h2>Protocole de résolution <span class="sub">Annexe sociale Rainforest Alliance v1.3, en vigueur depuis le 1er mars 2026</span></h2>
        <p class="note">Pour toute atteinte aux droits humains ou aux droits du travail. Les délais courent à partir de la réception de la plainte.</p>
        <div class="form"><label>1. Transmis au comité le (48 h)${dt('gx-pl-transmis', p.transmis)}</label><label>2. Personne mise en sécurité le (48 h)${dt('gx-pl-protege', p.protege)}</label>
        <label class="wide">Mesures de protection prises (avec le consentement de la personne)${tx('gx-pl-mesures', p.mesures, 'ex. retrait immédiat de l’enfant du travail dangereux, accompagnement par un spécialiste')}</label></div>
        <h3 style="font-size:15px;margin:12px 0 6px">3. Test de gravité (4 semaines)</h3>
        ${QUESTIONS.map((q, i) => `<div class="gx-row" style="margin:4px 0"><span style="flex:1">${i + 1}. ${e_(q)}</span>${selH('gx-pl-q' + i, ['', 'non', 'oui'], (p.questions || [])[i] || '')}</div>`).join('')}
        <div class="form"><label>Test fait le${dt('gx-pl-graviteLe', p.graviteLe)}</label><label class="chk"><input type="checkbox" id="gx-pl-autorites" ${p.autorites ? 'checked' : ''}> Autorités locales saisies avec le consentement du plaignant</label></div>
        <p class="note">Un seul « oui » rend le cas grave : l’enquête se poursuit. Si toutes les réponses sont « non », le comité conclut l’enquête et décide de la remédiation.</p>
        <div class="form"><label>4. Corrections faites le (12 semaines)${dt('gx-pl-corrigeLe', p.corrigeLe)}</label><label class="wide">Corrections et plan d’actions correctives${tx('gx-pl-corrections', p.corrections)}</label>
        <label class="wide">Cause profonde identifiée${tx('gx-pl-cause', p.cause)}</label>
        <label>5. Actions correctives terminées le (52 semaines)${dt('gx-pl-actionsLe', p.actionsLe)}</label><label class="wide">Actions sur les causes${tx('gx-pl-actions', p.actions)}</label>
        <label>6. Suivi n° 1 le${dt('gx-pl-suivi1', p.suivi1)}</label><label>Suivi n° 2 le${dt('gx-pl-suivi2', p.suivi2)}</label>
        <label class="chk wide"><input type="checkbox" id="gx-pl-audit" ${p.parAuditeur ? 'checked' : ''}> Cas relevé par l’auditeur pendant un audit (délais : 10 et 50 semaines après le dernier jour d’audit)</label><label>Dernier jour d’audit${dt('gx-pl-finAudit', p.finAudit)}</label></div></div>`;
      const ord = `<div class="card" data-gx-voie="ordinaire" ${voie === 'ordinaire' ? '' : 'hidden'}><h2>Traitement de la réclamation <span class="sub">délais de la procédure PR-PLA-RA-01</span></h2>
        <div class="form"><label>Accusé de réception le (7 jours)${dt('l-acc', p.accuse)}</label><label>Examen par le comité le${dt('gx-pl-enqueteLe', p.enqueteLe)}</label>
        <label class="wide">Constat et décision du comité${tx('gx-pl-decision', p.decision)}</label><label>Réponse écrite le (30 jours)${dt('l-rep', p.reponse)}</label></div></div>`;
      const commun = `<div class="card"><h2>Retour au plaignant et protection</h2><div class="form">
        <label>Réponse communiquée au plaignant le${dt('gx-pl-communique', p.communique)}</label><label>Moyen${selH('gx-pl-moyen', ['', 'Rencontre en personne', 'Délégué de village', 'Téléphone / WhatsApp', 'Courrier', 'Affichage anonyme'], p.moyen || '')}</label>
        <label>Langue utilisée<input class="inp" id="gx-pl-langue" value="${e_(p.langue || '')}" placeholder="ex. baoulé, dioula, français"></label><label>Satisfaction du plaignant${selH('gx-pl-satisf', ['', 'Satisfait', 'Partiellement satisfait', 'Non satisfait', 'Non joignable (anonyme)'], p.satisf || '')}</label>
        <label class="chk wide"><input type="checkbox" id="gx-pl-represailles" ${p.represailles ? 'checked' : ''}> Le plaignant a été informé qu’il est protégé contre toute représaille</label><label>Contrôle de non-représailles le${dt('gx-pl-nonrep', p.nonrep)}</label></div></div>`;
      const docs = p.id ? `<div class="card"><h2>Documents</h2>${GX.listeHTML(p.pieces, SORTES_PL)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-pl', SORTES_PL)}<button class="btn small" data-act="gxPlPiece" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button></div><p class="note">Fiche signée, PV du comité, réponse écrite, preuves des corrections. Pas de nom dans le nom du fichier si la plainte est confidentielle.</p></div>` : '<p class="note">Les documents se déposent après le premier enregistrement.</p>';
      return h.replace(/<\/label><\/div>\s*<p class="note">Les cas d’enfants/, () => `</label><label class="wide">Voie de traitement${selH('gx-pl-voie', [['ordinaire', 'Procédure ordinaire (pesée, paiement, prime, environnement…)'], ['droits', 'Protocole de résolution : atteinte aux droits humains ou du travail']], voie)}</label></div>${fiche}${droits}${ord}${commun}${docs}<p class="note">Les cas d’enfants`);
    };
    document.addEventListener('change', (ev) => {
      const t = ev.target; if (!t || !t.id) return;
      if (t.id === 'l-cat') { const v = document.getElementById('gx-pl-voie'); if (v) { v.value = CAT_DROITS.includes(t.value) ? 'droits' : 'ordinaire'; v.dispatchEvent(new Event('change', { bubbles: true })); } }
      if (t.id === 'gx-pl-voie') document.querySelectorAll('[data-gx-voie]').forEach(c => { c.hidden = c.dataset.gxVoie !== t.value; });
    });

    function lirePl(ed) {
      const date = val('l-date') || todayISO; const voie = val('gx-pl-voie') || 'ordinaire';
      const questions = [0, 1, 2, 3].map(i => val('gx-pl-q' + i));
      return { ...(ed || {}), id: ed?.id || nextId(S.data.plaintes, 'REC-' + yearOf(date) + '-', 4), date, canal: val('l-canal'), categorie: val('l-cat'), anonyme: chk('l-anon'), objet: val('l-obj'), statut: val('l-st'), voie,
        accuse: val('l-acc'), reponse: val('l-rep'), enqueteLe: val('gx-pl-enqueteLe'), decision: val('gx-pl-decision'),
        transmis: val('gx-pl-transmis'), protege: val('gx-pl-protege'), mesures: val('gx-pl-mesures'), questions, graviteLe: val('gx-pl-graviteLe'), autorites: chk('gx-pl-autorites'),
        corrigeLe: val('gx-pl-corrigeLe'), corrections: val('gx-pl-corrections'), cause: val('gx-pl-cause'), actionsLe: val('gx-pl-actionsLe'), actions: val('gx-pl-actions'), suivi1: val('gx-pl-suivi1'), suivi2: val('gx-pl-suivi2'),
        parAuditeur: chk('gx-pl-audit'), finAudit: val('gx-pl-finAudit'),
        communique: val('gx-pl-communique'), moyen: val('gx-pl-moyen'), langue: val('gx-pl-langue'), satisf: val('gx-pl-satisf'), represailles: chk('gx-pl-represailles'), nonrep: val('gx-pl-nonrep'),
        gravite: questions.includes('oui') ? 'Grave' : (val('l-grav') || 'Normale'), maj: todayISO };
    }
    function bloquants(p) {
      const m = [];
      if (p.voie === 'droits') {
        if (p.graviteLe && p.questions.some(x => !x)) m.push('répondez aux 4 questions du test de gravité');
        if (p.statut === 'Fermé') {
          if (!p.transmis) m.push('la date de transmission au comité');
          if (!p.protege) m.push('la date de mise en sécurité');
          if (!p.graviteLe) m.push('le test de gravité');
          if (!p.corrigeLe || !p.corrections) m.push('les corrections');
          if (grave(p) && (!p.actionsLe || !p.actions || !p.cause)) m.push('la cause profonde et les actions correctives (cas grave)');
          if (!p.suivi1) m.push('au moins un suivi par le comité');
        }
      } else if (p.statut === 'Fermé') {
        if (!p.reponse) m.push('la date de réponse écrite');
      }
      if (p.statut === 'Fermé') { if (!p.communique && !p.anonyme) m.push('la date à laquelle la réponse a été communiquée au plaignant'); if (!p.represailles) m.push('la confirmation que le plaignant connaît sa protection contre les représailles'); }
      return m;
    }
    ACT.savePl = async () => {
      if (!val('l-obj')) return toast('Décrivez l’objet de la réclamation.', true);
      const ed = S.editing; const p = lirePl(ed); const m = bloquants(p);
      if (m.length) return toast((p.statut === 'Fermé' ? 'Clôture impossible, il manque : ' : 'À compléter : ') + m.join(' ; ') + '.', true);
      const nouveau = !ed;
      if (!(await put('plaintes', p))) return;
      toast('Réclamation ' + p.id + ' enregistrée.' + (grave(p) ? ' Cas grave : l’enquête se poursuit.' : '')); closeDrawer();
      if (GX.role !== 'admin' && p.voie === 'droits' && (nouveau || (grave(p) && !(ed && (ed.questions || []).includes('oui')))))
        GX.notifier({ type: 'reclamation', titre: `Réclamation ${p.id} : ${grave(p) ? 'cas grave' : 'atteinte aux droits'} (${p.categorie})`, detail: `Reçue le ${dfr(p.date)}. Protocole de résolution : transmission et mise en sécurité sous 48 h, test de gravité sous 4 semaines.`, page: 'plaintes', ref: p.id });
    };
    GX.ouvrirRef.plaintes = (id) => ACT.editPl({ dataset: { id } });
    ACT.gxPlPiece = async () => {
      const ed = S.editing; if (!ed || !ed.id) return;
      const cur = (S.data.plaintes || []).find(x => x.id === ed.id) || ed;
      const sorte = (document.getElementById('gx-s-pl') || {}).value || 'autre';
      const r = await ajouterPieces('plaintes', cur, sorte); if (r) ACT.editPl({ dataset: { id: r.id } });
    };

    // comité de réclamation (exigence 1.5.1 : représentants des membres ou des travailleurs)
    ACT.gxPlComite = () => {
      const c = comite(); const L = (c.membres || []).concat([{}, {}]).slice(0, Math.max(5, (c.membres || []).length + 2));
      S.editing = { gxComite: true };
      drawer('Comité de réclamation', `<p class="note">L’exigence 1.5.1 demande que des représentants des membres du groupe ou des travailleurs fassent partie du comité. L’Annexe sociale demande que ses membres soient formés à leur rôle.</p>
        <table class="gx-t"><thead><tr><th>Nom</th><th>Rôle</th><th>Représente</th><th>Sexe</th><th>Formé le</th></tr></thead><tbody>${L.map((m, i) => `<tr><td><input class="inp" id="gx-cm-n${i}" value="${e_(m.nom || '')}"></td><td><input class="inp" id="gx-cm-r${i}" value="${e_(m.role || '')}" placeholder="président, secrétaire…"></td><td>${selH('gx-cm-p' + i, ['', 'Membres producteurs', 'Travailleurs', 'Direction', 'Femmes', 'Jeunes', 'Communauté'], m.represente || '')}</td><td>${selH('gx-cm-s' + i, ['', 'F', 'H'], m.sexe || '')}</td><td><input class="inp" type="date" id="gx-cm-f${i}" value="${e_(m.forme || '')}"></td></tr>`).join('')}</tbody></table>
        <div class="form"><label class="wide">Canaux ouverts aux plaignants (un par ligne)<textarea class="inp" id="gx-cm-canaux" rows="4">${e_((c.canaux || []).join('\n'))}</textarea></label>
        <label class="wide">Langues acceptées<input class="inp" id="gx-cm-langues" value="${e_(c.langues || '')}" placeholder="ex. français, baoulé, dioula, sénoufo"></label>
        <label>Affichage illustré en place depuis le<input class="inp" type="date" id="gx-cm-affiche" value="${e_(c.affiche || '')}"></label></div>`, 'gxPlComiteSave');
    };
    ACT.gxPlComiteSave = async () => {
      const membres = []; for (let i = 0; i < 40; i++) { const n = document.getElementById('gx-cm-n' + i); if (!n) break; if (!n.value.trim()) continue; membres.push({ nom: n.value.trim(), role: val('gx-cm-r' + i), represente: val('gx-cm-p' + i), sexe: val('gx-cm-s' + i), forme: val('gx-cm-f' + i) }); }
      const c = { ...comite(), membres, canaux: val('gx-cm-canaux').split('\n').map(s => s.trim()).filter(Boolean), langues: val('gx-cm-langues'), affiche: val('gx-cm-affiche'), maj: todayISO };
      if (await put('plaintes_comite', c)) { toast('Comité de réclamation enregistré.'); closeDrawer(); }
    };

    const PL0 = PAGES.plaintes;
    PAGES.plaintes = function (d) {
      const h = String(PL0.apply(this, arguments)); if (/Module réservé/.test(h)) return h;
      const c = comite(); const M = c.membres || [];
      const repr = M.some(m => m.represente === 'Membres producteurs' || m.represente === 'Travailleurs');
      const forme = M.filter(m => m.forme).length;
      const manques = [!M.length ? 'aucun membre enregistré' : '', M.length && !repr ? 'aucun représentant des membres ou des travailleurs' : '', M.length && forme < M.length ? (M.length - forme) + ' membre(s) non formé(s)' : '', !(c.canaux || []).length ? 'aucun canal décrit' : ''].filter(Boolean);
      const carteComite = `<div class="card"><h2>Comité de réclamation <span class="sub">exigence 1.5.1 · Annexe sociale v1.3</span></h2>
        ${M.length ? `<p>${M.map(m => `${e_(m.nom)}${m.role ? ' (' + e_(m.role) + ')' : ''}${m.represente ? ' · ' + e_(m.represente) : ''}`).join(' ; ')}</p>` : ''}
        <p>${manques.length ? chip('À compléter : ' + manques.join(', '), 'bad') : chip('Comité complet : représentants des membres, membres formés, canaux décrits', 'ok')} ${M.length ? chip(M.filter(m => m.sexe === 'F').length + ' femme(s) sur ' + M.length, 'gold') : ''}</p>
        ${(c.canaux || []).length ? `<p class="note">Canaux : ${c.canaux.map(e_).join(' · ')}${c.langues ? ' · langues : ' + e_(c.langues) : ''}</p>` : ''}
        <button class="btn small" data-act="gxPlComite" ${canWrite() ? '' : 'disabled'}>Modifier le comité</button></div>`;
      const ouverts = (S.data.plaintes || []).filter(p => p.statut !== 'Fermé');
      const lignes = ouverts.map(p => ({ p, e: enCours(p) })).filter(x => x.e).sort((a, b) => String(a.e.ech || '9').localeCompare(String(b.e.ech || '9')));
      const retards = lignes.filter(x => x.e.retard);
      const suivi = `<div class="card"><h2>Étapes en cours <span class="sub">${lignes.length} réclamation(s) ouverte(s), ${retards.length} en retard</span></h2>${lignes.length ? `<table class="gx-t"><thead><tr><th>N°</th><th>Voie</th><th>Étape en cours</th><th>Échéance</th><th>État</th></tr></thead><tbody>${lignes.map(({ p, e }) => `<tr class="clk" data-act="editPl" data-id="${e_(p.id)}" tabindex="0"><td class="code">${e_(p.id)}</td><td>${estDroits(p) ? chip('Protocole de résolution', 'bad') : 'Ordinaire'}${grave(p) ? ' ' + chip('Grave', 'bad') : ''}</td><td>${e.n}. ${e_(e.nom)}</td><td>${e.ech ? dfr(e.ech) : 'tout au long'}</td><td>${chip(e.etat, e.retard ? 'bad' : 'info')}</td></tr>`).join('')}</tbody></table>` : '<p class="note">Aucune réclamation ouverte.</p>'}</div>`;
      const i0 = h.indexOf('<div class="toolbar"><span class="sp"></span>');
      return i0 > 0 ? h.slice(0, i0) + carteComite + suivi + h.slice(i0) : h + carteComite + suivi;
    };
  }

})();
