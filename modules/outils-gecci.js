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
  const bouton = (act) => `<button class="btn" data-act="${act}" ${peutImporter() ? '' : 'disabled'}>Importer (Excel ou CSV)</button>`;
  const RANG = { 'Non analysé': 0, 'Faible': 1, 'À vérifier': 2, 'Élevé': 3 };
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

  /* ---------------- lots 1 et 2 propres à Rainforest Alliance et Fairtrade (registres cacao) ---------------- */
  if (F === 'ra') {
  const CH_MEMBRES = [
    { k: 'id', l: 'Code membre', aide: 'Si le code existe déjà, la fiche est mise à jour', syn_col: ['code', 'code producteur', 'code membre', 'id producteur', 'matricule', 'farm id', 'farmer id', 'member id'] },
    { k: 'nom', l: 'Nom', requis: true, syn_col: ['nom', 'nom du producteur', 'nom producteur', 'last name', 'farmer name', 'farmer last name', 'surname'] },
    { k: 'prenoms', l: 'Prénoms', syn_col: ['prenom', 'prenoms', 'prenoms du producteur', 'first name', 'farmer first name'] },
    { k: 'sexe', l: 'Sexe', type: 'choix', options: ['M', 'F'], syn: { M: ['h', 'homme', 'masculin', 'male'], F: ['femme', 'feminin', 'female'] }, syn_col: ['genre', 'sexe', 'gender', 'sex'] },
    { k: 'naissance', l: 'Année de naissance', type: 'annee', syn_col: ['annee de naissance', 'date de naissance', 'naissance', 'ne le'] },
    { k: 'village', l: 'Village', syn_col: ['village', 'localite', 'campement', 'section', 'locality', 'community'] },
    { k: 'tel', l: 'Téléphone', syn_col: ['telephone', 'contact', 'tel', 'numero de telephone', 'cellulaire', 'phone', 'phone number'] },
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
    { k: 'producteur', l: 'Membre (code, n° de carte ou nom)', requis: true, syn_col: ['code producteur', 'code membre', 'producteur', 'membre', 'numero carte', 'carte producteur', 'farm id', 'farmer id'] },
    { k: 'id', l: 'Code parcelle', syn_col: ['code parcelle', 'id parcelle', 'parcelle', 'numero parcelle', 'farm unit id', 'unit id', 'plot id'] },
    { k: 'surface', l: 'Superficie mesurée (ha)', type: 'nombre', requis: true, syn_col: ['superficie', 'superficie mesuree', 'surface', 'surface ha', 'superficie ha', 'superficie gps', 'area', 'area ha', 'total area', 'farm unit area'] },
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

  } // fin des lots 1 et 2 cacao

  /* =================================================================
     Lot 10 · plateformes RSPO et Hévéa (famille « palm ») : import du
     registre des producteurs (GMR) et des parcelles depuis Excel,
     pièces jointes des non-conformités et des réclamations,
     notifications à l'administrateur
     ================================================================= */
  if (F === 'palm') {
    const HV = PF === 'hv';
    const statuts = HV ? ['Actif', 'Sous surveillance', 'Suspendu', 'Exclu'] : ['actif', 'suspendu', 'sorti'];
    const CH_PALM_MEMBRES = [
      { k: 'id', l: 'Code producteur', aide: 'Si le code existe déjà, la fiche est mise à jour', syn_col: ['code', 'code producteur', 'code membre', 'id producteur', 'matricule'] },
      { k: 'nom', l: 'Nom', requis: true, syn_col: ['nom', 'nom du producteur', 'nom producteur'] },
      { k: 'prenoms', l: 'Prénoms', syn_col: ['prenom', 'prenoms'] },
      { k: 'sexe', l: 'Sexe', type: 'choix', options: ['M', 'F'], syn: { M: ['h', 'homme', 'masculin'], F: ['femme', 'feminin'] }, syn_col: ['genre', 'sexe'] },
      { k: 'village', l: 'Village', syn_col: ['village', 'localite', 'campement'] },
      { k: 'tel', l: 'Téléphone', syn_col: ['telephone', 'contact', 'tel'] },
      HV ? { k: 'magasin', l: 'Magasin de livraison', syn_col: ['magasin', 'point de collecte'] } : { k: 'site', l: 'Site de livraison', syn_col: ['site', 'site de livraison', 'point de collecte'] },
      { k: 'adhesion', l: HV ? 'Date d’enregistrement' : 'Date d’adhésion', type: 'date', syn_col: ['adhesion', 'date adhesion', 'date d enregistrement'] },
      { k: 'statut', l: 'Statut', type: 'choix', options: statuts },
      ...(HV ? [
        { k: 'naissance', l: 'Année de naissance', type: 'annee', syn_col: ['annee de naissance', 'naissance'] },
        { k: 'statutStructure', l: 'Statut dans la structure', type: 'choix', options: ['Membre', 'Non-membre', 'Fournisseur'] },
        { k: 'exploitation', l: 'Statut d’exploitation', type: 'choix', options: ['Propriétaire exploitant', 'Métayer', 'Gérant', 'Saigneur'] },
        { k: 'saigneurs', l: 'Saigneurs ou métayers liés', type: 'nombre', syn_col: ['saigneurs', 'metayers'] },
        { k: 'piece', l: 'Pièce d’identité vérifiée', type: 'bool' },
        { k: 'consentement', l: 'Consentement données signé', type: 'bool' },
        { k: 'engagement', l: 'Engagement signé', type: 'bool' },
      ] : [
        { k: 'contrat', l: 'Contrat d’adhésion signé', type: 'bool' },
        { k: 'declaration', l: 'Déclaration du petit exploitant signée', type: 'bool' },
        { k: 'consentement', l: 'Consentement données signé', type: 'bool' },
      ]),
    ];
    const CH_PALM_PARC = [
      { k: 'producteur', l: 'Producteur (code ou nom)', requis: true, syn_col: ['code producteur', 'code membre', 'producteur', 'membre'] },
      { k: 'id', l: 'Code parcelle', syn_col: ['code parcelle', 'id parcelle', 'parcelle'] },
      { k: 'surface', l: 'Superficie mesurée (ha)', type: 'nombre', requis: true, syn_col: ['superficie', 'superficie mesuree', 'surface', 'surface ha'] },
      { k: 'annee', l: 'Année de plantation', type: 'annee', syn_col: ['annee de plantation', 'annee plantation', 'annee creation'] },
      { k: 'lat', l: 'Latitude', type: 'gps', syn_col: ['latitude', 'lat', 'y'] },
      { k: 'lon', l: 'Longitude', type: 'gps', syn_col: ['longitude', 'lon', 'long', 'x'] },
      { k: 'polygone', l: 'Polygone levé', type: 'bool', syn_col: ['polygone', 'polygone leve'] },
      ...(HV ? [
        { k: 'surfaceDecl', l: 'Superficie déclarée (ha)', type: 'nombre', syn_col: ['superficie declaree', 'surface declaree'] },
        { k: 'foncier', l: 'Statut foncier', type: 'choix', options: ['Titre foncier', 'Certificat foncier', 'Attestation villageoise', 'Contrat de métayage écrit', 'Location', 'Aucun document'] },
        { k: 'risque', l: 'Risque de déforestation', type: 'choix', options: ['Non analysé', 'Faible', 'À vérifier', 'Élevé'], syn: { 'Élevé': ['eleve', 'haut', 'fort'], 'À vérifier': ['moyen', 'a verifier'], 'Faible': ['bas'] } },
        { k: 'statut', l: 'Statut de la parcelle', type: 'choix', options: ['Active', 'Sous surveillance', 'Exclue'] },
        { k: 'usage', l: 'Usage antérieur', syn_col: ['usage anterieur'] },
      ] : [
        { k: 'foncier', l: 'Justificatif foncier', type: 'choix', options: ['Certificat foncier AFOR', 'Attestation villageoise', 'Acte de cession', 'Titre foncier', 'Aucun'] },
        { k: 'alerte', l: 'Alerte SIG', type: 'choix', options: ['Aucune', 'Chevauchement', 'Aire protégée à vérifier', 'Défrichement après nov. 2005', 'Forêt HCS après nov. 2019', 'Bande riparienne'] },
      ]),
    ];
    const verifGps = (o) => {
      if ((o.lat === '' || o.lat == null) !== (o.lon === '' || o.lon == null)) throw new Error('latitude et longitude vont ensemble');
      if (o.lat !== '' && o.lat != null && (+o.lat < 4 || +o.lat > 11 || +o.lon > -2 || +o.lon < -9)) throw new Error('coordonnées hors de Côte d’Ivoire (latitude positive, longitude négative)');
    };
    const cle = (p) => norm([p.nom, p.prenoms, p.village].join(' '));
    const PREF = HV ? 'PR-HV-CI-' : 'PR-CI-';
    function importerMembresPalm() {
      GX.importer({ titre: 'Importer le registre des producteurs', cle: 'membres-' + PF, champs: CH_PALM_MEMBRES, feuille: /gmr|membre|producteur/i,
        preparer: () => { const par = { id: new Map(), nom: new Map() }; S.data.producteurs.forEach(p => { par.id.set(p.id, p); par.nom.set(cle(p), p); }); return { par, vus: new Set(), liste: S.data.producteurs.slice() }; },
        construire: (o, c) => {
          const ex = (o.id && c.par.id.get(o.id)) || c.par.nom.get(cle(o)) || null;
          const id = ex ? ex.id : (o.id || nextId(c.liste, PREF, 6));
          if (c.vus.has(id)) throw new Error(`code ${id} en double dans le fichier`); c.vus.add(id);
          const rec = { ...(ex || {}), id }; if (HV) rec.structure = S.cfg.code;
          Object.entries(o).forEach(([k, v]) => { if (k !== 'id' && v !== '' && v != null) rec[k] = v; });
          if (HV) rec.nom = String(rec.nom || '').toUpperCase();
          if (!rec.statut) rec.statut = statuts[0];
          (HV ? ['piece', 'consentement', 'engagement'] : ['contrat', 'declaration', 'consentement']).forEach(k => { rec[k] = !!rec[k]; });
          rec.importe_le = todayISO; if (!ex) c.liste.push(rec);
          return { rec, maj: !!ex };
        },
        ecrire: (rec) => GX.ecrireDoc('producteurs', rec),
        apres: (b) => { msg(`${b.total - b.echecs.length} producteur(s) importé(s).`); if (GX.role !== 'admin') GX.notifier({ type: 'import', titre: `Import de ${b.total - b.echecs.length} producteur(s)`, detail: `${b.crees} nouveau(x), ${b.maj} mis à jour${b.echecs.length ? ', ' + b.echecs.length + ' refusé(s)' : ''}. Par ${GX.email}.`, page: 'producteurs' }); },
      });
    }
    function importerParcellesPalm() {
      if (!S.data.producteurs.length) return msg('Importez ou saisissez d’abord les producteurs : chaque parcelle doit être rattachée à un producteur.', true);
      GX.importer({ titre: 'Importer des parcelles', cle: 'parcelles-' + PF, champs: CH_PALM_PARC, feuille: /parcel|gps|gmr/i,
        preparer: () => { const mem = { id: new Map(), nom: new Map() }; S.data.producteurs.forEach(p => { mem.id.set(p.id, p); mem.nom.set(norm(p.nom + ' ' + p.prenoms), p); }); return { mem, par: new Map(S.data.parcelles.map(x => [x.id, x])), liste: S.data.parcelles.slice(), vus: new Set() }; },
        construire: (o, c) => {
          const k = String(o.producteur).trim(); const p = c.mem.id.get(k) || c.mem.nom.get(norm(k));
          if (!p) throw new Error(`producteur « ${k} » introuvable`);
          if (!(o.surface > 0)) throw new Error('superficie mesurée absente ou nulle');
          verifGps(o);
          const ex = o.id ? c.par.get(o.id) : null;
          let id = ex ? ex.id : o.id;
          if (!id) { if (HV) id = nextId(c.liste, 'PAR-HV-CI-', 6); else { let n = c.liste.filter(x => x.producteur === p.id).length + 1; id = `${p.id}-P${String(n).padStart(2, '0')}`; while (c.par.has(id) || c.vus.has(id)) { n++; id = `${p.id}-P${String(n).padStart(2, '0')}`; } } }
          if (c.vus.has(id)) throw new Error(`code ${id} en double dans le fichier`); c.vus.add(id);
          const rec = { ...(ex || {}), id, producteur: p.id };
          Object.entries(o).forEach(([kk, v]) => { if (!['id', 'producteur'].includes(kk) && v !== '' && v != null) rec[kk] = v; });
          if (!rec.annee) rec.annee = new Date().getFullYear();
          rec.polygone = !!rec.polygone;
          if (HV) { if (!rec.risque) rec.risque = 'Non analysé'; if (!rec.statut) rec.statut = 'Active'; if (rec.risque === 'Élevé') rec.statut = 'Exclue'; }
          else if (!rec.alerte) rec.alerte = 'Aucune';
          rec.maj = todayISO; if (!ex) c.liste.push(rec);
          return { rec, maj: !!ex };
        },
        ecrire: (rec) => GX.ecrireDoc('parcelles', rec),
        apres: (b) => { msg(`${b.total - b.echecs.length} parcelle(s) importée(s).`); if (GX.role !== 'admin') GX.notifier({ type: 'import', titre: `Import de ${b.total - b.echecs.length} parcelle(s)`, detail: `Par ${GX.email}.`, page: 'parcelles' }); },
      });
    }
    ACT.gxImpProdPalm = () => importerMembresPalm();
    ACT.gxImpParcPalm = () => importerParcellesPalm();
    const btnImp = (act) => `<button class="btn" data-act="${act}" ${peutImporter() ? '' : 'disabled'}>Importer (Excel ou CSV)</button>`;
    const PPm = PAGES.producteurs; PAGES.producteurs = function () { return String(PPm.apply(this, arguments)).replace('<button class="btn primary" data-act="newProd"', btnImp('gxImpProdPalm') + '<button class="btn primary" data-act="newProd"'); };
    if (PAGES.parcelles) { const PAm = PAGES.parcelles; PAGES.parcelles = function () { return String(PAm.apply(this, arguments)).replace('<button class="btn primary" data-act="newParc"', btnImp('gxImpParcPalm') + '<button class="btn primary" data-act="newParc"'); }; }

    // pièces jointes dans les fiches de non-conformité et de réclamation
    const SORTES_NC = { preuve: 'Preuve de correction', photo: 'Photo', rapport: 'Rapport ou fiche', autre: 'Autre document' };
    const SORTES_PL = { plainte: 'Plainte écrite ou fiche de réception', preuve: 'Preuve d’enquête', reponse: 'Réponse au plaignant', autre: 'Autre document' };
    const blocPj = (col, rec, sortes, act) => `<div class="card" style="margin-top:12px"><h2 style="font-size:16px">Documents joints</h2>${GX.listeHTML(rec.pieces, sortes)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-' + col, sortes)}${btnAjout(act, `data-id="${e_(rec.id)}"`)}</div><p class="note">Un document déposé ne peut plus être modifié ni supprimé.</p></div>`;
    const avecPj = (actName, col, sortes, pjAct) => {
      const A0 = ACT[actName]; if (!A0) return;
      ACT[actName] = function (el) { const r = A0.apply(this, arguments); const rec = (S.data[col] || []).find(x => x.id === el.dataset.id); if (rec && S.drawer) { S.drawer = S.drawer.replace('</div><footer>', blocPj(col, rec, sortes, pjAct) + '</div><footer>'); render(); } return r; };
      ACT[pjAct] = async (el) => { const rec = (S.data[col] || []).find(x => x.id === el.dataset.id); if (!rec) return; const sorte = (document.getElementById('gx-s-' + col) || {}).value || 'autre'; const out = await ajouterPieces(col, rec, sorte); if (out) ACT[actName]({ dataset: { id: rec.id } }); };
    };
    avecPj('editNC', 'nc', SORTES_NC, 'gxPjNC');
    avecPj('editPl', 'plaintes', SORTES_PL, 'gxPjPl');
    GX.ouvrirRef.nc = (id) => ACT.editNC && ACT.editNC({ dataset: { id } });
    GX.ouvrirRef.plaintes = (id) => ACT.editPl && ACT.editPl({ dataset: { id } });

    // notifications : nouvelle réclamation, nouvelle non-conformité majeure ou grave
    const nouveau = (col, saveName, test, texte) => { const S0 = ACT[saveName]; if (!S0) return; ACT[saveName] = async function () { const avant = new Set((S.data[col] || []).map(x => x.id)); const r = await S0.apply(this, arguments); if (S.mode === 'db' && GX.role !== 'admin') { const nv = (S.data[col] || []).find(x => !avant.has(x.id)); if (nv && test(nv)) GX.notifier(texte(nv)); } return r; }; };
    nouveau('plaintes', 'savePl', () => true, (p) => ({ type: 'plainte', titre: `Nouvelle réclamation ${p.id}`, detail: `${p.categorie || ''} · ${String(p.objet || '').slice(0, 120)}`, page: 'plaintes', ref: p.id }));
    nouveau('nc', 'saveNC', (n) => /majeure|grave/i.test(n.gravite || ''), (n) => ({ type: 'nc', titre: `Non-conformité ${n.gravite} ${n.id}`, detail: String(n.constat || '').slice(0, 160), page: 'nc', ref: n.id }));
  }

  /* =================================================================
     Lot 3 · preuves documentaires obligatoires, exigence par exigence
     - chaque preuve attendue cochée doit avoir au moins un document déposé ;
     - contrôles automatiques avant la soumission (présence, format, date, doublons) ;
     - dans un chapitre, une exigence se soumet après la précédente ;
     - la soumission notifie l'administrateur ; lui seul confirme « Conforme »
       (contrôle aussi fait par la base de données).
     ================================================================= */
  if (F === 'ra' && typeof PRV !== 'undefined' && PRV.items && PRV.items.length && PAGES.preuves && ACT.openPrv) {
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
  if (PAGES.formation && ACT.saveForm && typeof REF !== 'undefined' && (REF.themes || REF.modules)) {
    const THEMES = REF.themes || REF.modules; const thDe = (f) => f.theme ?? f.module;
    const CODE_FOR = PF === 'ra' || PF === 'ft' ? 'PLAN-FOR-RA-01 · Manuel 4.9' : PF === 'rspo' ? 'PR-FOR-01 · ISH A2.3' : 'Programme de formation · manuel GEC-CI';
    const SORTES_FOR = { presence: 'Liste de présence signée', photo: 'Photo de la formation', pv: 'PV signé', support: 'Support de formation', test: 'Fiches de test', autre: 'Autre document' };
    const forDe = (id) => (S.data.formations || []).find(f => f.id === id);
    const aPiece = (f, s) => (f.pieces || []).some(p => p.sorte === s);
    const complet = (f) => f.demo ? !!f.photos : aPiece(f, 'presence') && aPiece(f, 'photo');
    const manque = (f) => [aPiece(f, 'presence') ? '' : 'la liste de présence signée', aPiece(f, 'photo') ? '' : 'la photo de la formation'].filter(Boolean);
    const enAttente = () => S.mode === 'db' ? (S.data.formations || []).filter(f => !f.demo && !complet(f)).sort((a, b) => String(a.date).localeCompare(String(b.date))) : [];
    const theme = (n) => THEMES.find(m => m.n === +n) || { n, titre: '', public: '', duree: '' };
    const PP = () => by(S.data.producteurs || [], 'id');
    const participantsDe = (f) => (f.participants || []).map(id => PP()[id]).filter(Boolean);
    const inspDe = (f) => String(f.inspecteurs || '').split(',').map(s => s.trim()).filter(Boolean);
    const nbPresents = (f) => (f.participants || []).length || inspDe(f).length;
    GX.forComplet = complet;

    function pvHTML(f) {
      const t = theme(thDe(f)); const ps = participantsDe(f); const ins = inspDe(f);
      const fem = ps.filter(p => p.sexe === 'F').length; const hom = ps.length - fem;
      const tAv = f.testAvant ?? f.avant, tAp = f.testApres ?? f.apres; const prog = tAv != null && tAp != null ? (tAp - tAv) : null;
      const pieces = (f.pieces || []).filter(p => p.sorte !== 'pv');
      const lignes = ps.length ? ps.map((p, i) => `<tr><td>${i + 1}</td><td>${e_(p.id)}</td><td>${e_(p.nom)} ${e_(p.prenoms)}</td><td>${e_(p.village || '')}</td><td>${e_(p.sexe || '')}</td><td></td></tr>`).join('')
        : ins.map((n, i) => `<tr><td>${i + 1}</td><td>Inspecteur</td><td>${e_(n)}</td><td></td><td></td><td></td></tr>`).join('');
      return `<div class="gx-pv"><div class="gx-pv-h"><div><b>${e_(S.cfg.structure || S.cfg.groupe || '')}</b><br><span>${e_(S.cfg.code || '')}</span></div><div style="text-align:right"><b>PV-${e_(f.id)}</b><br><span>${CODE_FOR}</span></div></div>
        <h2>Procès-verbal de session de formation</h2>
        <table class="gx-t"><tbody>
        <tr><th>Thème</th><td>${e_(t.n)}. ${e_(t.titre)}</td></tr>
        <tr><th>Public visé</th><td>${e_(t.public)}</td></tr>
        <tr><th>Date</th><td>${dfr(f.date)}</td></tr><tr><th>Lieu</th><td>${e_(f.lieu || '—')}</td></tr>
        <tr><th>Durée prévue</th><td>${e_(t.duree || '—')}</td></tr><tr><th>Formateur</th><td>${e_(f.formateur || '—')}</td></tr>
        <tr><th>Participants</th><td>${ps.length ? `${ps.length} membre(s) : ${hom} homme(s), ${fem} femme(s)` : ins.length + ' inspecteur(s)'}</td></tr>
        <tr><th>Évaluation</th><td>${tAv != null ? `Test avant : ${tAv} % · Test après : ${tAp ?? '—'} %${prog != null ? ` · Progression : ${prog >= 0 ? '+' : ''}${prog} points` : ''}` : f.test != null ? `Bonnes réponses au test : ${f.test} %` : 'Test non renseigné'}</td></tr>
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
        const corps = liste.length ? `<div class="toolbar"><label>Session <select class="inp" data-gx-pv-sel>${liste.map(f => `<option value="${e_(f.id)}" ${sel && f.id === sel.id ? 'selected' : ''}>${e_(f.id)} · ${dfr(f.date)} · thème ${e_(thDe(f))}</option>`).join('')}</select></label><span class="sp"></span><button class="btn" data-act="gxForOuvrir" data-id="${e_(sel.id)}">Ouvrir le dossier</button><button class="btn primary" data-act="gxForImprimer" data-id="${e_(sel.id)}">Imprimer ou enregistrer en PDF</button></div>${pvHTML(sel)}` : '<p class="note">Aucune session enregistrée : le PV se crée tout seul dès qu’une session est enregistrée.</p>';
        return (i0 > 0 ? h.slice(0, i0) : h) + tabs + `<div class="card"><h2>Procès-verbaux générés automatiquement <span class="sub">un PV par session, à imprimer, faire signer et redéposer dans le dossier</span></h2>${corps}</div>`;
      }
      return i0 > 0 ? h.slice(0, i0) + tabs + alerte + h.slice(i0) : tabs + alerte + h;
    };
    ACT.gxForTab = (el) => { S.gxForTab = el.dataset.t; render(); };
    document.addEventListener('change', (ev) => { const s = ev.target.closest && ev.target.closest('[data-gx-pv-sel]'); if (s) { S.gxForPv = s.value; render(); } });

    // le formulaire de création ne demande plus de cocher « photos archivées » : on dépose les vraies pièces juste après
    if (typeof formForm === 'function') {
      const FF0 = formForm;
      formForm = function () { return FF0().replace(/<label class="chk(?: wide)?"><input type="checkbox" id="f-ph">[^<]*<\/label>/, '<p class="note wide">Après l’enregistrement, le dossier de la session s’ouvre : déposez la liste de présence signée et la photo de la formation. Sans elles, aucune autre session ne pourra être enregistrée.</p>'); };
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
      const t = theme(thDe(f)); const peut = canWrite() && S.mode === 'db';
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
      if (o.photos && !etaitComplet && GX.role !== 'admin') GX.notifier({ type: 'formation', titre: `Formation ${f.id} : dossier complet`, detail: `${theme(thDe(f)).n}. ${theme(thDe(f)).titre} · ${dfr(f.date)} · ${nbPresents(f)} présent(s). Liste de présence et photo déposées.`, page: 'formation', ref: f.id });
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
  if (F === 'ra' && PAGES.plaintes && ACT.savePl && typeof plForm === 'function') {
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

  /* =================================================================
     Lot 6 · travail des enfants et « évaluer et traiter » (exigences
     5.1.1 à 5.1.8), procédure validée par l'administrateur, enquête
     détaillée, Protocole de résolution et lien avec le SSRTE
     ================================================================= */
  if (F === 'ra' && PAGES.cas && ACT.saveCas && typeof casForm === 'function') {
    if (typeof COLS !== 'undefined' && !COLS.includes('aa_systeme')) { COLS.push('aa_systeme'); if (!S.data.aa_systeme) S.data.aa_systeme = []; }
    const SYS = () => (S.data.aa_systeme || []).find(x => x.id === 'SYSTEME') || { id: 'SYSTEME' };
    const PROBLEMES = ['Travail des enfants', 'Travail forcé', 'Discrimination', 'Violence et harcèlement'];
    const ELEMENTS = ['Mise en œuvre efficace des mesures d’atténuation', 'Formation efficace sur les sujets d’évaluer et traiter', 'Coopération efficace avec les acteurs externes', 'Suivi efficace du système', 'Collaboration interne efficace'];
    const SORTES_AA = { procedure: 'Procédure signée', affiche: 'Photo de l’affichage', risques: 'Évaluation des risques', evaluation: 'Évaluation annuelle du système', sensib: 'Preuve de sensibilisation', autre: 'Autre document' };
    const SORTES_CAS = { fiche: 'Fiche d’enquête', protection: 'Preuve de mise en sécurité', ecole: 'Preuve de scolarisation', naissance: 'Extrait de naissance (sans le nom dans le fichier)', suivi: 'Fiche de visite de suivi', autre: 'Autre document' };
    const QUESTIONS_CAS = ['La situation met-elle en danger la vie de l’enfant ou de la personne ?', 'Le cas est-il systémique (plusieurs cas du même problème dans la coopérative) ?', 'La situation peut-elle causer des effets négatifs à vie (physiques ou psychologiques) ?', 'La direction ou un membre du personnel savait-il et a-t-il laissé faire ou approuvé ?'];
    const DANGERS = ['Produits agrochimiques', 'Machette ou faucille', 'Port de charges lourdes', 'Abattage ou brûlage', 'Longues distances à pied', 'Travail de nuit'];
    const ilYa = (iso, mois) => iso && iso >= addDays(todayISO, -Math.round(mois * 30.44));

    // qualification d'un cas de travail des enfants selon les règles ivoiriennes reprises dans le manuel (âges : Code du travail 2015-532 ; travaux légers et dangereux : arrêtés du 2 juin 2017)
    function qualifier(c) {
      if (c.type !== 'Travail des enfants') return null;
      const a = +c.age; if (!a && a !== 0) return { t: 'Âge à renseigner', k: 'warn' };
      if (a >= 18) return { t: 'Adulte : hors champ du travail des enfants', k: '' };
      if (c.dangereux || (c.dangers || []).length) return { t: 'Travail dangereux, interdit avant 18 ans', k: 'bad' };
      if (a < 13) return { t: 'Travail des enfants : moins de 13 ans', k: 'bad' };
      if (a < 16) {
        const hj = +c.heuresJour || 0, hs = +c.heuresSemaine || 0, scol = c.periode !== 'Hors période scolaire';
        const trop = scol ? (hj > 2 || hs > 10) : (hj > 4 || hs > 14);
        if (!hj && !hs) return { t: '13 à 15 ans : heures à renseigner', k: 'warn' };
        return trop ? { t: 'Travail des enfants : heures de travaux légers dépassées', k: 'bad' } : { t: 'Travaux légers possibles (liste à confirmer, AC-08)', k: 'warn' };
      }
      return { t: '16 ou 17 ans : autorisé seulement si non dangereux', k: 'info' };
    }
    GX.casQualifier = qualifier;
    function etapesCas(c) {
      const d0 = c.date || todayISO;
      const L = [
        { k: 'transmis', n: 1, nom: 'Cas transmis au comité de réclamation et au comité genre', ech: addDays(d0, 2) },
        { k: 'protege', n: 2, nom: 'Mise en sécurité immédiate', ech: addDays(d0, 2) },
        { k: 'graviteLe', n: 3, nom: 'Test de gravité (4 questions)', ech: addDays(d0, 28) },
        { k: 'corrigeLe', n: 4, nom: 'Corrections et plan d’actions correctives', ech: addDays(d0, 84) },
        { k: 'actionsLe', n: 5, nom: 'Actions correctives sur les causes', ech: addDays(d0, 364) },
        { k: 'visite1', n: 6, nom: 'Suivi : visite n° 1', ech: null }, { k: 'visite2', n: 6, nom: 'Suivi : visite n° 2', ech: null }];
      return L.map(e => { const fait = c[e.k] || ''; const retard = e.ech && (fait ? fait > e.ech : todayISO > e.ech); return { ...e, fait, retard, etat: fait ? (retard ? 'Fait hors délai' : 'Fait') : (retard ? 'En retard' : 'À faire') }; });
    }
    GX.casEtapes = etapesCas;
    const graveCas = (c) => (c.questions || []).includes('oui');
    const valide = (s) => !!(s.validation && s.validation.mot === 'Validée' && (s.validation.version || '') === (s.version || ''));

    function conformite(s) {
      const cas = S.data.cas || []; const ouverts = cas.filter(c => c.statut !== 'Clos');
      const retards = ouverts.filter(c => etapesCas(c).some(e => e.retard));
      const evalOk = (s.evaluation || []).length === ELEMENTS.length && (s.evaluation || []).every(x => x) && ilYa(s.evalLe, 12);
      return [
        { n: '5.1.1', t: 'Engagement : responsable nommé, sensibilisation annuelle, affichage permanent', ok: !!(s.responsable && ilYa(s.sensibLe, 12) && s.affichageLe), manque: [!s.responsable ? 'responsable ou comité' : '', !ilYa(s.sensibLe, 12) ? 'sensibilisation de moins d’un an' : '', !s.affichageLe ? 'affichage' : ''] },
        { n: '5.1.2', t: 'Mesures d’atténuation dans le plan de gestion', ok: !!(s.mesures || '').trim(), manque: [!(s.mesures || '').trim() ? 'mesures d’atténuation' : ''] },
        { n: '5.1.3', t: 'Suivi des risques, ajusté au niveau de risque', ok: !!(s.suivi || '').trim(), manque: [!(s.suivi || '').trim() ? 'description du suivi' : ''] },
        { n: '5.1.4', t: 'Résolution selon le Protocole, procédure validée', ok: valide(s) && !retards.length, manque: [!valide(s) ? 'procédure validée par l’administrateur (version en cours)' : '', retards.length ? retards.length + ' cas en retard sur le Protocole' : ''] },
        { n: '5.1.5', t: 'Évaluation des risques (au moins tous les 3 ans)', ok: !!(ilYa(s.risqueLe, 36) && PROBLEMES.every(p => (s.risques || {})[p])), manque: [!ilYa(s.risqueLe, 36) ? 'évaluation de moins de 3 ans' : '', !PROBLEMES.every(p => (s.risques || {})[p]) ? 'niveau de risque des 4 problèmes' : ''] },
        { n: '5.1.6', t: 'Formation ou sensibilisation de tous les membres', ok: !!(ilYa(s.formationLe, 12) && +s.couverture >= 100), manque: [!ilYa(s.formationLe, 12) ? 'formation de moins d’un an' : '', !(+s.couverture >= 100) ? 'tous les membres couverts' : ''] },
        { n: '5.1.7', t: 'Mesures pour que les enfants aillent à l’école', ok: !!(s.ecole || '').trim(), manque: [!(s.ecole || '').trim() ? 'mesures de scolarisation' : ''] },
        { n: '5.1.8', t: 'Évaluation annuelle du système sur 5 éléments', ok: !!evalOk, manque: [!evalOk ? 'évaluation des 5 éléments de moins d’un an' : ''] },
      ].map(x => ({ ...x, manque: x.manque.filter(Boolean) }));
    }
    GX.aaConformite = conformite;

    // page : système, procédure validée, étapes des cas ouverts
    const PC0 = PAGES.cas;
    PAGES.cas = function (d) {
      const h = String(PC0.apply(this, arguments)); if (/Module réservé/.test(h)) return h;
      const s = SYS(); const cf = conformite(s); const v = s.validation;
      const proc = `<div class="card"><h2>Procédure « évaluer et traiter » <span class="sub">PR-SOC-RA-01 · ${s.version ? 'version ' + e_(s.version) : 'version non indiquée'}</span></h2>
        ${valide(s) ? `<p>${chip('Procédure validée', 'ok')} par ${e_(v.par)} le ${dfr(String(v.le).slice(0, 10))}</p>` : s.soumisLe ? `<p>${chip('En attente de validation par l’administrateur', 'warn')}</p>` : `<p>${chip('Procédure non validée', 'bad')}</p>`}
        <ol class="read" style="margin:0 0 8px;padding-left:20px">${(REF.cycle || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>
        ${GX.listeHTML((s.pieces || []).filter(p => p.sorte === 'procedure' || p.sorte === 'affiche'), SORTES_AA)}
        <div class="toolbar" style="margin-top:8px">${GX.role === 'admin' ? `<button class="btn primary" data-act="gxAaValider" ${(s.pieces || []).some(p => p.sorte === 'procedure') && !valide(s) ? '' : 'disabled'}>Valider la procédure</button>` : `<button class="btn" data-act="gxAaSoumettre" ${canWrite() && (s.pieces || []).some(p => p.sorte === 'procedure') && !valide(s) && !s.soumisLe ? '' : 'disabled'}>Soumettre pour validation</button>`}</div>
        <p class="note">La procédure signée se dépose dans « Système évaluer et traiter ». Seul l’administrateur la valide ; une nouvelle version demande une nouvelle validation.</p></div>`;
      const sys = `<div class="card"><h2>Système évaluer et traiter <span class="sub">exigences 5.1.1 à 5.1.8 · ${cf.filter(x => x.ok).length} sur 8 en place</span></h2>
        <table class="gx-t"><tbody>${cf.map(x => `<tr><td class="code">${x.n}</td><td>${e_(x.t)}</td><td>${x.ok ? chip('En place', 'ok') : chip('Manque : ' + x.manque.join(', '), 'bad')}</td></tr>`).join('')}</tbody></table>
        <p class="note">Responsable : ${e_(s.responsable || 'non désigné')}${s.risques ? ' · risques : ' + PROBLEMES.map(p => p + ' ' + e_((s.risques || {})[p] || '?')).join(', ') : ''}</p>
        <button class="btn small" data-act="gxAaSysteme" ${canWrite() ? '' : 'disabled'}>Mettre à jour le système</button></div>`;
      const ouverts = (S.data.cas || []).filter(c => c.statut !== 'Clos').map(c => ({ c, e: etapesCas(c).find(x => !x.fait) })).filter(x => x.e);
      const etp = `<div class="card"><h2>Protocole de résolution des cas ouverts <span class="sub">Annexe sociale v1.3 · ${ouverts.filter(x => etapesCas(x.c).some(e => e.retard)).length} en retard</span></h2>${ouverts.length ? `<table class="gx-t"><thead><tr><th>Cas</th><th>Qualification</th><th>Étape en cours</th><th>Échéance</th><th>État</th></tr></thead><tbody>${ouverts.map(({ c, e }) => { const q = qualifier(c); return `<tr class="clk" tabindex="0" data-act="editCas" data-id="${e_(c.id)}"><td class="code">${e_(c.id)}</td><td>${q ? chip(e_(q.t), q.k) : e_(c.type)}${graveCas(c) ? ' ' + chip('Grave', 'bad') : ''}</td><td>${e_(e.nom)}</td><td>${e.ech ? dfr(e.ech) : 'tout au long'}</td><td>${chip(e.etat, e.retard ? 'bad' : 'info')}</td></tr>`; }).join('')}</tbody></table>` : '<p class="note">Aucun cas ouvert.</p>'}</div>`;
      const i0 = h.indexOf('<div class="card read" style="border-left:4px solid var(--bad)">');
      return i0 > 0 ? h.slice(0, i0) + proc + sys + etp + h.slice(i0) : h + proc + sys + etp;
    };

    ACT.gxAaSysteme = () => {
      const s = SYS(); S.editing = { gxAa: true };
      const dt = (id, v) => `<input class="inp" type="date" id="${id}" value="${e_(v || '')}">`;
      drawer('Système évaluer et traiter', `<div class="form">
        <label class="wide">Responsable ou comité (5.1.1)<input class="inp" id="gx-aa-resp" value="${e_(s.responsable || '')}" placeholder="noms et fonctions"></label>
        <label>Version de la procédure<input class="inp" id="gx-aa-version" value="${e_(s.version || '')}" placeholder="ex. v2 du 15/12/2026"></label>
        <label>Dernière sensibilisation de la direction et du personnel<input class="inp" type="date" id="gx-aa-sensib" value="${e_(s.sensibLe || '')}"></label>
        <label>Affichage « pas de travail des enfants… » en place depuis${dt('gx-aa-affiche', s.affichageLe)}</label>
        <label class="wide">Mesures d’atténuation inscrites au plan de gestion (5.1.2)<textarea class="inp" id="gx-aa-mesures" rows="3">${e_(s.mesures || '')}</textarea></label>
        <label class="wide">Suivi : qui suit quoi, à quelle fréquence, selon le risque (5.1.3)<textarea class="inp" id="gx-aa-suivi" rows="3">${e_(s.suivi || '')}</textarea></label>
        <label>Évaluation des risques faite le (5.1.5)${dt('gx-aa-risqueLe', s.risqueLe)}</label><span></span>
        ${PROBLEMES.map((p, i) => `<label>Risque : ${e_(p)}${selH('gx-aa-r' + i, ['', 'Faible', 'Moyen', 'Élevé'], (s.risques || {})[p] || '')}</label>`).join('')}
        <label>Formation de tous les membres, dernière campagne (5.1.6)${dt('gx-aa-form', s.formationLe)}</label><label>Part des membres couverts (%)<input class="inp" type="number" min="0" max="100" id="gx-aa-couv" value="${e_(s.couverture ?? '')}"></label>
        <label class="wide">Mesures pour la scolarisation des enfants (5.1.7)<textarea class="inp" id="gx-aa-ecole" rows="2">${e_(s.ecole || '')}</textarea></label>
        <label>Évaluation annuelle du système faite le (5.1.8)${dt('gx-aa-evalLe', s.evalLe)}</label><span></span>
        ${ELEMENTS.map((x, i) => `<label class="wide">${e_(x)}${selH('gx-aa-e' + i, ['', 'Efficace', 'À améliorer', 'Insuffisant'], (s.evaluation || [])[i] || '')}</label>`).join('')}</div>
        <div class="card"><h2>Documents du système</h2>${GX.listeHTML(s.pieces, SORTES_AA)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-aa', SORTES_AA)}<button class="btn small" data-act="gxAaPiece" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button></div></div>`, 'gxAaSave');
    };
    const lireSys = () => {
      const s = SYS(); const risques = {}; PROBLEMES.forEach((p, i) => { const v = val('gx-aa-r' + i); if (v) risques[p] = v; });
      const version = val('gx-aa-version');
      const o = { ...s, responsable: val('gx-aa-resp'), version, sensibLe: val('gx-aa-sensib'), affichageLe: val('gx-aa-affiche'), mesures: val('gx-aa-mesures'), suivi: val('gx-aa-suivi'), risqueLe: val('gx-aa-risqueLe'), risques,
        formationLe: val('gx-aa-form'), couverture: val('gx-aa-couv') === '' ? '' : +val('gx-aa-couv'), ecole: val('gx-aa-ecole'), evalLe: val('gx-aa-evalLe'), evaluation: ELEMENTS.map((x, i) => val('gx-aa-e' + i)), maj: todayISO };
      if (s.version && version !== s.version && s.soumisLe) delete o.soumisLe;
      return o;
    };
    ACT.gxAaSave = async () => { try { await GX.ecrireDoc('aa_systeme', lireSys()); msg('Système « évaluer et traiter » enregistré.'); closeDrawer(); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); } };
    ACT.gxAaPiece = async () => {
      const sorte = (document.getElementById('gx-s-aa') || {}).value || 'autre';
      const base = lireSys(); const r = await ajouterPieces('aa_systeme', base, sorte); if (r) ACT.gxAaSysteme();
    };
    ACT.gxAaSoumettre = async () => {
      const s = SYS(); try { await GX.ecrireDoc('aa_systeme', { ...s, soumisLe: new Date().toISOString(), soumisPar: GX.email, maj: todayISO }); } catch (x) { return msg('Enregistrement refusé : ' + x.message, true); }
      GX.notifier({ type: 'procedure', titre: 'Procédure « évaluer et traiter » à valider', detail: `${s.version ? 'Version ' + s.version + '. ' : ''}La procédure signée est déposée dans le module « Évaluer et traiter ».`, page: 'cas', ref: 'SYSTEME' });
      msg('Procédure soumise à l’administrateur.'); render();
    };
    ACT.gxAaValider = async () => {
      if (GX.role !== 'admin') return msg('Seul l’administrateur valide la procédure.', true);
      const s = SYS(); try { await GX.ecrireDoc('aa_systeme', { ...s, validation: { mot: 'Validée', par: GX.email, le: new Date().toISOString(), version: s.version || '' }, maj: todayISO }); msg('Procédure validée.'); render(); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); }
    };
    GX.ouvrirRef.cas = (id) => { if (id === 'SYSTEME') return ACT.gxAaSysteme(); const c = (S.data.cas || []).find(x => x.id === id); if (c) ACT.editCas({ dataset: { id } }); };

    // fiche de cas : enquête détaillée, qualification, Protocole, lien SSRTE, documents
    const CF0 = casForm;
    casForm = function (c) {
      let h = CF0(c); c = c || {};
      const dt = (id, v) => `<input class="inp" type="date" id="${id}" value="${e_(v || '')}">`;
      const tx = (id, v, ph) => `<textarea class="inp" id="${id}" rows="2" placeholder="${e_(ph || '')}">${e_(v || '')}</textarea>`;
      const q = c.id ? qualifier(c) : null;
      const menIds = (S.data.clmrs_menages || []).filter(m => c.producteur && m.producteur === c.producteur).map(m => m.id);
      const vis = (S.data.clmrs_visites || []).filter(v => v.id === c.visiteSsrte || (menIds.length ? menIds.includes(v.menage) : v.teIdentifie)).slice(0, 200);
      const su = (S.data.clmrs_suivi || []).find(x => x.cas === c.id);
      const enquete = `<div class="card"><h2>Enquête détaillée <span class="sub">jamais le nom de l’enfant</span></h2>${q ? `<p>${chip(e_(q.t), q.k)}</p>` : ''}<div class="form">
        <label>Source de l’identification${selH('gx-ca-source', ['', 'Visite SSRTE', 'Réclamation', 'Inspection interne', 'Audit', 'Sensibilisation', 'Autre'], c.source || '')}</label>
        <label>Visite SSRTE liée<select class="inp" id="gx-ca-visite"><option value="">—</option>${vis.map(v => `<option value="${e_(v.id)}" ${c.visiteSsrte === v.id ? 'selected' : ''}>${e_(v.id)} · ${dfr(v.date)} · ménage ${e_(v.menage)}</option>`).join('')}</select></label>
        <label>Lien avec le chef de ménage${selH('gx-ca-lien', ['', 'Enfant du ménage', 'Enfant confié', 'Autre parent', 'Sans lien de parenté', 'Travailleur'], c.lien || '')}</label>
        <label>Période${selH('gx-ca-periode', ['Période scolaire', 'Hors période scolaire'], c.periode || 'Période scolaire')}</label>
        <label>Heures par jour<input class="inp" type="number" min="0" max="24" id="gx-ca-hj" value="${e_(c.heuresJour ?? '')}"></label><label>Heures par semaine<input class="inp" type="number" min="0" max="120" id="gx-ca-hs" value="${e_(c.heuresSemaine ?? '')}"></label>
        <div class="wide"><b>Dangers observés</b><div class="gx-row">${DANGERS.map((x, i) => `<label class="chk"><input type="checkbox" class="gx-ca-dg" value="${e_(x)}" ${(c.dangers || []).includes(x) ? 'checked' : ''}> ${e_(x)}</label>`).join('')}</div></div>
        <label class="chk"><input type="checkbox" id="gx-ca-blesse" ${c.blessure ? 'checked' : ''}> Blessure ou atteinte à la santé constatée</label><label class="chk"><input type="checkbox" id="gx-ca-naiss" ${c.extrait ? 'checked' : ''}> L’enfant a un extrait de naissance</label>
        <label>Classe ou niveau scolaire<input class="inp" id="gx-ca-classe" value="${e_(c.classe || '')}" placeholder="ex. CE2, non scolarisé"></label><label>Raison de la non-scolarisation<input class="inp" id="gx-ca-raison" value="${e_(c.raison || '')}"></label>
        <label class="wide">Causes profondes (pauvreté, manque de main-d’œuvre, école éloignée…)${tx('gx-ca-causes', c.causes)}</label></div></div>`;
      const proto = `<div class="card"><h2>Protocole de résolution <span class="sub">exigence 5.1.4 · Annexe sociale v1.3</span></h2>
        ${c.id ? `<table class="gx-t"><thead><tr><th>Étape</th><th>Échéance</th><th>Fait le</th><th>État</th></tr></thead><tbody>${etapesCas(c).map(e => `<tr><td>${e.n}. ${e_(e.nom)}</td><td>${e.ech ? dfr(e.ech) : 'tout au long'}</td><td>${e.fait ? dfr(e.fait) : '—'}</td><td>${chip(e.etat, e.etat === 'Fait' ? 'ok' : e.etat === 'À faire' ? 'info' : 'bad')}</td></tr>`).join('')}</tbody></table>` : ''}
        <div class="form"><label>1. Transmis aux comités le (48 h)${dt('gx-ca-transmis', c.transmis)}</label><label>2. Mis en sécurité le (48 h)${dt('gx-ca-protege', c.protege)}</label>
        <label class="wide">Mesures de mise en sécurité${tx('gx-ca-mesures', c.mesures, 'ex. retrait immédiat du travail dangereux, soins')}</label></div>
        ${QUESTIONS_CAS.map((x, i) => `<div class="gx-row" style="margin:4px 0"><span style="flex:1">${i + 1}. ${e_(x)}</span>${selH('gx-ca-q' + i, ['', 'non', 'oui'], (c.questions || [])[i] || '')}</div>`).join('')}
        <div class="form"><label>3. Test de gravité fait le (4 semaines)${dt('gx-ca-graviteLe', c.graviteLe)}</label><label>4. Corrections faites le (12 semaines)${dt('gx-ca-corrigeLe', c.corrigeLe)}</label>
        <label>5. Actions correctives terminées le (52 semaines)${dt('gx-ca-actionsLe', c.actionsLe)}</label><label class="wide">Actions correctives sur les causes${tx('gx-ca-actions', c.actions)}</label></div></div>`;
      const ssrte = c.id && c.type === 'Travail des enfants' ? `<div class="card"><h2>Suivi SSRTE</h2>${su ? `<p class="note">Voie d’orientation : ${e_(su.voie || '—')} · sensibilisation du ménage : ${su.sensibDate ? dfr(su.sensibDate) : 'à faire'} · soutien : ${su.soutienDate ? dfr(su.soutienDate) + ' (' + e_(su.soutien || '') + ')' : 'à faire'}</p>` : '<p class="note">Aucun suivi SSRTE enregistré pour ce cas.</p>'}${ACT.sasCas ? `<button class="btn small" data-act="gxCasVersSsrte" data-id="${e_(c.id)}">Ouvrir le suivi SSRTE du cas</button>` : ''}</div>` : '';
      const docs = c.id ? `<div class="card"><h2>Documents</h2>${GX.listeHTML(c.pieces, SORTES_CAS)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-cas', SORTES_CAS)}<button class="btn small" data-act="gxCasPiece" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button></div><p class="note">Ne mettez jamais le nom de l’enfant dans le nom du fichier.</p></div>` : '';
      return h.replace(/<p class="note" style="color:var\(--bad\)">Ne saisissez jamais/, () => enquete + proto + ssrte + docs + '<p class="note" style="color:var(--bad)">Ne saisissez jamais');
    };
    ACT.gxCasVersSsrte = (el) => { closeDrawer(); if (PAGES.ssrtecas) go('ssrtecas'); setTimeout(() => { try { ACT.sasCas({ dataset: { id: el.dataset.id } }); } catch (x) { } }, 50); };

    ACT.saveCas = async () => {
      const ed = S.editing; const st = val('k-st'); const v1 = val('k-v1'), v2 = val('k-v2'); const date = val('k-date') || todayISO;
      if (!val('k-vil')) return toast('Indiquez le village.', true);
      if (/^[A-ZÉÈ][a-zéèëïô]+\s+[A-ZÉÈ][a-zéèëïô]+/.test(val('k-tache')) || /^[A-ZÉÈ][a-zéèëïô]+\s+[A-ZÉÈ]/.test(val('k-plan'))) toast('Rappel : ne saisissez jamais le nom de l’enfant.', true);
      if (st === 'Clos' && !(v1 && v2)) return toast('Clôture refusée : au moins deux visites de suivi sont exigées (PR-SOC-RA-01, étape 6).', true);
      if (st !== 'Identifié' && !val('k-plan')) return toast('Saisissez le plan de remédiation.', true);
      const questions = [0, 1, 2, 3].map(i => val('gx-ca-q' + i));
      if (val('gx-ca-graviteLe') && questions.some(x => !x)) return toast('Répondez aux 4 questions du test de gravité.', true);
      const c = { ...(ed || {}), id: ed?.id || nextId(S.data.cas, 'CAS-' + yearOf(date) + '-', 4), date, type: val('k-type'), village: val('k-vil'), producteur: val('k-prod'), age: +val('k-age') || '', sexe: val('k-sexe'), tache: val('k-tache'), dangereux: chk('k-dang'), scolarise: chk('k-scol'), plan: val('k-plan'), visite1: v1, visite2: v2, statut: st, signale: chk('k-sig'),
        source: val('gx-ca-source'), visiteSsrte: val('gx-ca-visite'), lien: val('gx-ca-lien'), periode: val('gx-ca-periode'), heuresJour: val('gx-ca-hj') === '' ? '' : +val('gx-ca-hj'), heuresSemaine: val('gx-ca-hs') === '' ? '' : +val('gx-ca-hs'),
        dangers: [...document.querySelectorAll('.gx-ca-dg:checked')].map(x => x.value), blessure: chk('gx-ca-blesse'), extrait: chk('gx-ca-naiss'), classe: val('gx-ca-classe'), raison: val('gx-ca-raison'), causes: val('gx-ca-causes'),
        transmis: val('gx-ca-transmis'), protege: val('gx-ca-protege'), mesures: val('gx-ca-mesures'), questions, graviteLe: val('gx-ca-graviteLe'), corrigeLe: val('gx-ca-corrigeLe'), actionsLe: val('gx-ca-actionsLe'), actions: val('gx-ca-actions'), maj: todayISO };
      if (c.dangers.length && c.age && c.age < 18) c.dangereux = true;
      if (st === 'Clos') { const m = [!c.transmis ? 'transmission aux comités' : '', !c.protege ? 'mise en sécurité' : '', !c.graviteLe ? 'test de gravité' : '', !c.corrigeLe ? 'corrections' : '', graveCas(c) && !(c.actionsLe && c.actions) ? 'actions correctives (cas grave)' : ''].filter(Boolean); if (m.length) return toast('Clôture refusée, il manque : ' + m.join(', ') + ' (Protocole de résolution).', true); }
      const nouveau = !ed; const devientGrave = graveCas(c) && !(ed && graveCas(ed));
      if (await put('cas', c)) {
        toast('Cas ' + c.id + ' enregistré.' + (c.dangereux && !c.signale && c.age && c.age < 18 ? ' Si l’enfant est en danger immédiat, signalez-le sans délai aux autorités.' : '')); closeDrawer();
        if (GX.role !== 'admin' && (nouveau || devientGrave)) GX.notifier({ type: 'cas', titre: `Cas ${c.id} : ${devientGrave ? 'cas grave' : 'nouveau cas'} (${c.type})`, detail: `${c.village}${c.age ? ' · ' + c.age + ' ans' : ''}. Protocole : transmission et mise en sécurité sous 48 h, test de gravité sous 4 semaines.`, page: 'cas', ref: c.id });
      }
    };
    ACT.gxCasPiece = async () => {
      const ed = S.editing; if (!ed || !ed.id) return;
      const cur = (S.data.cas || []).find(x => x.id === ed.id) || ed;
      const sorte = (document.getElementById('gx-s-cas') || {}).value || 'autre';
      const r = await ajouterPieces('cas', cur, sorte); if (r) ACT.editCas({ dataset: { id: r.id } });
    };

    // SSRTE : une visite qui trouve du travail des enfants ouvre la fiche de cas pré-remplie
    if (ACT.sasVis) {
      const SV0 = ACT.sasVis;
      ACT.sasVis = function (el) {
        SV0.apply(this, arguments);
        const v = el && el.dataset && el.dataset.id ? (S.data.clmrs_visites || []).find(x => x.id === el.dataset.id) : null;
        if (!v || !v.teIdentifie || !S.drawer) return;
        const deja = (S.data.cas || []).find(c => c.visiteSsrte === v.id);
        const bloc = `<div class="card"><h2>Évaluer et traiter</h2>${deja ? `<p>Cas ouvert : <b>${e_(deja.id)}</b> (${e_(deja.statut)})</p>` : `<p class="note">Travail des enfants identifié pendant cette visite : ouvrez la fiche de cas, qui porte le Protocole de résolution.</p><button class="btn primary" data-act="gxCasDepuisVisite" data-id="${e_(v.id)}" ${canWrite() ? '' : 'disabled'}>Ouvrir un cas « évaluer et traiter »</button>`}</div>`;
        S.drawer = S.drawer.replace('</div><footer>', bloc + '</div><footer>'); render();
      };
      ACT.gxCasDepuisVisite = (el) => {
        const v = (S.data.clmrs_visites || []).find(x => x.id === el.dataset.id); if (!v) return;
        const m = (S.data.clmrs_menages || []).find(x => x.id === v.menage) || {};
        S.editing = null; if (PAGES.cas) go('cas');
        drawer('Nouveau cas « évaluer et traiter »', casForm({ date: v.date || todayISO, type: 'Travail des enfants', statut: 'Identifié', dangereux: true, scolarise: true, village: m.village || '', producteur: m.producteur || '', source: 'Visite SSRTE', visiteSsrte: v.id }), 'saveCas');
      };
    }
  }

  /* =================================================================
     Lot 7 · inspection interne façon FIA (campagne, affectation,
     inspection avec GPS et photos, revue, décision signée 1.4.3,
     retour au producteur, import Excel, rapport final 1.4.2) et
     suivi complet des non-conformités (CAPA)
     ================================================================= */
  if (F === 'ra' && PAGES.sci && ACT.saveInsp && typeof inspForm === 'function' && REF.check) {
    if (typeof COLS !== 'undefined' && !COLS.includes('insp_plan')) { COLS.push('insp_plan'); if (!S.data.insp_plan) S.data.insp_plan = []; }
    const DECISIONS = ['Approuvé', 'Approuvé sous conditions', 'Suspendu des ventes certifiées', 'Exclu'];
    const SORTES_INS = { photo: 'Photo de la visite', fiche: 'Fiche d’inspection signée', decision: 'Décision signée', autre: 'Autre document' };
    const SORTES_NC = { preuve: 'Preuve de correction', verification: 'Preuve de vérification', autre: 'Autre document' };
    const insDe = (id) => (S.data.inspections || []).find(i => i.id === id);
    const ncsDe = (i) => (S.data.nc || []).filter(n => n.inspection === i.id);
    const campagne = () => String(S.cfg.campagneDebut || todayISO).slice(0, 4);
    const gpsOk = (i) => { const la = parseFloat(i.lat), lo = parseFloat(i.lon); return isFinite(la) && isFinite(lo) && la > 4 && la < 11 && lo > -9 && lo < -2; };
    function suggestion(i) {
      const n = ncsDe(i).filter(x => !(x.statut === 'Fermé' || x.statut === 'Vérifié efficace'));
      if (n.some(x => x.gravite === 'Grave')) return 'Suspendu des ventes certifiées';
      if (n.some(x => x.gravite === 'Majeure')) return 'Suspendu des ventes certifiées';
      if (n.length) return 'Approuvé sous conditions';
      return 'Approuvé';
    }
    function etape(i) {
      if (i.decision) return i.retourLe ? { t: 'Retour fait au producteur', k: 'ok' } : { t: 'Décision prise, retour au producteur à faire', k: 'warn' };
      if (i.revuLe) return { t: 'Revue faite, décision à prendre', k: 'warn' };
      return { t: 'À revoir par le responsable', k: 'info' };
    }
    GX.insSuggestion = suggestion;

    // inspection : GPS en coordonnées, attestation d'indépendance ; photo et GPS se prouvent ensuite par les pièces
    const IF0 = inspForm;
    inspForm = function () {
      let h = IF0();
      h = h.replace(/<label class="chk"><input type="checkbox" id="i-photo"> Photos datées prises<\/label><label class="chk"><input type="checkbox" id="i-gps"> Point GPS de contrôle relevé<\/label>/,
        `<label>Latitude du point de contrôle<input class="inp" id="gx-i-lat" placeholder="6.123456"></label><label>Longitude<input class="inp" id="gx-i-lon" placeholder="-5.123456"></label>
         <label class="chk wide"><input type="checkbox" id="gx-i-indep"> J’atteste que l’inspecteur n’inspecte ni sa famille ni son village et n’achète pas de cacao</label>
         <p class="note wide">Les photos datées et la fiche signée se déposent dans le dossier de l’inspection, juste après l’enregistrement.</p>`);
      const pl = S.gxPlanIns; S.gxPlanIns = null;
      if (pl) { h = h.replace(`<option value="${pl.producteur}">`, `<option value="${pl.producteur}" selected>`).replace('id="i-insp" placeholder', `id="i-insp" value="${e_(pl.inspecteur || '')}" placeholder`); }
      return h;
    };
    const SI0 = ACT.saveInsp;
    ACT.saveInsp = async function () {
      if (!chk('gx-i-indep')) return toast('Cochez l’attestation d’indépendance de l’inspecteur.', true);
      const lat = val('gx-i-lat'), lon = val('gx-i-lon'), prod = val('i-prod'), inspecteur = val('i-insp');
      if ((lat || lon) && !gpsOk({ lat, lon })) return toast('Coordonnées GPS hors de Côte d’Ivoire : vérifiez la latitude (4 à 11) et la longitude (−9 à −2).', true);
      const avant = new Set((S.data.inspections || []).map(i => i.id));
      await SI0.apply(this, arguments);
      const nv = (S.data.inspections || []).find(i => !avant.has(i.id)); if (!nv) return;
      const o = { ...nv, lat, lon, gps: gpsOk({ lat, lon }), photo: false, independance: true, statut: 'Réalisée' };
      try { await GX.ecrireDoc('inspections', o); } catch (x) { return msg('Enregistrement refusé : ' + x.message, true); }
      const plan = (S.data.insp_plan || []).find(p => p.producteur === prod && p.campagne === campagne() && p.statut !== 'Réalisée');
      if (plan) { try { await GX.ecrireDoc('insp_plan', { ...plan, statut: 'Réalisée', inspection: o.id, inspecteur: plan.inspecteur || inspecteur, maj: todayISO }); } catch (x) { } }
      if (S.mode === 'db') ACT.gxInsOuvrir({ dataset: { id: o.id } });
    };

    // dossier d'une inspection : réponses, NC, pièces, revue, décision signée, retour au producteur
    ACT.gxInsOuvrir = (el) => {
      const i = insDe(el.dataset.id); if (!i) return; const d = derive(); const n = ncsDe(i); const peut = canWrite() && S.mode === 'db';
      const dt = (id, v) => `<input class="inp" type="date" id="${id}" value="${e_(v || '')}">`;
      const nbNC = Object.values(i.reponses || {}).filter(v => v === 'NC').length, nbC = Object.values(i.reponses || {}).filter(v => v === 'C').length;
      S.editing = { gxIns: i.id };
      drawer('Inspection ' + i.id + ' · dossier', `<p><b>${pname(d, i.producteur)}</b><br><span class="note">${dfr(i.date)} · ${e_(i.type)} · inspecteur : ${e_(i.inspecteur)} · ${nbC} conforme(s), ${nbNC} non conforme(s)</span></p>
        <p>${chip(etape(i).t, etape(i).k)} ${i.photo ? chip('Photo déposée', 'ok') : chip('Photo manquante', 'bad')} ${i.gps ? chip('GPS valable', 'ok') : chip('GPS manquant', 'bad')}</p>
        <div class="card"><h2>Non-conformités ouvertes par cette inspection</h2>${n.length ? `<table class="gx-t"><tbody>${n.map(x => `<tr class="clk" data-act="editNC" data-id="${e_(x.id)}"><td class="code">${e_(x.id)}</td><td>${e_(x.constat)}</td><td>${chip(e_(x.gravite), x.gravite === 'Mineure' ? 'warn' : 'bad')}</td><td>${e_(x.statut)}</td></tr>`).join('')}</tbody></table>` : '<p class="note">Aucune.</p>'}</div>
        <div class="card"><h2>Preuves</h2>${GX.listeHTML(i.pieces, SORTES_INS)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-ins', SORTES_INS)}<button class="btn small" data-act="gxInsPiece" ${peut ? '' : 'disabled'}>Ajouter un fichier</button></div>
        <div class="form"><label>Latitude<input class="inp" id="gx-ins-lat" value="${e_(i.lat || '')}"></label><label>Longitude<input class="inp" id="gx-ins-lon" value="${e_(i.lon || '')}"></label></div></div>
        <div class="card"><h2>Revue par le responsable du système</h2><div class="form"><label>Revue faite le${dt('gx-ins-revuLe', i.revuLe)}</label><label>Par<input class="inp" id="gx-ins-revuPar" value="${e_(i.revuPar || '')}"></label>
        <label class="wide">Remarques de la revue<textarea class="inp" id="gx-ins-revue" rows="2">${e_(i.revue || '')}</textarea></label></div></div>
        <div class="card"><h2>Décision sur le statut du membre <span class="sub">exigence 1.4.3</span></h2><p class="note">Suggestion selon la grille de sanctions : <b>${e_(suggestion(i))}</b>. Le comité ou le responsable des approbations décide.</p>
        <div class="form"><label>Décision${selH('gx-ins-dec', ['', ...DECISIONS], i.decision || '')}</label><label>Décidée le${dt('gx-ins-decLe', i.decisionLe)}</label>
        <label class="wide">Signée par (nom et fonction)<input class="inp" id="gx-ins-decPar" value="${e_(i.decisionPar || '')}"></label><label class="wide">Motif<textarea class="inp" id="gx-ins-motif" rows="2">${e_(i.motif || '')}</textarea></label></div></div>
        <div class="card"><h2>Retour au producteur</h2><div class="form"><label>Résultats expliqués au producteur le${dt('gx-ins-retour', i.retourLe)}</label>
        <label class="wide">Plan d’amélioration convenu avec lui<textarea class="inp" id="gx-ins-plan" rows="2">${e_(i.planAmelioration || '')}</textarea></label></div></div>`, 'gxInsSave');
    };
    GX.ouvrirRef.sci = (id) => ACT.gxInsOuvrir({ dataset: { id } });
    ACT.gxInsSave = async () => {
      const i = insDe(S.editing && S.editing.gxIns); if (!i) return closeDrawer();
      const lat = val('gx-ins-lat'), lon = val('gx-ins-lon');
      if ((lat || lon) && !gpsOk({ lat, lon })) return toast('Coordonnées GPS hors de Côte d’Ivoire.', true);
      const o = { ...i, lat, lon, gps: gpsOk({ lat, lon }), revuLe: val('gx-ins-revuLe'), revuPar: val('gx-ins-revuPar'), revue: val('gx-ins-revue'), decision: val('gx-ins-dec'), decisionLe: val('gx-ins-decLe'), decisionPar: val('gx-ins-decPar'), motif: val('gx-ins-motif'), retourLe: val('gx-ins-retour'), planAmelioration: val('gx-ins-plan'), maj: todayISO };
      if (o.decision && !o.revuLe) return toast('La revue par le responsable vient avant la décision.', true);
      if (o.decision && (!o.decisionLe || !o.decisionPar)) return toast('Une décision est datée et signée : indiquez la date et qui la signe.', true);
      if (o.decision && o.decision !== 'Approuvé' && !o.motif) return toast('Écrivez le motif de la décision.', true);
      if (o.retourLe && !o.decision) return toast('Le retour au producteur suit la décision.', true);
      try { await GX.ecrireDoc('inspections', o); } catch (x) { return msg('Enregistrement refusé : ' + x.message, true); }
      msg('Inspection ' + i.id + ' enregistrée.'); closeDrawer();
      if (o.decision && o.decision !== i.decision && /Suspendu|Exclu/.test(o.decision) && GX.role !== 'admin') GX.notifier({ type: 'inspection', titre: `Inspection ${i.id} : ${o.decision}`, detail: `Membre ${i.producteur}. ${o.motif}`.slice(0, 900), page: 'sci', ref: i.id });
    };
    ACT.gxInsPiece = async () => {
      const i = insDe(S.editing && S.editing.gxIns); if (!i) return;
      const sorte = (document.getElementById('gx-s-ins') || {}).value || 'autre';
      const fs = await GX.choisir(sorte === 'photo' ? '.jpg,.jpeg,.png,.webp' : '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx', true); if (!fs.length) return;
      const pieces = (i.pieces || []).slice(); let ok = 0;
      for (const f of fs) { if (sorte === 'photo' && !/^image\//.test(f.type || '') && !/\.(jpe?g|png|webp)$/i.test(f.name)) { msg(`« ${f.name} » n’est pas une photo.`, true); continue; } try { pieces.push({ ...(await GX.envoyer('inspections', i.id, f)), sorte }); ok++; } catch (x) { msg(x.message || String(x), true); } }
      if (!ok) return;
      const o = { ...i, pieces, photo: pieces.some(p => p.sorte === 'photo'), maj: todayISO };
      try { await GX.ecrireDoc('inspections', o); msg(ok + ' document(s) ajouté(s).'); ACT.gxInsOuvrir({ dataset: { id: i.id } }); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); }
    };

    // campagne : planification de l'échantillon et affectation des inspecteurs
    ACT.gxPlanifier = async () => {
      const d = derive(); const deja = new Set((S.data.insp_plan || []).filter(p => p.campagne === campagne()).map(p => p.producteur)); const fait = new Set(d.inspected);
      const a = d.sample.filter(x => !deja.has(x.p.id) && !fait.has(x.p.id)); if (!a.length) return msg('Tout l’échantillon de la campagne est déjà planifié ou inspecté.');
      let n = 0; for (const x of a) { try { await GX.ecrireDoc('insp_plan', { id: 'PLAN-' + campagne() + '-' + x.p.id, campagne: campagne(), producteur: x.p.id, motif: (x.r || []).join(', ') || 'Tirage au hasard', statut: 'Planifiée', inspecteur: '', prevuLe: '', maj: todayISO }); n++; } catch (x2) { msg('Enregistrement refusé : ' + x2.message, true); break; } }
      msg(n + ' inspection(s) planifiée(s).'); render();
    };
    ACT.gxAffecter = async (el) => {
      const p = (S.data.insp_plan || []).find(x => x.id === el.dataset.id); if (!p) return;
      const ins = (document.getElementById('gx-aff-' + p.id) || {}).value || ''; const le = (document.getElementById('gx-le-' + p.id) || {}).value || '';
      const m = (S.data.producteurs || []).find(x => x.id === p.producteur) || {};
      if (ins && m.nom && GX.norm(ins).split(' ').includes(GX.norm(m.nom))) return toast('Même nom de famille que le membre : choisissez un autre inspecteur.', true);
      try { await GX.ecrireDoc('insp_plan', { ...p, inspecteur: ins, prevuLe: le, statut: ins ? 'Assignée' : 'Planifiée', maj: todayISO }); msg('Inspection de ' + p.producteur + (ins ? ' confiée à ' + ins : ' sans inspecteur') + '.'); render(); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); }
    };
    ACT.gxInspecter = (el) => { const p = (S.data.insp_plan || []).find(x => x.id === el.dataset.id); if (!p) return; S.gxPlanIns = p; ACT.newInsp(); };

    // import Excel des inspections (fiches de terrain ou export d'une application mobile)
    const CH_INS = [
      { k: 'producteur', l: 'Membre (code ou nom)', requis: true, syn_col: ['code producteur', 'code membre', 'producteur', 'membre', 'nom du producteur'] },
      { k: 'date', l: 'Date de l’inspection', type: 'date', requis: true, syn_col: ['date', 'date inspection', 'date de visite'] },
      { k: 'inspecteur', l: 'Inspecteur', requis: true, syn_col: ['inspecteur', 'nom inspecteur', 'agent'] },
      { k: 'type', l: 'Type', type: 'choix', options: ['Initiale', 'Annuelle', 'Non annoncée', 'Suivi de NC', 'Contre-visite GEC-CI'], syn: { Annuelle: ['annuel', 'routine'], 'Non annoncée': ['inopinee', 'surprise'] } },
      { k: 'lat', l: 'Latitude', syn_col: ['latitude', 'lat', 'gps lat'] },
      { k: 'lon', l: 'Longitude', syn_col: ['longitude', 'lon', 'long', 'gps lon'] },
      ...REF.check.map(q => ({ k: 'q_' + q.k, l: q.k + ' · ' + q.q.slice(0, 70), syn_col: [q.k.toLowerCase(), GX.norm(q.q).slice(0, 40)] })),
    ];
    const repNorm = (v) => { const s = GX.norm(v); if (!s) return ''; if (/^(c|oui|conforme|yes|ok)$/.test(s)) return 'C'; if (/^(nc|non|non conforme|no)$/.test(s)) return 'NC'; if (/^(na|n a|sans objet|non applicable)$/.test(s)) return 'NA'; return null; };
    ACT.gxImpIns = () => {
      if (!(S.data.producteurs || []).length) return msg('Importez d’abord les membres (GMR).', true);
      GX.importer({ titre: 'Importer des inspections internes', cle: 'inspections', champs: CH_INS, feuille: /inspect|controle|fia/i,
        preparer: () => { const mem = new Map(), nom = new Map(); S.data.producteurs.forEach(p => { mem.set(p.id, p); nom.set(GX.norm(p.nom + ' ' + p.prenoms), p); }); return { mem, nom, liste: S.data.inspections.slice(), ncs: S.data.nc.slice() }; },
        construire: (o, c) => {
          const k = String(o.producteur).trim(); const p = c.mem.get(k) || c.nom.get(GX.norm(k)); if (!p) throw new Error(`membre « ${k} » introuvable`);
          const reponses = {}; for (const q of REF.check) { const v = o['q_' + q.k]; if (v == null || v === '') continue; const r = repNorm(v); if (r == null) throw new Error(`réponse « ${v} » illisible au point ${q.k} (C, NC ou NA)`); reponses[q.k] = r; }
          if (!Object.keys(reponses).length) throw new Error('aucune réponse aux points de contrôle');
          const id = nextId(c.liste, 'INS-' + String(o.date).slice(0, 4) + '-', 4);
          const rec = { id, date: o.date, type: o.type || 'Annuelle', producteur: p.id, inspecteur: String(o.inspecteur).trim(), photo: false, lat: o.lat || '', lon: o.lon || '', gps: gpsOk(o), reponses, statut: 'Réalisée', importe: true };
          c.liste.push(rec);
          const ncs = Object.entries(reponses).filter(([, v]) => v === 'NC').map(([qk]) => { const q = REF.check.find(x => x.k === qk); const nc = { id: nextId(c.ncs, `NC-${String(o.date).slice(0, 4)}-`, 4), date: o.date, producteur: p.id, source: 'Inspection', inspection: id, exigence: 'CHECK-RA-01 ' + qk + ' · ' + q.dom, constat: q.q + ' : non respecté', gravite: 'Mineure', echeance: addDays(o.date, ncDelay('Mineure')), action: '', responsable: 'Responsable du système', statut: 'Ouvert', inspecteur: rec.inspecteur }; c.ncs.push(nc); return nc; });
          return { rec: { ins: rec, ncs } };
        },
        ecrire: async (r) => { await GX.ecrireDoc('inspections', r.ins); for (const n of r.ncs) await GX.ecrireDoc('nc', n); },
        apres: (b) => { msg(`${b.total - b.echecs.length} inspection(s) importée(s). Les non-conformités créées sont « mineures » par défaut : ajustez leur gravité.`); if (GX.role !== 'admin') GX.notifier({ type: 'import', titre: `Import de ${b.total - b.echecs.length} inspection(s)`, detail: `Par ${GX.email}.`, page: 'sci' }); },
      });
    };

    // rapport final d'inspection interne et auto-évaluation (1.4.2, 1.4.3)
    function rapportHTML() {
      const d = derive(); const I = (S.data.inspections || []).filter(i => String(i.date).slice(0, 4) === campagne());
      const doms = {}; I.forEach(i => Object.entries(i.reponses || {}).forEach(([k, v]) => { const q = REF.check.find(x => x.k === k); if (!q || v === 'NA') return; const D = doms[q.dom] = doms[q.dom] || { c: 0, n: 0 }; D.n++; if (v === 'C') D.c++; }));
      const dec = {}; I.forEach(i => { const k = i.decision || 'Sans décision'; dec[k] = (dec[k] || 0) + 1; });
      return `<div class="gx-pv"><div class="gx-pv-h"><div><b>${e_(S.cfg.structure || '')}</b><br><span>${e_(S.cfg.code || '')}</span></div><div style="text-align:right"><b>Campagne ${e_(campagne())}</b><br><span>PR-INS-RA-01 · exigences 1.4.1 à 1.4.3</span></div></div>
        <h2>Rapport final d’inspection interne et auto-évaluation</h2>
        <p>${I.length} inspection(s) sur un échantillon de ${d.target} membre(s) ; ${d.sample.filter(x => d.inspected.includes(x.p.id)).length} membre(s) de l’échantillon inspecté(s).</p>
        <h3>Conformité par domaine</h3><table class="gx-t"><thead><tr><th>Domaine</th><th>Points vérifiés</th><th>Conformes</th></tr></thead><tbody>${Object.entries(doms).map(([k, v]) => `<tr><td>${e_(k)}</td><td>${v.n}</td><td>${v.n ? Math.round(100 * v.c / v.n) : 0} %</td></tr>`).join('') || '<tr><td colspan="3">Aucune réponse.</td></tr>'}</tbody></table>
        <h3>Décisions sur le statut des membres</h3><p>${Object.entries(dec).map(([k, v]) => `${e_(k)} : ${v}`).join(' · ') || '—'}</p>
        <table class="gx-t"><thead><tr><th>Inspection</th><th>Membre</th><th>Date</th><th>NC</th><th>Décision</th><th>Signée par</th><th>Retour</th></tr></thead><tbody>${I.map(i => `<tr><td>${e_(i.id)}</td><td>${e_(i.producteur)}</td><td>${dfr(i.date)}</td><td>${ncsDe(i).length}</td><td>${e_(i.decision || '—')}</td><td>${e_(i.decisionPar || '—')}${i.decisionLe ? ' · ' + dfr(i.decisionLe) : ''}</td><td>${i.retourLe ? dfr(i.retourLe) : '—'}</td></tr>`).join('')}</tbody></table>
        <div class="gx-pv-sig"><div>Le responsable du système interne<br><br><br>${e_(S.cfg.rsi || '')}</div><div>Le comité des approbations et sanctions<br><br><br></div><div>Le président du conseil d’administration<br><br><br></div></div>
        <p class="gx-muted">Rapport établi automatiquement par GEC-CI Pro le ${new Date().toLocaleDateString('fr-FR')} à partir des inspections enregistrées. Il sert de base à l’auto-évaluation annuelle (1.4.2).</p></div>`;
    }
    GX.rapportInspection = rapportHTML;
    ACT.gxRapportIns = () => { const w = window.open('', '_blank'); if (!w) return msg('Autorisez l’ouverture de fenêtres pour imprimer le rapport.', true); w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Rapport inspection interne ${campagne()}</title><style>body{font-family:Arial,sans-serif;color:#0A1628;margin:24px}.gx-t{width:100%;border-collapse:collapse;font-size:12px}.gx-t th,.gx-t td{border:1px solid #ccd3dc;padding:5px;text-align:left}.gx-pv-h{display:flex;justify-content:space-between;border-bottom:2px solid #D9B23A;padding-bottom:8px}.gx-pv h2{text-align:center}.gx-pv-sig{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:22px;text-align:center}.gx-muted{color:#5b6b7f;font-size:12px}</style></head><body>${rapportHTML()}</body></html>`); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (x) { } }, 300); };

    const PS0 = PAGES.sci;
    PAGES.sci = function (d) {
      let h = String(PS0.apply(this, arguments)); if (/Module réservé/.test(h)) return h;
      h = h.replace(/<tr><td class="code">(INS-[^<]+)<\/td>([\s\S]*?)<\/tr>/g, (m, id, mid) => { const i = insDe(id); if (!i) return m; return `<tr class="clk" tabindex="0" data-act="gxInsOuvrir" data-id="${e_(id)}"><td class="code">${id}</td>${mid.replace(/<td>(?:<span class="chip ok">Photo \+ GPS<\/span>|<span class="chip warn">Preuve incomplète<\/span>)<\/td>$/, '')}<td>${i.photo && i.gps ? chip('Photo + GPS', 'ok') : chip('Preuve incomplète', 'warn')}<div>${chip(etape(i).t, etape(i).k)}</div>${i.decision ? `<div class="note">${e_(i.decision)}</div>` : ''}</td></tr>`; });
      h = h.replace('<button class="btn primary" data-act="newInsp"', `<button class="btn" data-act="gxImpIns" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Importer des inspections (Excel)</button><button class="btn" data-act="gxRapportIns">Rapport final</button><button class="btn primary" data-act="newInsp"`);
      const P = (S.data.insp_plan || []).filter(p => p.campagne === campagne());
      const cnt = (s) => P.filter(p => p.statut === s).length; const I = (S.data.inspections || []).filter(i => String(i.date).slice(0, 4) === campagne());
      const insps = d.inspecteurs || [];
      const plan = `<div class="card"><h2>Campagne ${e_(campagne())} : planification et suivi <span class="sub">${P.length} planifiée(s) · ${cnt('Assignée')} assignée(s) · ${cnt('Réalisée')} réalisée(s) · ${I.filter(i => i.revuLe).length} revue(s) · ${I.filter(i => i.decision).length} décision(s) · ${I.filter(i => i.retourLe).length} retour(s) au producteur</span></h2>
        <div class="toolbar"><button class="btn" data-act="gxPlanifier" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Planifier l’échantillon</button></div>
        ${P.length ? `<div class="gx-scroll"><table class="gx-t"><thead><tr><th>Membre</th><th>Motif</th><th>Inspecteur</th><th>Prévue le</th><th>État</th><th></th></tr></thead><tbody>${P.map(p => `<tr><td>${pname(d, p.producteur)}</td><td>${e_(p.motif || '')}</td><td>${p.statut === 'Réalisée' ? e_(p.inspecteur || '') : `<select class="inp" id="gx-aff-${e_(p.id)}"><option value="">—</option>${insps.map(n => `<option ${n === p.inspecteur ? 'selected' : ''}>${e_(n)}</option>`).join('')}</select>`}</td><td>${p.statut === 'Réalisée' ? (p.prevuLe ? dfr(p.prevuLe) : '') : `<input class="inp" type="date" id="gx-le-${e_(p.id)}" value="${e_(p.prevuLe || '')}">`}</td><td>${chip(e_(p.statut), p.statut === 'Réalisée' ? 'ok' : p.statut === 'Assignée' ? 'info' : 'warn')}</td><td>${p.statut === 'Réalisée' ? (p.inspection ? `<button class="btn small" data-act="gxInsOuvrir" data-id="${e_(p.inspection)}">Dossier</button>` : '') : `<button class="btn small" data-act="gxAffecter" data-id="${e_(p.id)}" ${canWrite() ? '' : 'disabled'}>Affecter</button> <button class="btn small" data-act="gxInspecter" data-id="${e_(p.id)}" ${canWrite() ? '' : 'disabled'}>Inspecter</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Aucune inspection planifiée : le bouton crée une ligne par membre de l’échantillon prioritaire.</p>'}</div>`;
      const i0 = h.indexOf('<div class="toolbar"><h2 style="margin:0;font-size:17px">Inspections</h2>');
      return i0 > 0 ? h.slice(0, i0) + plan + h.slice(i0) : h + plan;
    };

    // non-conformités : CAPA complet (correction, analyse des causes, action corrective, vérification, documents)
    if (typeof ncForm === 'function' && ACT.saveNC) {
      const NF0 = ncForm;
      ncForm = function (n) {
        let h = NF0(n); n = n || {};
        const dt = (id, v) => `<input class="inp" type="date" id="${id}" value="${e_(v || '')}">`;
        const capa = `<div class="card"><h2>CAPA <span class="sub">correction, causes, action corrective, efficacité</span></h2><div class="form">
          <label>Correction immédiate faite le${dt('gx-nc-corrLe', n.correctionLe)}</label><label>Action corrective terminée le${dt('gx-nc-actLe', n.actionLe)}</label>
          <label class="wide">Pourquoi n° 1 (cause directe)<input class="inp" id="gx-nc-p1" value="${e_((n.pourquoi || [])[0] || '')}"></label>
          <label class="wide">Pourquoi n° 2<input class="inp" id="gx-nc-p2" value="${e_((n.pourquoi || [])[1] || '')}"></label>
          <label class="wide">Pourquoi n° 3 (cause profonde)<input class="inp" id="gx-nc-p3" value="${e_((n.pourquoi || [])[2] || '')}"></label></div>
          ${n.inspection ? `<p class="note">Ouverte par l’inspection <a data-act="gxInsOuvrir" data-id="${e_(n.inspection)}" style="cursor:pointer;text-decoration:underline">${e_(n.inspection)}</a></p>` : ''}
          ${n.id ? `${GX.listeHTML(n.pieces, SORTES_NC)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-nc', SORTES_NC)}<button class="btn small" data-act="gxNcPiece" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button></div>` : ''}</div>`;
        return h.replace(/<\/div>(\s*)(\$\{|<p class="note">Auteur du constat|$)/, (m, sp, rest) => '</div>' + capa + sp + rest);
      };
      ACT.saveNC = async () => {
        const ed = S.editing; const st = val('n-st'); const g = val('n-grav'); const date = ed?.date || todayISO; const closing = st === 'Fermé' || st === 'Vérifié efficace';
        if (!val('n-const')) return toast('Décrivez le constat.', true);
        if (closing && !val('n-prv') && !((ed && ed.pieces) || []).some(p => p.sorte === 'preuve')) return toast('Clôture refusée : joignez la preuve de correction.', true);
        if (closing && !val('n-ver')) return toast('Indiquez le vérificateur qui a constaté la correction.', true);
        if (closing && ed?.inspecteur && val('n-ver').toLowerCase() === ed.inspecteur.toLowerCase()) return toast('Le vérificateur doit être différent de l’auteur du constat.', true);
        if (closing && !(val('gx-nc-corrLe') && (val('n-cause') || val('gx-nc-p1')))) return toast('Clôture refusée : indiquez la date de correction et la cause.', true);
        if (st === 'Vérifié efficace' && !val('n-eff')) return toast('Indiquez la date de vérification de l’efficacité.', true);
        const n = { ...(ed || {}), id: ed?.id || nextId(S.data.nc, `NC-${yearOf(date)}-`, 4), date, source: ed?.source || val('n-src'), producteur: val('n-prod'), exigence: val('n-exi'), gravite: g, constat: val('n-const'), cause: val('n-cause'), action: val('n-act'), responsable: val('n-resp'), echeance: val('n-ech') || addDays(date, ncDelay(g)), statut: st, verificateur: val('n-ver'), efficacite: val('n-eff'), preuve: val('n-prv'), cloture: closing ? (ed?.cloture || todayISO) : '',
          correctionLe: val('gx-nc-corrLe'), actionLe: val('gx-nc-actLe'), pourquoi: [val('gx-nc-p1'), val('gx-nc-p2'), val('gx-nc-p3')], maj: todayISO };
        if (await put('nc', n)) { toast('NC ' + n.id + ' enregistrée.' + (g !== 'Mineure' && !closing && n.producteur ? ' Ventes certifiées du membre suspendues.' : '')); closeDrawer(); }
      };
      ACT.gxNcPiece = async () => {
        const ed = S.editing; if (!ed || !ed.id) return; const cur = (S.data.nc || []).find(x => x.id === ed.id) || ed;
        const sorte = (document.getElementById('gx-s-nc') || {}).value || 'autre';
        const r = await ajouterPieces('nc', cur, sorte); if (r) ACT.editNC({ dataset: { id: r.id } });
      };
      GX.ouvrirRef.nc = (id) => ACT.editNC({ dataset: { id } });
    }
  }

  /* =================================================================
     Lot 8 · audit interne complet : dossier d'audit (plan, phases,
     échantillon selon le risque, liste de contrôle par exigence,
     entretiens, constats et NC, documents, piste d'audit, rapport)
     et registre des auditeurs avec leurs engagements.
     Repères : Rainforest Alliance, Règles d'audit SA-R-GA-5-V1
     (9 août 2024, applicables depuis le 1er septembre 2024), appliquées
     ici à l'audit interne comme préparation à l'audit de l'organisme.
     ================================================================= */
  if (F === 'ra' && PAGES.audits && ACT.saveAud && document.getElementById('ra14')) {
    ['audit_dossier', 'auditeurs'].forEach(c => { if (typeof COLS !== 'undefined' && !COLS.includes(c)) { COLS.push(c); if (!S.data[c]) S.data[c] = []; } });
    let ITEMS = []; try { ITEMS = JSON.parse(document.getElementById('ra14').textContent).items || []; } catch (x) { }
    const CHAPITRES = [['1', 'Gestion'], ['2', 'Traçabilité'], ['3', 'Revenu et responsabilité partagée'], ['4', 'Agriculture'], ['5', 'Social'], ['6', 'Environnement'], ['R', 'Règlement européen (RDUE)']];
    const PHASES = [['plan', 'Plan d’audit communiqué'], ['ouverture', 'Réunion d’ouverture'], ['installations', 'Visite des installations'], ['systeme', 'Revue du système de gestion et des documents'], ['entretiens', 'Entretiens et dossiers des travailleurs'], ['terrain', 'Visites des exploitations de l’échantillon'], ['cloture', 'Réunion de clôture'], ['rapport', 'Rapport remis']];
    // Règles d'audit SA-R-GA-5-V1, tableau AR9 : entretiens minimum selon le nombre de travailleurs non administratifs
    const AR9 = [[5, 'tous', 'tous'], [10, 6, 6], [50, 9, 6], [100, 15, 7], [250, 20, 10], [500, 32, 12], [1500, 40, 15], [4000, 50, 18], [Infinity, 65, 25]];
    const CATS_ENT = ['Producteur', 'Productrice', 'Travailleur', 'Travailleuse', 'Jeune', 'Comité (réclamation, genre, évaluer et traiter)', 'Direction ou personnel', 'Communauté ou autorité locale'];
    const TYPES_CST = ['NC majeure', 'NC mineure', 'Observation', 'Point d’attention'];
    const SORTES_AUD = { plan: 'Plan d’audit', presence: 'Liste de présence (ouverture ou clôture)', photo: 'Photo', preuve: 'Preuve d’un constat', rapport: 'Rapport signé', autre: 'Autre document' };
    const SORTES_AUDITEUR = { confidentialite: 'Accord de confidentialité signé', impartialite: 'Engagement d’impartialité signé', conflits: 'Déclaration de conflits d’intérêts', cv: 'CV ou certificat de formation', autre: 'Autre document' };
    const audDe = (id) => (S.data.audits || []).find(a => a.id === id);
    const dosDe = (id) => (S.data.audit_dossier || []).find(x => x.id === id) || { id, controle: {}, entretiens: [], constats: [], echantillon: [], phases: {}, equipe: [], perimetre: CHAPITRES.map(c => c[0]), trace: [] };
    const AUD = () => S.data.auditeurs || [];
    const ilYa12 = (iso) => iso && iso >= addDays(todayISO, -365);
    const engage = (a) => !!(a && ilYa12(a.confidentialiteLe) && ilYa12(a.impartialiteLe) && ilYa12(a.conflitsLe));
    const prvDe = (num) => (S.data.preuves || []).find(p => p.num === num);
    const itemsPerimetre = (d) => ITEMS.filter(i => (d.perimetre || []).includes(i.num[0]));
    async function ecrireDos(d, action) {
      const o = { ...d, trace: [...(d.trace || []), { le: new Date().toISOString(), par: GX.email || '', action }].slice(-500), maj: todayISO };
      await GX.ecrireDoc('audit_dossier', o); return o;
    }
    GX.audTailleEchantillon = (n) => n <= 0 ? 0 : n < 3 ? n : Math.max(3, Math.ceil(Math.sqrt(n)));
    GX.audEntretiensMin = (n) => { const r = AR9.find(x => n <= x[0]); return r ? { total: r[1], individuels: r[2] } : null; };

    // échantillon d'exploitations : racine carrée arrondie au-dessus (3 au moins), au moins 20 % à risque élevé dont la moitié en aire protégée, au moins 10 % à risque moyen, tous les villages représentés
    function calculerEchantillon() {
      const P = (S.data.producteurs || []).filter(p => !p.statut || /actif/i.test(p.statut));
      const pa = S.data.parcelles || [];
      const info = P.map(p => { const ps = pa.filter(x => x.producteur === p.id); const niv = ps.reduce((m, x) => { const r = x.risque || (GX.risqueCalcule ? GX.risqueCalcule(x).niveau : 'Faible'); return (RANG[r] || 0) > (RANG[m] || 0) ? r : m; }, 'Faible'); return { p, niv, prot: ps.some(x => x.zoneProtegee), nc: (S.data.nc || []).some(n => n.producteur === p.id && !(n.statut === 'Fermé' || n.statut === 'Vérifié efficace')) }; });
      const n = GX.audTailleEchantillon(info.length); const pris = new Map(); const add = (x, m) => { if (pris.size < n && !pris.has(x.p.id)) pris.set(x.p.id, { id: x.p.id, village: x.p.village || '', motif: m }); };
      const melange = (L) => L.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      const hauts = info.filter(x => x.niv === 'Élevé'), prot = hauts.filter(x => x.prot), moy = info.filter(x => x.niv === 'À vérifier');
      const nH = Math.ceil(n * 0.2), nM = Math.ceil(n * (hauts.length ? 0.1 : 0.2));
      melange(prot).slice(0, Math.ceil(nH / 2)).forEach(x => add(x, 'Risque élevé : aire protégée'));
      melange(hauts).filter(x => !pris.has(x.p.id)).slice(0, Math.max(0, nH - [...pris.values()].length)).forEach(x => add(x, 'Risque élevé de déforestation'));
      const avant = pris.size; melange(moy).slice(0, nM).forEach(x => add(x, 'Risque moyen (à vérifier)')); void avant;
      melange(info.filter(x => x.nc)).forEach(x => { if (pris.size < n) add(x, 'Non-conformité ouverte'); });
      const villages = [...new Set(info.map(x => x.p.village || ''))];
      villages.forEach(v => { if (![...pris.values()].some(e => e.village === v)) { const c = melange(info.filter(x => (x.p.village || '') === v))[0]; if (c && pris.size < n) add(c, 'Représentation du village ' + (v || 'non renseigné')); } });
      melange(info).forEach(x => add(x, 'Tirage au hasard'));
      return { taille: n, total: info.length, liste: [...pris.values()].map(e => ({ ...e, visiteLe: '', resultat: '' })), hauts: hauts.length, moyens: moy.length };
    }

    // ----- page : liste, registre des auditeurs, ou dossier d'un audit -----
    const PA0 = PAGES.audits;
    PAGES.audits = function () {
      const h0 = String(PA0.apply(this, arguments)); if (/Module réservé/.test(h0)) return h0;
      if (S.gxAud && audDe(S.gxAud)) return dossierHTML(S.gxAud);
      const L = (S.data.audits || []).filter(a => /interne|blanc/i.test(a.type || ''));
      const dossiers = `<div class="card"><h2>Dossiers d’audit interne et blanc <span class="sub">plan, échantillon, liste de contrôle, entretiens, constats, piste d’audit, rapport</span></h2>${L.length ? `<table class="gx-t"><tbody>${L.map(a => { const d = dosDe(a.id); const st = d.cloture ? chip('Clôturé le ' + dfr(d.cloture), 'ok') : chip('En cours', 'info'); return `<tr><td class="code">${e_(a.id)}</td><td>${e_(a.type)} · ${dfr(a.date)}</td><td>${st}</td><td><button class="btn small" data-act="gxAudOuvrir" data-id="${e_(a.id)}">Ouvrir le dossier</button></td></tr>`; }).join('')}</tbody></table>` : '<p class="note">Créez d’abord un audit interne ou blanc avec « + Nouvel audit », puis ouvrez son dossier.</p>'}</div>`;
      const A = AUD();
      const auditeurs = `<div class="card"><h2>Auditeurs et engagements <span class="sub">confidentialité, impartialité, conflits d’intérêts, renouvelés chaque année</span></h2>${A.length ? `<table class="gx-t"><thead><tr><th>Auditeur</th><th>Organisation</th><th>Qualification</th><th>Engagements</th><th></th></tr></thead><tbody>${A.map(a => `<tr><td>${e_(a.nom)}</td><td>${e_(a.organisation || '')}</td><td>${e_(a.qualification || '')}</td><td>${engage(a) ? chip('À jour', 'ok') : chip('Engagements à signer ou à renouveler', 'bad')}</td><td><button class="btn small" data-act="gxAuditeur" data-id="${e_(a.id)}">Fiche</button></td></tr>`).join('')}</tbody></table>` : '<p class="note">Aucun auditeur enregistré.</p>'}<button class="btn small" data-act="gxAuditeur" ${canWrite() ? '' : 'disabled'}>+ Auditeur</button></div>`;
      const i0 = h0.indexOf('<div class="card"><h2>Les trois audits');
      return i0 > 0 ? h0.slice(0, i0) + dossiers + auditeurs + h0.slice(i0) : h0 + dossiers + auditeurs;
    };
    ACT.gxAudOuvrir = (el) => { S.gxAud = el.dataset.id; S.gxAudTab = S.gxAudTab || 'plan'; closeDrawer(); if (S.page !== 'audits') go('audits'); else render(); };
    ACT.gxAudFermer = () => { S.gxAud = null; render(); };
    ACT.gxAudTab = (el) => { S.gxAudTab = el.dataset.t; render(); };
    GX.ouvrirRef.audits = (id) => ACT.gxAudOuvrir({ dataset: { id } });
    if (ACT.editAud) { const EA0 = ACT.editAud; ACT.editAud = function (el) { EA0.apply(this, arguments); const a = audDe(el.dataset.id); if (a && /interne|blanc/i.test(a.type || '') && S.drawer) { S.drawer = S.drawer.replace('<footer>', `<footer><button class="btn" data-act="gxAudOuvrir" data-id="${e_(a.id)}">Ouvrir le dossier complet</button>`); render(); } }; }

    function dossierHTML(id) {
      const a = audDe(id), d = dosDe(id), tab = S.gxAudTab || 'plan', peut = canWrite() && S.mode === 'db' && !d.cloture;
      const T = [['plan', 'Plan et phases'], ['echantillon', 'Échantillon'], ['controle', 'Liste de contrôle'], ['entretiens', 'Entretiens'], ['constats', 'Constats et NC'], ['documents', 'Documents'], ['piste', 'Piste d’audit'], ['rapport', 'Rapport et clôture']];
      const dt = (idx, v, dis) => `<input class="inp" type="date" id="${idx}" value="${e_(v || '')}" ${dis ? 'disabled' : ''}>`;
      let corps = '';
      if (tab === 'plan') {
        corps = `<div class="form"><label class="wide">Objectifs de l’audit<textarea class="inp" id="gx-au-obj" rows="2" ${peut ? '' : 'disabled'}>${e_(d.objectifs || 'Vérifier la conformité du système interne et des membres à la Norme Rainforest Alliance avant l’audit de l’organisme certificateur.')}</textarea></label>
          <div class="wide"><b>Périmètre (chapitres)</b><div class="gx-row">${CHAPITRES.map(c => `<label class="chk"><input type="checkbox" class="gx-au-ch" value="${c[0]}" ${(d.perimetre || []).includes(c[0]) ? 'checked' : ''} ${peut ? '' : 'disabled'}> ${c[0]}. ${e_(c[1])}</label>`).join('')}</div></div>
          <div class="wide"><b>Équipe d’audit</b><div class="gx-row">${AUD().map(x => `<label class="chk"><input type="checkbox" class="gx-au-eq" value="${e_(x.id)}" ${(d.equipe || []).includes(x.id) ? 'checked' : ''} ${peut ? '' : 'disabled'}> ${e_(x.nom)} ${engage(x) ? '' : chip('engagements manquants', 'bad')}</label>`).join('') || '<span class="note">Ajoutez d’abord les auditeurs dans la liste des audits.</span>'}</div></div>
          <label class="chk wide"><input type="checkbox" id="gx-au-indep" ${d.independance ? 'checked' : ''} ${peut ? '' : 'disabled'}> Aucun membre de l’équipe n’a conçu ou géré le système audité (indépendance)</label></div>
          <table class="gx-t"><thead><tr><th>Phase</th><th>Date</th></tr></thead><tbody>${PHASES.map(([k, l]) => `<tr><td>${e_(l)}</td><td>${dt('gx-au-ph-' + k, (d.phases || {})[k], !peut)}</td></tr>`).join('')}</tbody></table>
          <div class="toolbar"><button class="btn primary" data-act="gxAudPlanSave" ${peut ? '' : 'disabled'}>Enregistrer le plan</button></div>`;
      } else if (tab === 'echantillon') {
        const E = d.echantillon || []; const nAud = Math.max(1, (d.equipe || []).length);
        corps = `<p class="note">Règle appliquée (Règles d’audit RA SA-R-GA-5-V1, 2.3) : racine carrée du nombre de petites exploitations, arrondie au-dessus, au moins 3 ; au moins 20 % à risque élevé de déforestation dont la moitié en aire protégée, au moins 10 % à risque moyen ; tous les villages représentés ; 6 petites exploitations au plus par auditeur et par jour. Toutes les exploitations sont traitées ici comme petites.</p>
          ${d.echantillonInfo ? `<p>${chip(d.echantillonInfo.taille + ' exploitation(s) sur ' + d.echantillonInfo.total, 'info')} ${chip(Math.ceil(E.length / (6 * nAud)) + ' jour(s) de terrain pour ' + nAud + ' auditeur(s)', 'gold')}</p>` : ''}
          <div class="toolbar"><button class="btn" data-act="gxAudEchantillon" ${peut ? '' : 'disabled'}>${E.length ? 'Recalculer l’échantillon' : 'Calculer l’échantillon selon le risque'}</button></div>
          ${E.length ? `<table class="gx-t"><thead><tr><th>Membre</th><th>Village</th><th>Motif</th><th>Visité le</th><th>Résultat</th></tr></thead><tbody>${E.map((x, i) => `<tr><td class="code">${e_(x.id)}</td><td>${e_(x.village)}</td><td>${e_(x.motif)}</td><td>${dt('gx-au-v' + i, x.visiteLe, !peut)}</td><td>${selH('gx-au-r' + i, ['', 'Conforme', 'Non-conformité relevée', 'Absent, remplacé'], x.resultat || '', peut ? '' : 'disabled')}</td></tr>`).join('')}</tbody></table><div class="toolbar"><button class="btn primary" data-act="gxAudVisites" ${peut ? '' : 'disabled'}>Enregistrer les visites</button></div>` : ''}`;
      } else if (tab === 'controle') {
        const I = itemsPerimetre(d); const C = d.controle || {}; const fait = I.filter(i => C[i.num] && C[i.num].st && C[i.num].st !== 'Non vérifié').length;
        corps = `<p>${chip(fait + ' / ' + I.length + ' exigences vérifiées', fait === I.length ? 'ok' : 'warn')} ${chip(I.filter(i => (C[i.num] || {}).st === 'NC').length + ' non conforme(s)', 'bad')}</p>
          <div class="gx-scroll" style="max-height:560px"><table class="gx-t"><thead><tr><th>Exigence</th><th>À vérifier</th><th>Preuve plateforme</th><th>Résultat</th><th>Constat ou preuve vue</th></tr></thead><tbody>${I.map(i => { const c = C[i.num] || {}; const pv = prvDe(i.num); return `<tr><td class="code">${e_(i.num)}<div class="note">${e_(i.type)} · risque ${e_(i.risque_audit || '')}</div></td><td>${e_(i.resume)}<details><summary class="note">Guide</summary><div class="note"><b>Documents :</b> ${(i.preuves_doc || []).map(e_).join(' ; ')}<br><b>Terrain :</b> ${(i.preuves_terrain || []).map(e_).join(' ; ')}<br><b>Entretiens :</b> ${(i.entretiens || []).map(e_).join(' ; ')}${i.piege_terrain ? '<br><b>Piège :</b> ' + e_(i.piege_terrain) : ''}</div></details></td><td>${pv ? chip(e_(pv.statut || '—'), pv.statut === 'Validée GEC-CI' ? 'ok' : 'info') + ((pv.pieces || []).length ? `<div class="note">${pv.pieces.length} document(s)</div>` : '') : '<span class="note">aucune</span>'}</td><td>${selH('gx-au-c-' + i.num.replace(/\W/g, '_'), ['Non vérifié', 'C', 'NC', 'NA'], c.st || 'Non vérifié', peut ? '' : 'disabled')}</td><td><input class="inp" id="gx-au-n-${i.num.replace(/\W/g, '_')}" value="${e_(c.note || '')}" ${peut ? '' : 'disabled'}></td></tr>`; }).join('')}</tbody></table></div>
          <div class="toolbar"><button class="btn primary" data-act="gxAudControleSave" ${peut ? '' : 'disabled'}>Enregistrer la liste de contrôle</button></div><p class="note">Une exigence « NC » crée un constat à classer dans l’onglet « Constats et NC ».</p>`;
      } else if (tab === 'entretiens') {
        const E = d.entretiens || []; const m = d.travailleurs ? GX.audEntretiensMin(+d.travailleurs) : null;
        corps = `<div class="form"><label>Travailleurs non administratifs (pour le minimum d’entretiens)<input class="inp" type="number" min="0" id="gx-au-trav" value="${e_(d.travailleurs ?? '')}" ${peut ? '' : 'disabled'}></label><span>${m ? `<p>${chip('Minimum : ' + m.total + ' personnes, dont ' + m.individuels + ' en entretien individuel (tableau AR9)', 'info')}</p>` : ''}</span></div>
          <p>${chip(E.reduce((s, x) => s + (+x.nb || 1), 0) + ' personne(s) entendue(s) en ' + E.length + ' entretien(s)', 'info')} ${chip(E.filter(x => x.mode === 'Individuel').length + ' individuel(s)', '')}</p>
          ${E.length ? `<table class="gx-t"><thead><tr><th>Date</th><th>Catégorie</th><th>Mode</th><th>Personnes</th><th>Lieu</th><th>Sujet et éléments clés (sans nom)</th><th>Exigence</th></tr></thead><tbody>${E.map(x => `<tr><td>${dfr(x.date)}</td><td>${e_(x.categorie)}</td><td>${e_(x.mode)}</td><td>${e_(x.nb)}</td><td>${e_(x.lieu || '')}</td><td>${e_(x.resume)}</td><td class="code">${e_(x.exigence || '')}</td></tr>`).join('')}</tbody></table>` : ''}
          <div class="card"><h2>Nouvel entretien</h2><div class="form"><label>Date${dt('gx-au-e-date', todayISO, !peut)}</label><label>Catégorie${selH('gx-au-e-cat', CATS_ENT, CATS_ENT[0], peut ? '' : 'disabled')}</label><label>Mode${selH('gx-au-e-mode', ['Individuel', 'Groupe'], 'Individuel', peut ? '' : 'disabled')}</label>
          <label>Nombre de personnes<input class="inp" type="number" min="1" max="6" id="gx-au-e-nb" value="1" ${peut ? '' : 'disabled'}></label><label>Lieu<input class="inp" id="gx-au-e-lieu" ${peut ? '' : 'disabled'}></label><label>Exigence liée<input class="inp" id="gx-au-e-exi" placeholder="ex. 5.1.3" ${peut ? '' : 'disabled'}></label>
          <label class="wide">Sujet et éléments clés, sans nom de la personne<textarea class="inp" id="gx-au-e-res" rows="2" ${peut ? '' : 'disabled'}></textarea></label></div><button class="btn primary" data-act="gxAudEntretien" ${peut ? '' : 'disabled'}>Ajouter l’entretien</button></div>`;
      } else if (tab === 'constats') {
        const K = d.constats || [];
        corps = `${K.length ? `<table class="gx-t"><thead><tr><th>N°</th><th>Type</th><th>Exigence</th><th>Constat</th><th>Preuve</th><th>NC</th></tr></thead><tbody>${K.map((k, i) => `<tr><td class="code">${i + 1}</td><td>${peut && !k.nc ? selH('gx-au-k-t' + i, TYPES_CST, k.type || 'NC mineure') : chip(e_(k.type), /NC/.test(k.type) ? 'bad' : 'info')}</td><td class="code">${e_(k.exigence || '')}</td><td>${e_(k.constat)}</td><td>${e_(k.preuve || '')}</td><td>${k.nc ? `<a data-act="editNC" data-id="${e_(k.nc)}" style="cursor:pointer;text-decoration:underline">${e_(k.nc)}</a>` : /NC/.test(k.type || 'NC mineure') ? `<button class="btn small" data-act="gxAudCreerNC" data-i="${i}" ${peut ? '' : 'disabled'}>Créer la NC</button>` : '—'}</td></tr>`).join('')}</tbody></table>` : '<p class="note">Aucun constat.</p>'}
          <div class="card"><h2>Nouveau constat</h2><div class="form"><label>Type${selH('gx-au-k-type', TYPES_CST, 'NC mineure', peut ? '' : 'disabled')}</label><label>Exigence<input class="inp" id="gx-au-k-exi" ${peut ? '' : 'disabled'}></label>
          <label class="wide">Constat (fait observé)<textarea class="inp" id="gx-au-k-cst" rows="2" ${peut ? '' : 'disabled'}></textarea></label><label class="wide">Preuve (document, observation, entretien)<input class="inp" id="gx-au-k-prv" ${peut ? '' : 'disabled'}></label></div><button class="btn primary" data-act="gxAudConstat" ${peut ? '' : 'disabled'}>Ajouter le constat</button></div>`;
      } else if (tab === 'documents') {
        corps = `${GX.listeHTML(d.pieces, SORTES_AUD)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-aud', SORTES_AUD)}<button class="btn small" data-act="gxAudPiece" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button></div><p class="note">Plan, listes de présence des réunions, photos du terrain, preuves des constats, rapport signé. Un document déposé ne peut plus être modifié ni supprimé.</p>`;
      } else if (tab === 'piste') {
        const tr = (d.trace || []).slice().reverse();
        corps = tr.length ? `<table class="gx-t"><thead><tr><th>Date et heure</th><th>Par</th><th>Action</th></tr></thead><tbody>${tr.map(t => `<tr><td>${new Date(t.le).toLocaleString('fr-FR')}</td><td>${e_(t.par)}</td><td>${e_(t.action)}</td></tr>`).join('')}</tbody></table>` : '<p class="note">La piste d’audit se remplit à chaque enregistrement du dossier.</p>';
      } else {
        const m = manquesCloture(a, d);
        corps = `${d.cloture ? `<p>${chip('Audit clôturé le ' + dfr(d.cloture) + ' par ' + e_(d.cloturePar || ''), 'ok')}</p>` : m.length ? `<p>${chip('Clôture impossible : ' + m.join(' ; '), 'bad')}</p>` : `<p>${chip('Prêt à clôturer', 'ok')}</p>`}
          <div class="form"><label class="wide">Conclusion de l’audit<textarea class="inp" id="gx-au-conc" rows="3" ${peut ? '' : 'disabled'}>${e_(d.conclusion || a.conclusion || '')}</textarea></label></div>
          <div class="toolbar"><button class="btn" data-act="gxAudImprimer" data-id="${e_(id)}">Imprimer ou enregistrer le rapport en PDF</button><button class="btn primary" data-act="gxAudCloturer" ${peut && !m.length ? '' : 'disabled'}>Clôturer l’audit</button></div>${rapportAudit(a, d)}`;
      }
      return `<section class="phead"><div><div class="eyebrow">Contrôle interne · dossier d’audit · Règles d’audit RA SA-R-GA-5-V1</div><h1>${e_(a.type)} ${e_(a.id)} du ${dfr(a.date)}</h1><p>${e_(a.perimetre || '')}</p></div></section>
        <div class="toolbar"><button class="btn" data-act="gxAudFermer">← Retour à la liste des audits</button></div>
        <div class="gx-tabs">${T.map(([k, l]) => `<button type="button" data-act="gxAudTab" data-t="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="card">${corps}</div>`;
    }
    function manquesCloture(a, d) {
      const m = []; const I = itemsPerimetre(d); const C = d.controle || {};
      const eq = AUD().filter(x => (d.equipe || []).includes(x.id));
      if (!eq.length) m.push('équipe d’audit à désigner');
      if (eq.some(x => !engage(x))) m.push('engagements des auditeurs à signer');
      if (!d.independance) m.push('indépendance de l’équipe à confirmer');
      const nv = I.filter(i => !(C[i.num] && C[i.num].st && C[i.num].st !== 'Non vérifié')).length; if (nv) m.push(nv + ' exigence(s) non vérifiée(s)');
      const ev = (d.echantillon || []).filter(x => !x.visiteLe).length; if (!(d.echantillon || []).length) m.push('échantillon à calculer'); else if (ev) m.push(ev + ' visite(s) à faire');
      if (!(d.phases || {}).cloture) m.push('réunion de clôture à dater');
      const sansNC = (d.constats || []).filter(k => /NC/.test(k.type) && !k.nc).length; if (sansNC) m.push(sansNC + ' NC à créer');
      return m;
    }
    function rapportAudit(a, d) {
      const I = itemsPerimetre(d); const C = d.controle || {}; const K = d.constats || []; const eq = AUD().filter(x => (d.equipe || []).includes(x.id));
      const parCh = CHAPITRES.filter(c => (d.perimetre || []).includes(c[0])).map(c => { const L = I.filter(i => i.num[0] === c[0]); return [c, L.filter(i => (C[i.num] || {}).st === 'C').length, L.filter(i => (C[i.num] || {}).st === 'NC').length, L.length]; });
      return `<div class="gx-pv" id="gx-au-rapport"><div class="gx-pv-h"><div><b>${e_(S.cfg.structure || '')}</b><br><span>${e_(S.cfg.code || '')}</span></div><div style="text-align:right"><b>${e_(a.id)}</b><br><span>PR-AUD-RA-01</span></div></div>
        <h2>Rapport d’${e_(String(a.type).toLowerCase())}</h2>
        <p><b>Objectifs :</b> ${e_(d.objectifs || '')}<br><b>Équipe :</b> ${eq.map(x => e_(x.nom)).join(', ') || '—'}<br><b>Phases :</b> ${PHASES.map(([k, l]) => (d.phases || {})[k] ? e_(l) + ' le ' + dfr(d.phases[k]) : '').filter(Boolean).join(' ; ') || '—'}</p>
        <h3>Résultats par chapitre</h3><table class="gx-t"><thead><tr><th>Chapitre</th><th>Exigences</th><th>Conformes</th><th>Non conformes</th></tr></thead><tbody>${parCh.map(([c, ok, nc, n]) => `<tr><td>${c[0]}. ${e_(c[1])}</td><td>${n}</td><td>${ok}</td><td>${nc}</td></tr>`).join('')}</tbody></table>
        <h3>Échantillon</h3><p>${(d.echantillon || []).length} exploitation(s) : ${(d.echantillon || []).map(x => e_(x.id) + ' (' + e_(x.motif) + ')').join(', ') || '—'}</p>
        <h3>Entretiens</h3><p>${(d.entretiens || []).length} entretien(s), ${(d.entretiens || []).reduce((s, x) => s + (+x.nb || 1), 0)} personne(s) entendue(s).</p>
        <h3>Constats</h3><table class="gx-t"><thead><tr><th>Type</th><th>Exigence</th><th>Constat</th><th>NC</th></tr></thead><tbody>${K.map(k => `<tr><td>${e_(k.type)}</td><td>${e_(k.exigence || '')}</td><td>${e_(k.constat)}</td><td>${e_(k.nc || '—')}</td></tr>`).join('') || '<tr><td colspan="4">Aucun constat.</td></tr>'}</tbody></table>
        <h3>Conclusion</h3><p>${e_(d.conclusion || '—')}</p>
        <div class="gx-pv-sig"><div>L’auditeur responsable<br><br><br>${e_(eq[0] ? eq[0].nom : '')}</div><div>Le responsable du système interne<br><br><br>${e_(S.cfg.rsi || '')}</div><div>Le président du conseil d’administration<br><br><br></div></div>
        <p class="gx-muted">Rapport établi par GEC-CI Pro le ${new Date().toLocaleDateString('fr-FR')} à partir du dossier d’audit et de sa piste d’audit (${(d.trace || []).length} action(s) enregistrée(s)).</p></div>`;
    }
    GX.audManques = manquesCloture; GX.audRapport = (id) => rapportAudit(audDe(id), dosDe(id));

    const enreg = async (fn, msgOk) => { try { const d = await fn(); if (msgOk) msg(msgOk); render(); return d; } catch (x) { msg('Enregistrement refusé : ' + x.message, true); } };
    ACT.gxAudPlanSave = () => enreg(() => { const d = dosDe(S.gxAud); const ph = {}; PHASES.forEach(([k]) => { const v = val('gx-au-ph-' + k); if (v) ph[k] = v; });
      const per = [...document.querySelectorAll('.gx-au-ch:checked')].map(x => x.value); if (!per.length) throw new Error('choisissez au moins un chapitre');
      return ecrireDos({ ...d, objectifs: val('gx-au-obj'), perimetre: per, equipe: [...document.querySelectorAll('.gx-au-eq:checked')].map(x => x.value), independance: chk('gx-au-indep'), phases: ph }, 'Plan enregistré (périmètre ' + per.join(', ') + ')'); }, 'Plan d’audit enregistré.');
    ACT.gxAudEchantillon = () => enreg(() => { const d = dosDe(S.gxAud); const r = calculerEchantillon(); return ecrireDos({ ...d, echantillon: r.liste, echantillonInfo: { taille: r.taille, total: r.total, hauts: r.hauts, moyens: r.moyens, le: todayISO } }, `Échantillon calculé : ${r.liste.length} exploitation(s) sur ${r.total}`); }, 'Échantillon calculé.');
    ACT.gxAudVisites = () => enreg(() => { const d = dosDe(S.gxAud); const E = (d.echantillon || []).map((x, i) => ({ ...x, visiteLe: val('gx-au-v' + i), resultat: val('gx-au-r' + i) })); return ecrireDos({ ...d, echantillon: E }, E.filter(x => x.visiteLe).length + ' visite(s) enregistrée(s)'); }, 'Visites enregistrées.');
    ACT.gxAudControleSave = () => enreg(() => {
      const d = dosDe(S.gxAud); const C = { ...(d.controle || {}) }; const K = (d.constats || []).slice(); let nv = 0;
      itemsPerimetre(d).forEach(i => { const k = i.num.replace(/\W/g, '_'); const el = document.getElementById('gx-au-c-' + k); if (!el) return; const st = el.value, note = val('gx-au-n-' + k);
        C[i.num] = { st, note, par: GX.email || '', le: todayISO };
        if (st === 'NC' && !K.some(x => x.exigence === i.num)) { K.push({ type: 'NC mineure', exigence: i.num, constat: note || (i.resume + ' : non respecté'), preuve: '' }); nv++; } });
      return ecrireDos({ ...d, controle: C, constats: K }, 'Liste de contrôle enregistrée' + (nv ? ', ' + nv + ' constat(s) créé(s)' : ''));
    }, 'Liste de contrôle enregistrée.');
    ACT.gxAudEntretien = () => enreg(() => { const d = dosDe(S.gxAud); const res = val('gx-au-e-res'); if (!res) throw new Error('écrivez le sujet et les éléments clés');
      const nb = Math.max(1, Math.min(6, +val('gx-au-e-nb') || 1)); const mode = val('gx-au-e-mode');
      if (mode === 'Individuel' && nb > 1) throw new Error('un entretien individuel concerne une seule personne');
      const tr = val('gx-au-trav');
      return ecrireDos({ ...d, travailleurs: tr === '' ? d.travailleurs : +tr, entretiens: [...(d.entretiens || []), { date: val('gx-au-e-date') || todayISO, categorie: val('gx-au-e-cat'), mode, nb, lieu: val('gx-au-e-lieu'), exigence: val('gx-au-e-exi'), resume: res, par: GX.email || '' }] }, 'Entretien ajouté (' + val('gx-au-e-cat') + ', ' + mode.toLowerCase() + ')'); }, 'Entretien ajouté.');
    ACT.gxAudConstat = () => enreg(() => { const d = dosDe(S.gxAud); const c = val('gx-au-k-cst'); if (!c) throw new Error('décrivez le constat');
      return ecrireDos({ ...d, constats: [...(d.constats || []), { type: val('gx-au-k-type'), exigence: val('gx-au-k-exi'), constat: c, preuve: val('gx-au-k-prv') }] }, 'Constat ajouté : ' + val('gx-au-k-type')); }, 'Constat ajouté.');
    ACT.gxAudCreerNC = (el) => enreg(async () => {
      const a = audDe(S.gxAud), d = dosDe(S.gxAud); const i = +el.dataset.i; const K = (d.constats || []).slice(); const k = { ...K[i] };
      const sel = document.getElementById('gx-au-k-t' + i); if (sel) k.type = sel.value; if (!/NC/.test(k.type)) { K[i] = k; return ecrireDos({ ...d, constats: K }, 'Constat reclassé : ' + k.type); }
      const g = k.type === 'NC majeure' ? 'Majeure' : 'Mineure'; const date = todayISO;
      const nc = { id: nextId(S.data.nc || [], `NC-${yearOf(date)}-`, 4), date, producteur: '', source: /blanc/i.test(a.type) ? 'Audit blanc' : 'Audit interne', audit: a.id, exigence: k.exigence ? 'RA ' + k.exigence : '', constat: k.constat, gravite: g, echeance: addDays(date, ncDelay(g)), action: '', responsable: 'Responsable du système', statut: 'Ouvert', inspecteur: (AUD().find(x => (d.equipe || []).includes(x.id)) || {}).nom || GX.email };
      await GX.ecrireDoc('nc', nc); k.nc = nc.id; K[i] = k;
      return ecrireDos({ ...d, constats: K }, `NC ${nc.id} créée (${g.toLowerCase()}) pour l’exigence ${k.exigence || '—'}`);
    }, 'Non-conformité créée.');
    ACT.gxAudPiece = async () => { const d = dosDe(S.gxAud); const sorte = (document.getElementById('gx-s-aud') || {}).value || 'autre'; const r = await ajouterPieces('audit_dossier', d, sorte); if (r) { try { await ecrireDos(r, 'Document ajouté : ' + (SORTES_AUD[sorte] || sorte)); } catch (x) { } render(); } };
    ACT.gxAudImprimer = (el) => { const w = window.open('', '_blank'); if (!w) return msg('Autorisez l’ouverture de fenêtres pour imprimer.', true); w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Rapport ${e_(el.dataset.id)}</title><style>body{font-family:Arial,sans-serif;color:#0A1628;margin:24px}.gx-t{width:100%;border-collapse:collapse;font-size:12px}.gx-t th,.gx-t td{border:1px solid #ccd3dc;padding:5px;text-align:left}.gx-pv-h{display:flex;justify-content:space-between;border-bottom:2px solid #D9B23A;padding-bottom:8px}.gx-pv h2{text-align:center}.gx-pv-sig{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:22px;text-align:center}.gx-muted{color:#5b6b7f;font-size:12px}</style></head><body>${GX.audRapport(el.dataset.id)}</body></html>`); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (x) { } }, 300); };
    ACT.gxAudCloturer = () => enreg(async () => {
      const a = audDe(S.gxAud), d = dosDe(S.gxAud); const conc = val('gx-au-conc'); const m = manquesCloture(a, d); if (m.length) throw new Error(m.join(' ; ')); if (!conc) throw new Error('écrivez la conclusion');
      const K = d.constats || []; const eq = AUD().filter(x => (d.equipe || []).includes(x.id));
      const o = await ecrireDos({ ...d, conclusion: conc, cloture: todayISO, cloturePar: GX.email || '' }, 'Audit clôturé');
      try { await put('audits', { ...a, auditeur: eq.map(x => x.nom).join(', ') || a.auditeur, perimetre: 'Chapitres ' + (d.perimetre || []).join(', '), nbNCmaj: K.filter(k => k.type === 'NC majeure').length, nbNCmin: K.filter(k => k.type === 'NC mineure').length, conclusion: conc }); } catch (x) { }
      if (GX.role !== 'admin') GX.notifier({ type: 'audit', titre: `${a.type} ${a.id} clôturé`, detail: `${K.filter(k => /NC/.test(k.type)).length} non-conformité(s), ${K.filter(k => !/NC/.test(k.type)).length} observation(s).`, page: 'audits', ref: a.id });
      return o;
    }, 'Audit clôturé.');

    // registre des auditeurs
    ACT.gxAuditeur = (el) => {
      const a = el && el.dataset && el.dataset.id ? AUD().find(x => x.id === el.dataset.id) : null; const x = a || {};
      S.editing = { gxAuditeur: a ? a.id : null };
      const dt = (idx, v) => `<input class="inp" type="date" id="${idx}" value="${e_(v || '')}">`;
      drawer(a ? 'Auditeur ' + a.nom : 'Nouvel auditeur', `<div class="form"><label class="wide">Nom et prénoms<input class="inp" id="gx-ad-nom" value="${e_(x.nom || '')}"></label>
        <label>Organisation${selH('gx-ad-org', ['', 'Interne (coopérative)', 'GEC-CI', 'Externe'], x.organisation || '')}</label><label>Qualification<input class="inp" id="gx-ad-qual" value="${e_(x.qualification || '')}" placeholder="ex. formation RA 2020, auditeur interne"></label>
        <label>Accord de confidentialité signé le${dt('gx-ad-conf', x.confidentialiteLe)}</label><label>Engagement d’impartialité signé le${dt('gx-ad-imp', x.impartialiteLe)}</label>
        <label>Déclaration de conflits d’intérêts le${dt('gx-ad-conf2', x.conflitsLe)}</label><label class="wide">Conflits déclarés (famille, village, commerce de cacao…)<input class="inp" id="gx-ad-liens" value="${e_(x.liens || '')}"></label></div>
        ${a ? `<div class="card"><h2>Documents signés</h2>${GX.listeHTML(a.pieces, SORTES_AUDITEUR)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-ad', SORTES_AUDITEUR)}<button class="btn small" data-act="gxAuditeurPiece" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button></div></div>` : '<p class="note">Les engagements signés se déposent après le premier enregistrement.</p>'}`, 'gxAuditeurSave');
    };
    ACT.gxAuditeurSave = async () => {
      const id0 = S.editing && S.editing.gxAuditeur; const a = id0 ? AUD().find(x => x.id === id0) : null; if (!val('gx-ad-nom')) return toast('Indiquez le nom de l’auditeur.', true);
      const o = { ...(a || {}), id: a ? a.id : nextId(AUD(), 'AUDR-', 3), nom: val('gx-ad-nom'), organisation: val('gx-ad-org'), qualification: val('gx-ad-qual'), confidentialiteLe: val('gx-ad-conf'), impartialiteLe: val('gx-ad-imp'), conflitsLe: val('gx-ad-conf2'), liens: val('gx-ad-liens'), maj: todayISO };
      try { await GX.ecrireDoc('auditeurs', o); msg('Auditeur ' + o.nom + ' enregistré.'); closeDrawer(); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); }
    };
    ACT.gxAuditeurPiece = async () => { const id0 = S.editing && S.editing.gxAuditeur; const a = AUD().find(x => x.id === id0); if (!a) return; const sorte = (document.getElementById('gx-s-ad') || {}).value || 'autre'; const r = await ajouterPieces('auditeurs', a, sorte); if (r) ACT.gxAuditeur({ dataset: { id: a.id } }); };
  }

  /* =================================================================
     Lot 9 · référentiel : lecture des 144 exigences v1.4, matrice
     A à E pilotée (responsable, échéance, plan, preuves), maîtrise
     du système documentaire (versions, approbation par
     l'administrateur, revue annuelle), concordance RA · SNT · RDUE
     membre par membre, et module des politiques du cacao en Côte
     d'Ivoire et des règles de certification (contenu du manuel GEC-CI
     et veille réglementaire validée par l'administrateur)
     ================================================================= */
  // plateforme Rainforest Alliance seulement : Fairtrade garde son propre référentiel (lot 10)
  if ('__GX_PF__' === 'ra' && PAGES.exigences && PAGES.documents && PAGES.concordance && document.getElementById('ra14')) {
    let ITEMS9 = []; try { ITEMS9 = JSON.parse(document.getElementById('ra14').textContent).items || []; } catch (x) { }
    const CH9 = { '1': 'Gestion', '2': 'Traçabilité', '3': 'Revenu et responsabilité partagée', '4': 'Agriculture', '5': 'Social', '6': 'Environnement', 'R': 'Règlement européen (RDUE)' };
    // navigation : référentiel complet et politiques du cacao en tête du groupe « Référentiel »
    const gRef = NAV.find(g => g[0] === 'Référentiel');
    if (gRef && !gRef[1].some(x => x[0] === 'referentiel')) gRef[1].unshift(['referentiel', 'Référentiel RA v1.4 (144 exigences)', 'book']);

    // ----- référentiel : lecture des exigences officielles -----
    PAGES.referentiel = () => {
      const f = S.filters; const ch = f.refCh || 'Tous', ty = f.refTy || 'Tous', q = GX.norm(f.ref || '');
      const L = ITEMS9.filter(i => (ch === 'Tous' || i.num[0] === ch) && (ty === 'Tous' || i.type === ty) && (!q || GX.norm(i.num + ' ' + i.resume + ' ' + i.txt).includes(q)));
      const types = [...new Set(ITEMS9.map(i => i.type))];
      return phead('Référentiel · Norme d’agriculture durable Rainforest Alliance 2020, version 1.4', 'Les 144 exigences, texte officiel', 'Texte de chaque exigence, preuves attendues, entretiens, pièges terrain et loi ivoirienne liée. Le dossier de preuve de chaque exigence s’ouvre d’un clic. Les numéros et libellés viennent de la liste de contrôle officielle reprise dans le manuel GEC-CI.', 'documents',
        `${chip(ITEMS9.length + ' exigences', 'info')}${types.map(t => chip(ITEMS9.filter(i => i.type === t).length + ' ' + t.toLowerCase(), '')).join('')}`) +
        `<div class="toolbar"><input class="inp" data-filter="ref" placeholder="Rechercher un mot ou un numéro" value="${e_(f.ref || '')}" style="min-width:220px"><div class="pill-sel">${['Tous', ...Object.keys(CH9)].map(k => `<button data-act="setf" data-f="refCh" data-v="${k}" aria-pressed="${ch === k}">${k === 'Tous' ? 'Tous' : k + '. ' + CH9[k]}</button>`).join('')}</div></div>
         <div class="toolbar"><div class="pill-sel">${['Tous', ...types].map(k => `<button data-act="setf" data-f="refTy" data-v="${e_(k)}" aria-pressed="${ty === k}">${e_(k)}</button>`).join('')}</div><span class="sp"></span><span class="note">${L.length} exigence(s)</span></div>` +
        tableHTML(['N°', 'Type', 'Exigence (résumé)', 'Risque d’audit', 'Responsable'], L.map(i => `<tr class="clk" tabindex="0" data-act="gxRefOuvrir" data-n="${e_(i.num)}"><td class="code"><b>${e_(i.num)}</b></td><td>${chip(e_(i.type), i.type === 'Exigences' ? 'info' : i.type === 'Alignées sur le RDUE' ? 'gold' : '')}</td><td>${e_(i.resume)}</td><td>${chip(e_(i.risque_audit || ''), i.risque_audit === 'Élevé' ? 'bad' : i.risque_audit === 'Moyen' ? 'warn' : 'ok')}</td><td>${e_(i.responsable || '')}</td></tr>`), { empty: 'Aucune exigence ne correspond.' });
    };
    ACT.gxRefOuvrir = (el) => {
      const i = ITEMS9.find(x => x.num === el.dataset.n); if (!i) return; const pv = (S.data.preuves || []).find(p => p.num === i.num);
      const li = (t, L) => (L || []).length ? `<h3 style="font-size:15px;margin:12px 0 4px">${t}</h3><ul class="read" style="margin:0;padding-left:20px">${L.map(x => `<li>${e_(x)}</li>`).join('')}</ul>` : '';
      drawer('Exigence ' + i.num, `<p>${chip(e_(i.type), 'info')} ${chip('Risque d’audit : ' + e_(i.risque_audit || ''), i.risque_audit === 'Élevé' ? 'bad' : 'warn')} ${pv ? chip('Dossier de preuve : ' + e_(pv.statut || ''), pv.statut === 'Validée GEC-CI' ? 'ok' : 'info') : chip('Dossier de preuve vide', 'warn')}</p>
        <div class="card read" style="white-space:pre-wrap">${e_(i.txt)}</div>
        ${li('Preuves documentaires attendues', i.preuves_doc)}${li('Preuves terrain', i.preuves_terrain)}${li('Entretiens', i.entretiens)}
        ${i.piege_terrain ? `<p><b>Piège terrain :</b> ${e_(i.piege_terrain)}</p>` : ''}${i.loi_ci ? `<p><b>Loi ivoirienne :</b> ${e_(i.loi_ci)}</p>` : ''}
        <p class="note">Registre ${e_(i.registre || '—')} · procédure ${e_(i.procedure || '—')} · responsable ${e_(i.responsable || '—')} · fréquence ${e_(i.frequence || '—')}</p>`, '', ACT.openPrv ? `<button class="btn primary" data-act="gxRefPreuve" data-n="${e_(i.num)}">Ouvrir le dossier de preuve</button>` : '');
    };
    ACT.gxRefPreuve = (el) => { const n = el.dataset.n; closeDrawer(); go('preuves'); setTimeout(() => ACT.openPrv({ dataset: { n } }), 30); };

    // ----- matrice des exigences A à E : pilotage par exigence -----
    const EX = () => by(S.data.exig || [], 'n');
    const SORTES_EX = { preuve: 'Preuve de conformité', plan: 'Plan d’action', autre: 'Autre document' };
    const PE0 = PAGES.exigences;
    PAGES.exigences = function () {
      let h = String(PE0.apply(this, arguments)); if (/Module réservé/.test(h)) return h; const E = EX();
      h = h.replace(/<tr><td class="num">([^<]+)<\/td>([\s\S]*?)<td><select class="inp ex-st" data-n="([^"]+)"[^>]*>[\s\S]*?<\/select><\/td><\/tr>/g, (m, n, mid, n2) => { const r = E[n2.replace(/&amp;/g, '&')] || {}; const st = r.statut || 'À évaluer'; const late = r.echeance && r.echeance < todayISO && st !== 'Conforme' && st !== 'Non applicable';
        return `<tr class="clk" tabindex="0" data-act="gxExOuvrir" data-n="${n2}"><td class="num">${n}</td>${mid}<td>${chip(e_(st), st === 'Conforme' ? 'ok' : st === 'Non conforme' ? 'bad' : st === 'En cours' ? 'info' : '')}${r.responsable ? `<div class="note">${e_(r.responsable)}</div>` : ''}${r.echeance ? `<div class="note">${late ? '<b style="color:var(--bad)">en retard</b> · ' : ''}avant le ${dfr(r.echeance)}</div>` : ''}${(r.pieces || []).length ? `<div class="note">${r.pieces.length} document(s)</div>` : ''}</td></tr>`; });
      const L = REF.exig.map(x => E[x.n] || {}); const retard = L.filter(r => r.echeance && r.echeance < todayISO && r.statut !== 'Conforme' && r.statut !== 'Non applicable').length; const sansResp = REF.exig.filter(x => (E[x.n] || {}).statut !== 'Conforme' && !(E[x.n] || {}).responsable).length;
      return h.replace('<div class="card"><h2>Catégories', `<div class="card"><h2>Pilotage <span class="sub">responsable, échéance, plan d’action et preuve par exigence</span></h2><p>${chip(retard + ' échéance(s) dépassée(s)', retard ? 'bad' : 'ok')} ${chip(sansResp + ' exigence(s) non conformes ou à évaluer sans responsable', sansResp ? 'warn' : 'ok')}</p><p class="note">Une exigence ne passe « Conforme » qu’avec une preuve écrite ou un document joint ; « Non conforme » demande un plan d’action et une échéance ; « Non applicable » demande une justification.</p></div><div class="card"><h2>Catégories`);
    };
    ACT.gxExOuvrir = (el) => {
      const n = el.dataset.n.replace(/&amp;/g, '&'); const x = REF.exig.find(e => e.n === n); if (!x) return; const r = EX()[n] || {}; S.editing = { gxEx: n };
      drawer('Exigence ' + n + ' · catégorie ' + x.cat, `<p><b>${e_(x.exig)}</b></p><p class="note">Source : ${e_(plain(x.source || ''))} · preuve attendue : ${e_(x.preuve || '')} · outil : ${e_(x.outil || '')}</p>
        <div class="form"><label>Statut${selH('gx-ex-st', ['À évaluer', 'Conforme', 'En cours', 'Non conforme', 'Non applicable'], r.statut || 'À évaluer')}</label><label>Responsable<input class="inp" id="gx-ex-resp" value="${e_(r.responsable || '')}"></label>
        <label>Échéance<input class="inp" type="date" id="gx-ex-ech" value="${e_(r.echeance || '')}"></label><span></span>
        <label class="wide">Preuve de conformité ou justification<textarea class="inp" id="gx-ex-prv" rows="2">${e_(r.preuve || '')}</textarea></label>
        <label class="wide">Plan d’action<textarea class="inp" id="gx-ex-plan" rows="2">${e_(r.plan || '')}</textarea></label></div>
        ${GX.listeHTML(r.pieces, SORTES_EX)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-ex', SORTES_EX)}<button class="btn small" data-act="gxExPiece" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button></div>`, 'gxExSave');
    };
    const lireEx = (n) => ({ ...(EX()[n] || {}), id: 'EX-' + n, n, statut: val('gx-ex-st'), responsable: val('gx-ex-resp'), echeance: val('gx-ex-ech'), preuve: val('gx-ex-prv'), plan: val('gx-ex-plan'), date: todayISO });
    ACT.gxExSave = async () => {
      const n = S.editing && S.editing.gxEx; if (!n) return; const o = lireEx(n);
      if (o.statut === 'Conforme' && !o.preuve && !(o.pieces || []).length) return toast('« Conforme » demande une preuve écrite ou un document joint.', true);
      if (o.statut === 'Non conforme' && (!o.plan || !o.echeance)) return toast('« Non conforme » demande un plan d’action et une échéance.', true);
      if (o.statut === 'Non applicable' && !o.preuve) return toast('« Non applicable » demande une justification.', true);
      if (await put('exig', o)) { toast('Exigence ' + n + ' : ' + o.statut + '.'); closeDrawer(); }
    };
    ACT.gxExPiece = async () => { const n = S.editing && S.editing.gxEx; if (!n) return; const sorte = (document.getElementById('gx-s-ex') || {}).value || 'autre'; const r = await ajouterPieces('exig', lireEx(n), sorte); if (r) ACT.gxExOuvrir({ dataset: { n } }); };

    // ----- concordance : contrôle membre par membre (RA, SNT, RDUE) -----
    function concordance() {
      const pa = S.data.parcelles || [], ach = S.data.achats || [];
      return (S.data.producteurs || []).filter(p => !p.statut || /actif/i.test(p.statut)).map(p => {
        const ps = pa.filter(x => x.producteur === p.id && x.statut !== 'Exclue'); const a = ach.filter(x => x.producteur === p.id);
        const k = { carte: carteOk(p), adhesion: adhesionOk(p), parcelle: ps.length > 0, gps: ps.length > 0 && ps.every(x => x.lat && x.lon), polygone: ps.every(x => !(+x.surface >= 4) || x.polygone), risque: ps.every(x => !(x.risque === 'Élevé' || x.risque === 'À vérifier' || x.zoneProtegee)), achatsCarte: a.every(x => x.carte) };
        k.ra = k.adhesion && k.parcelle && k.gps; k.snt = k.carte && k.achatsCarte; k.rdue = k.gps && k.polygone && k.risque;
        return { p, k, manques: [!k.carte ? 'carte SNT active' : '', !k.adhesion ? 'adhésion, consentement ou engagement' : '', !k.parcelle ? 'aucune parcelle' : '', k.parcelle && !k.gps ? 'point GPS' : '', !k.polygone ? 'polygone (4 ha et plus)' : '', !k.risque ? 'risque de déforestation non levé' : '', !k.achatsCarte ? 'achat sans carte' : ''].filter(Boolean) };
      });
    }
    GX.concordance = concordance;
    const PCo0 = PAGES.concordance;
    PAGES.concordance = function () {
      const h = String(PCo0.apply(this, arguments)); if (/Module réservé/.test(h)) return h;
      const C = concordance(); const n = C.length; const c = (f) => C.filter(f).length;
      const pctC = (x) => n ? Math.round(100 * x / n) + ' %' : '—';
      const gaps = C.filter(x => x.manques.length).slice(0, 200);
      const bloc = `<div class="card"><h2>Contrôle de concordance membre par membre <span class="sub">${n} membre(s) actif(s)</span></h2>
        <div class="statrow">${[['Rainforest Alliance', c(x => x.k.ra), 'adhésion signée, parcelle et point GPS'], ['SNT (Conseil du Café-Cacao)', c(x => x.k.snt), 'carte active et achats faits avec la carte'], ['Règlement européen (RDUE)', c(x => x.k.rdue), 'GPS, polygone à partir de 4 ha, risque levé'], ['Prêts pour les trois', c(x => x.k.ra && x.k.snt && x.k.rdue), 'une base, trois preuves']].map(([t, v, s]) => `<div class="card"><div class="kpi ${v === n && n ? 'ok' : v ? 'warn' : 'bad'}"><span class="lab">${t}</span><span class="val">${v}<small> / ${n} · ${pctC(v)}</small></span><span class="hint">${s}</span></div></div>`).join('')}</div>
        ${gaps.length ? `<h3 style="font-size:15px">Membres à compléter (${C.filter(x => x.manques.length).length})</h3><div class="gx-scroll"><table class="gx-t"><thead><tr><th>Membre</th><th>Village</th><th>RA</th><th>SNT</th><th>RDUE</th><th>À compléter</th></tr></thead><tbody>${gaps.map(x => `<tr><td class="code">${e_(x.p.id)}</td><td>${e_(x.p.village || '')}</td><td>${x.k.ra ? '✓' : '✗'}</td><td>${x.k.snt ? '✓' : '✗'}</td><td>${x.k.rdue ? '✓' : '✗'}</td><td>${e_(x.manques.join(', '))}</td></tr>`).join('')}</tbody></table></div>` : (n ? `<p>${chip('Tous les membres actifs sont prêts pour les trois systèmes', 'ok')}</p>` : '')}
        <p class="note">Le certificat Rainforest Alliance ne vaut pas conformité au règlement européen : il aide l’opérateur, il ne remplace pas sa diligence raisonnée (manuel 1.7).</p></div>`;
      const i0 = h.indexOf('<div class="card"><h2>Ce que la plateforme produit');
      return i0 > 0 ? h.slice(0, i0) + bloc + h.slice(i0) : h + bloc;
    };

  }

  /* =================================================================
     Lots 9 et 10 · maîtrise du système documentaire (Rainforest Alliance,
     RSPO, Hévéa) : version déposée, soumission, approbation par
     l'administrateur seulement (contrôlée par la base), revue annuelle
     ================================================================= */
  if ((PF === 'ra' || PF === 'ft' || F === 'palm') && PAGES.documents && typeof REF !== 'undefined' && Array.isArray(REF.docs) && REF.docs.length) {
    // ----- système documentaire : versions, approbation par l'administrateur, revue annuelle -----
    const DS = () => by(S.data.docs || [], 'code');
    const approuve = (r) => !!(r && r.approbation && r.approbation.version === (r.version || 'V1-0'));
    const statutDoc = (r) => { if (!r) return 'À rédiger'; if (approuve(r)) return r.statut === 'Appliqué' ? 'Appliqué' : 'Approuvé'; if (['Approuvé', 'Appliqué'].includes(r.statut) && !r.approbation) return r.statut + ' (sans approbation enregistrée)'; return r.statut || 'À rédiger'; };
    const SORTES_DOC = { document: 'Document (version en vigueur)', signature: 'Page d’approbation signée', diffusion: 'Liste de diffusion signée', autre: 'Autre document' };
    const PD0 = PAGES.documents;
    PAGES.documents = function () {
      let h = String(PD0.apply(this, arguments)); if (/Module réservé/.test(h)) return h; const D = DS();
      h = h.replace(/<td><select class="inp d-st" data-code="([^"]+)"[^>]*>[\s\S]*?<\/select><\/td>/g, (m, code) => { const r = D[code.replace(/&amp;/g, '&')]; const st = statutDoc(r); const revue = r && r.revue && r.revue < todayISO;
        return `<td>${chip(e_(st), /^Appro|^Appliqu/.test(st) && !/sans/.test(st) ? 'ok' : st === 'Soumis pour approbation' ? 'warn' : /sans/.test(st) ? 'warn' : '')}${revue ? `<div class="note" style="color:var(--bad)">revue dépassée (${dfr(r.revue)})</div>` : ''}${r && (r.pieces || []).length ? `<div class="note">${r.pieces.length} fichier(s)</div>` : ''}</td>`; });
      h = h.replace(/<tr><td class="code">([^<]+)<\/td>/g, (m, code) => `<tr class="clk" tabindex="0" data-act="gxDocOuvrir" data-code="${code}"><td class="code">${code}</td>`);
      return h;
    };
    ACT.gxDocOuvrir = (el) => {
      const code = el.dataset.code.replace(/&amp;/g, '&'); const x = REF.docs.find(d => d.code === code); if (!x) return; const r = DS()[code] || {}; S.editing = { gxDoc: code };
      const peut = canWrite() && S.mode === 'db'; const dt = (id, v) => `<input class="inp" type="date" id="${id}" value="${e_(v || '')}">`;
      drawer(code + ' · ' + (x.titre || x.doc || ''), `<p>${chip(e_(statutDoc(r)), approuve(r) ? 'ok' : 'warn')} ${approuve(r) ? `<span class="note">approuvé par ${e_(r.approbation.par)} le ${dfr(String(r.approbation.le).slice(0, 10))} (version ${e_(r.approbation.version)})</span>` : ''}</p>
        <div class="form"><label>Version<input class="inp" id="gx-doc-v" value="${e_(r.version || 'V1-0')}"></label><label>Rédigé par<input class="inp" id="gx-doc-red" value="${e_(r.redacteur || '')}"></label>
        <label>Vérifié par<input class="inp" id="gx-doc-ver" value="${e_(r.verificateur || '')}"></label><label>Prochaine revue le${dt('gx-doc-revue', r.revue)}</label>
        <label class="wide">Diffusion (qui le reçoit, où il est affiché)<input class="inp" id="gx-doc-dif" value="${e_(r.diffusion || '')}"></label><label>Conservation<input class="inp" id="gx-doc-cons" value="${e_(r.conservation || '5 ans au moins')}"></label></div>
        <div class="card"><h2>Fichiers</h2>${GX.listeHTML(r.pieces, SORTES_DOC)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-doc', SORTES_DOC)}<button class="btn small" data-act="gxDocPiece" ${peut ? '' : 'disabled'}>Ajouter un fichier</button></div></div>
        ${(r.historique || []).length ? `<div class="card"><h2>Historique des versions</h2><table class="gx-t"><tbody>${r.historique.slice().reverse().map(v => `<tr><td>${e_(v.version)}</td><td>${e_(v.evenement)}</td><td>${e_(v.par)}</td><td>${dfr(String(v.le).slice(0, 10))}</td></tr>`).join('')}</tbody></table></div>` : ''}`,
        'gxDocSave', `${GX.role === 'admin' ? `<button class="btn" data-act="gxDocApprouver" ${peut && (r.pieces || []).some(p => p.sorte === 'document') && !approuve(r) ? '' : 'disabled'}>Approuver cette version</button>` : `<button class="btn" data-act="gxDocSoumettre" ${peut && (r.pieces || []).some(p => p.sorte === 'document') && !approuve(r) && r.statut !== 'Soumis pour approbation' ? '' : 'disabled'}>Soumettre pour approbation</button>`}<button class="btn" data-act="gxDocAppliquer" ${peut && approuve(r) && r.statut !== 'Appliqué' ? '' : 'disabled'}>Marquer « appliqué »</button>`);
    };
    const lireDoc = (code) => { const r = DS()[code] || {}; const version = val('gx-doc-v') || 'V1-0'; const o = { ...r, id: safeId(code), code, version, redacteur: val('gx-doc-red'), verificateur: val('gx-doc-ver'), revue: val('gx-doc-revue'), diffusion: val('gx-doc-dif'), conservation: val('gx-doc-cons'), date: todayISO };
      if (version !== (r.version || 'V1-0')) { o.statut = 'En rédaction'; o.historique = [...(r.historique || []), { version, evenement: 'Nouvelle version', par: GX.email || '', le: new Date().toISOString() }]; }
      else if (!o.statut || o.statut === 'À rédiger') o.statut = 'En rédaction';
      return o; };
    const ecrireDocMaj = async (o, texte) => { try { await GX.ecrireDoc('docs', o); msg(texte); return true; } catch (x) { msg('Enregistrement refusé : ' + x.message, true); return false; } };
    ACT.gxDocSave = async () => { const code = S.editing && S.editing.gxDoc; if (!code) return; if (await ecrireDocMaj(lireDoc(code), 'Document ' + code + ' enregistré.')) closeDrawer(); };
    ACT.gxDocPiece = async () => { const code = S.editing && S.editing.gxDoc; if (!code) return; const sorte = (document.getElementById('gx-s-doc') || {}).value || 'autre'; const base = lireDoc(code);
      const r = await ajouterPieces('docs', base, sorte); if (r) { if (sorte === 'document') await ecrireDocMaj({ ...r, historique: [...(r.historique || []), { version: r.version, evenement: 'Fichier déposé', par: GX.email || '', le: new Date().toISOString() }] }, 'Version ' + r.version + ' déposée.'); ACT.gxDocOuvrir({ dataset: { code } }); } };
    ACT.gxDocSoumettre = async () => { const code = S.editing && S.editing.gxDoc; const o = { ...lireDoc(code), statut: 'Soumis pour approbation' }; o.historique = [...(o.historique || []), { version: o.version, evenement: 'Soumis pour approbation', par: GX.email || '', le: new Date().toISOString() }];
      if (await ecrireDocMaj(o, 'Document soumis à l’administrateur.')) { GX.notifier({ type: 'document', titre: `Document ${code} à approuver`, detail: `Version ${o.version}.`, page: 'documents', ref: code }); ACT.gxDocOuvrir({ dataset: { code } }); } };
    ACT.gxDocApprouver = async () => { if (GX.role !== 'admin') return msg('Seul l’administrateur approuve un document.', true); const code = S.editing && S.editing.gxDoc; const o = lireDoc(code);
      o.statut = 'Approuvé'; o.approbation = { par: GX.email || '', le: new Date().toISOString(), version: o.version }; if (!o.revue) o.revue = addDays(todayISO, 365);
      o.historique = [...(o.historique || []), { version: o.version, evenement: 'Approuvé', par: GX.email || '', le: new Date().toISOString() }];
      if (await ecrireDocMaj(o, 'Document ' + code + ' approuvé.')) ACT.gxDocOuvrir({ dataset: { code } }); };
    ACT.gxDocAppliquer = async () => { const code = S.editing && S.editing.gxDoc; const o = { ...lireDoc(code), statut: 'Appliqué' }; o.historique = [...(o.historique || []), { version: o.version, evenement: 'Appliqué sur le terrain', par: GX.email || '', le: new Date().toISOString() }];
      if (await ecrireDocMaj(o, 'Document ' + code + ' marqué « appliqué ».')) ACT.gxDocOuvrir({ dataset: { code } }); };
    GX.ouvrirRef.documents = (code) => ACT.gxDocOuvrir({ dataset: { code } });

  }

  /* =================================================================
     Lots 9 et 10c · politiques du cacao en Côte d'Ivoire et règles de
     certification (Rainforest Alliance et Fairtrade cacao) : contenu du
     manuel GEC-CI et veille réglementaire vérifiée par l'administrateur
     ================================================================= */
  if ((PF === 'ra' || PF === 'ft') && typeof MD !== 'undefined' && MD.main && typeof section === 'function' && typeof renderMd === 'function') {
    if (typeof COLS !== 'undefined' && !COLS.includes('politiques')) { COLS.push('politiques'); if (!S.data.politiques) S.data.politiques = []; }
    const gRefP = NAV.find(g => g[0] === 'Référentiel');
    if (gRefP && !gRefP[1].some(x => x[0] === 'politiques')) { const k = gRefP[1].findIndex(x => x[0] === 'referentiel'); gRefP[1].splice(k + 1, 0, ['politiques', 'Politiques cacao Côte d’Ivoire', 'flag']); }
    // ----- politiques du cacao en Côte d'Ivoire et règles de certification -----
    const SECTIONS_POL0 = [['1.6 Contexte', 'Campagne 2026-2027, prix, calendrier, carte du producteur et SNT, ARS 1000, aires protégées'], ['1.7 Règlement européen', 'Règlement européen sur la déforestation (RDUE)'], ['1.2 Calendrier', 'Calendrier de transition Rainforest Alliance'], ['1.1 Les documents', 'Documents Rainforest Alliance qui font foi'], ['1.5 La prime', 'Prime cacao Rainforest Alliance']];
    const SECTIONS_POL = PF === 'ft' ? SECTIONS_POL0.slice(0, 2) : SECTIONS_POL0;
    const POL = () => (S.data.politiques || []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    PAGES.politiques = () => {
      const tab = S.gxPolTab || 'manuel';
      const md = (title) => { try { const t = section(MD.main, title); return t ? renderMd(t).html : ''; } catch (x) { return ''; } };
      const legal = REF.legal && REF.legal.rows ? refTable(REF.legal) : '';
      const corpsManuel = SECTIONS_POL.map(([t, l]) => { const h = md(t); return h ? `<div class="card"><h2>${e_(l)} <span class="sub">manuel GEC-CI, ${e_(t.split(' ')[0])}</span></h2><div class="read" style="max-height:460px;overflow:auto">${h}</div></div>` : ''; }).join('') + (legal ? `<div class="card"><h2>Cadre légal ivoirien du travail des enfants <span class="sub">manuel GEC-CI, 4.5</span></h2>${legal}</div>` : '');
      const L = POL();
      const corpsVeille = `<div class="toolbar"><span class="sp"></span><button class="btn primary" data-act="gxPol" ${canWrite() ? '' : 'disabled'}>+ Texte ou décision</button></div>` + (L.length ? `<table class="gx-t"><thead><tr><th>Date</th><th>Texte ou décision</th><th>Organisme</th><th>Effet pour la coopérative</th><th>État</th></tr></thead><tbody>${L.map(p => `<tr class="clk" tabindex="0" data-act="gxPol" data-id="${e_(p.id)}"><td>${p.date ? dfr(p.date) : '—'}</td><td><b>${e_(p.titre)}</b>${p.reference ? `<div class="note">${e_(p.reference)}</div>` : ''}</td><td>${e_(p.organisme || '')}</td><td>${e_(p.effet || '')}</td><td>${p.validation ? chip('Vérifié · ' + e_(p.validation.par), 'ok') : chip('À CONFIRMER', 'bad')}</td></tr>`).join('')}</tbody></table>` : '<p class="note">Aucun texte enregistré. Ajoutez chaque nouvelle décision (prix, calendrier, arrêté, règle Rainforest Alliance) avec le texte officiel joint : l’administrateur la marque « Vérifié » après lecture.</p>');
      return phead('Référentiel · politiques publiques et règles de certification', 'Politiques du cacao en Côte d’Ivoire et règles de certification', 'Ce que la coopérative doit appliquer en plus de la norme : décisions du Conseil du Café-Cacao, carte du producteur et SNT, ARS 1000, règlement européen, cadre légal ivoirien. Le contenu vient du manuel GEC-CI et de ses sources. Tout nouveau texte reste « À CONFIRMER » tant que l’administrateur ne l’a pas vérifié sur le texte officiel joint.', 'concordance',
        `${chip(L.filter(p => p.validation).length + ' texte(s) vérifié(s)', 'ok')}${chip(L.filter(p => !p.validation).length + ' à confirmer', L.some(p => !p.validation) ? 'bad' : '')}`) +
        `<div class="gx-tabs"><button type="button" data-act="gxPolTab" data-t="manuel" class="${tab === 'manuel' ? 'on' : ''}">Ce que dit le manuel</button><button type="button" data-act="gxPolTab" data-t="veille" class="${tab === 'veille' ? 'on' : ''}">Veille réglementaire</button><button type="button" data-act="gxPolTab" data-t="confirmer" class="${tab === 'confirmer' ? 'on' : ''}">Points à confirmer</button></div>` +
        (tab === 'manuel' ? corpsManuel : tab === 'veille' ? `<div class="card">${corpsVeille}</div>` : `<div class="card"><p class="note">Registre complet des points à confirmer du manuel (4.27).</p><button class="btn" data-go="confirmer">Ouvrir les points à confirmer</button></div>`);
    };
    ACT.gxPolTab = (el) => { S.gxPolTab = el.dataset.t; render(); };
    const SORTES_POL = { officiel: 'Texte officiel', communique: 'Communiqué', autre: 'Autre document' };
    ACT.gxPol = (el) => {
      const p = el && el.dataset && el.dataset.id ? (S.data.politiques || []).find(x => x.id === el.dataset.id) : null; const x = p || {}; S.editing = { gxPol: p ? p.id : null };
      drawer(p ? p.titre : 'Nouveau texte ou décision', `<div class="form"><label class="wide">Titre<input class="inp" id="gx-pol-t" value="${e_(x.titre || '')}"></label>
        <label>Date du texte<input class="inp" type="date" id="gx-pol-d" value="${e_(x.date || '')}"></label><label>Organisme${selH('gx-pol-o', ['', 'Conseil du Café-Cacao', 'Gouvernement de Côte d’Ivoire', 'Rainforest Alliance', 'Union européenne', 'Organisme certificateur', 'Autre'], x.organisme || '')}</label>
        <label class="wide">Référence (numéro, arrêté, lien vers la source)<input class="inp" id="gx-pol-r" value="${e_(x.reference || '')}"></label>
        <label class="wide">Effet pour la coopérative<textarea class="inp" id="gx-pol-e" rows="2">${e_(x.effet || '')}</textarea></label></div>
        ${p ? `<div class="card"><h2>Texte officiel</h2>${GX.listeHTML(p.pieces, SORTES_POL)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-pol', SORTES_POL)}<button class="btn small" data-act="gxPolPiece" ${canWrite() && S.mode === 'db' ? '' : 'disabled'}>Ajouter un fichier</button></div></div>
        <p>${p.validation ? chip('Vérifié par ' + e_(p.validation.par) + ' le ' + dfr(String(p.validation.le).slice(0, 10)), 'ok') : chip('À CONFIRMER AUPRÈS DE L’ORGANISME COMPÉTENT AVANT MISE EN ŒUVRE OU AUDIT', 'bad')}</p>` : ''}`,
        'gxPolSave', p && GX.role === 'admin' && !p.validation ? `<button class="btn" data-act="gxPolValider" ${(p.pieces || []).some(q => q.sorte === 'officiel') ? '' : 'disabled'}>Marquer « Vérifié »</button>` : '');
    };
    const lirePol = () => { const id0 = S.editing && S.editing.gxPol; const p = id0 ? (S.data.politiques || []).find(x => x.id === id0) : null; return { ...(p || {}), id: p ? p.id : nextId(S.data.politiques || [], 'POL-', 4), titre: val('gx-pol-t'), date: val('gx-pol-d'), organisme: val('gx-pol-o'), reference: val('gx-pol-r'), effet: val('gx-pol-e'), maj: todayISO }; };
    ACT.gxPolSave = async () => { const o = lirePol(); if (!o.titre) return toast('Indiquez le titre du texte.', true); try { await GX.ecrireDoc('politiques', o); msg('Texte enregistré : il reste « À CONFIRMER » jusqu’à sa vérification.'); closeDrawer(); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); } };
    ACT.gxPolPiece = async () => { const o = lirePol(); const sorte = (document.getElementById('gx-s-pol') || {}).value || 'autre'; const r = await ajouterPieces('politiques', o, sorte); if (r) ACT.gxPol({ dataset: { id: r.id } }); };
    ACT.gxPolValider = async () => { if (GX.role !== 'admin') return msg('Seul l’administrateur vérifie un texte.', true); const o = lirePol(); o.validation = { par: GX.email || '', le: new Date().toISOString() }; try { await GX.ecrireDoc('politiques', o); msg('Texte marqué « Vérifié ».'); ACT.gxPol({ dataset: { id: o.id } }); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); } };
  }

  /* =================================================================
     Lot 10c · Fairtrade cacao : preuves documentaires des 279 critères
     FLOCERT déposées en fichiers, contrôles automatiques, soumission,
     « Validée GEC-CI » réservée à l'administrateur (contrôlée par la base)
     ================================================================= */
  if (PF === 'ft' && typeof FTP !== 'undefined' && FTP.items && FTP.items.length && PAGES.ftpreuves && ACT.openFt && ACT.saveFt) {
    const FAITF = ['Preuve disponible', 'Validée GEC-CI', 'Non applicable'];
    const idF = (cc) => safeId('FT-' + cc);
    const recF = (cc) => (S.data.ft_preuves || []).find(x => x.cc === cc) || null;
    const itF = (cc) => FTP.items.find(i => i.cc === cc);
    const chap = (cc) => (typeof chOf === 'function' ? chOf(cc) : cc[0]);
    const precF = (it) => { const L = FTP.items.filter(i => chap(i.cc) === chap(it.cc)); const k = L.findIndex(i => i.cc === it.cc); for (let j = k - 1; j >= 0; j--) { const r = recF(L[j].cc); if (!r || !FAITF.includes(r.statut)) return L[j]; } return null; };
    const suivF = (it) => { const k = FTP.items.findIndex(i => i.cc === it.cc); return FTP.items.slice(k + 1).find(i => { const r = recF(i.cc); return !r || !FAITF.includes(r.statut); }) || null; };
    const FORMATS = /\.(pdf|jpe?g|png|webp|heic|heif|docx?|xlsx?|csv)$/i;
    function verifF(it, r, d) {
      const err = [], alerte = []; const pieces = r.pieces || []; const cv = r.couverture || {}; const coches = Object.keys(cv).filter(k => cv[k]).map(Number);
      if (!pieces.length) err.push('Aucun document déposé : la preuve physique est obligatoire.');
      if (!coches.length) err.push('Cochez au moins une preuve attendue que vos documents couvrent.');
      coches.forEach(i => { if (i >= 0 && !pieces.some(p => p.attendu === i)) err.push(`Preuve cochée sans document : « ${(it.preuves_doc || [])[i] || 'preuve ' + (i + 1)} ».`); });
      (it.preuves_doc || []).forEach((t, i) => { if (!cv[i]) alerte.push(`Preuve attendue non fournie : « ${t} ».`); });
      pieces.forEach(p => { if (!FORMATS.test(p.nom || '')) err.push(`Format non reconnu : « ${p.nom} ».`); if (!(p.taille > 0)) err.push(`Fichier vide : « ${p.nom} ».`); });
      const autres = new Map(); (S.data.ft_preuves || []).filter(x => x.cc !== it.cc).forEach(x => (x.pieces || []).forEach(p => autres.set(p.nom + '|' + p.taille, x.cc)));
      pieces.forEach(p => { const n = autres.get(p.nom + '|' + p.taille); if (n) alerte.push(`« ${p.nom} » est aussi déposé pour le critère ${n} : vérifiez qu’il prouve bien les deux.`); });
      d = d || r.date;
      if (!d) err.push('Indiquez la date de la preuve.'); else if (d > todayISO) err.push('La date de la preuve est dans le futur.'); else if (d < addDays(todayISO, -3 * 365)) alerte.push('Preuve datée de plus de 3 ans : vérifiez qu’elle est toujours valable.');
      return { ok: !err.length, err, alerte };
    }
    GX.verifierPreuveFt = verifF;
    function blocF(it, r) {
      r = r || {}; const cv = r.couverture || {}; const v = verifF(it, r); const adm = GX.role === 'admin'; const prev = precF(it);
      const peut = canWrite() && S.mode === 'db' && r.statut !== 'Validée GEC-CI';
      const ligne = (t, i) => { const ps = (r.pieces || []).filter(p => p.attendu === i);
        return `<div class="gx-file" style="display:block"><label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" class="gx-cvf" data-i="${i}" ${cv[i] ? 'checked' : ''} ${peut ? '' : 'disabled'}><span><b>${e_(t)}</b></span></label>${GX.listeHTML(ps)}<div style="margin-top:4px"><button class="btn small" data-act="gxFtPiece" data-i="${i}" ${peut ? '' : 'disabled'}>Ajouter un fichier</button></div></div>`; };
      return `<div class="card" id="gx-ftp" style="margin-top:12px;border-left:4px solid #C9A227"><h2 style="font-size:16px">Preuves documentaires déposées <span class="sub">obligatoires</span></h2>
        <p class="note">Cochez chaque preuve attendue que vous fournissez et déposez le document scanné ou photographié. La plateforme contrôle la présence, le format, la date et les doublons ; seul l’administrateur confirme « Validée GEC-CI ».</p>
        ${r.validation && r.validation.mot === 'Conforme' ? `<div class="card" style="background:#dcefe4;margin:6px 0"><b>Validée GEC-CI</b> · confirmé par ${e_(r.validation.par || '')} le ${new Date(r.validation.le).toLocaleString('fr-FR')}</div>` : ''}
        ${r.validation && r.validation.mot === 'Non conforme' ? `<div class="card" style="background:#fde2e1;margin:6px 0"><b>Non conforme</b> · ${e_(r.validation.motif || '')} · ${e_(r.validation.par || '')} le ${new Date(r.validation.le).toLocaleString('fr-FR')}</div>` : ''}
        <div class="gx-files">${(it.preuves_doc || []).map(ligne).join('')}${ligne('Autre document utile', -1)}</div>
        <div class="card" style="margin-top:10px;background:var(--surface2)"><b>Contrôle automatique</b> ${v.ok ? chip('Prêt à soumettre', 'ok') : chip(v.err.length + ' point(s) bloquant(s)', 'bad')}
          ${v.err.length ? `<ul class="note" style="color:var(--bad)">${v.err.map(x => `<li>${e_(x)}</li>`).join('')}</ul>` : ''}${v.alerte.length ? `<ul class="note">${v.alerte.map(x => `<li>${e_(x)}</li>`).join('')}</ul>` : ''}
          ${prev && !adm ? `<p class="note" style="color:var(--bad)">Terminez d’abord le critère ${e_(prev.cc)} de ce chapitre : les critères se soumettent dans l’ordre.</p>` : ''}</div>
        <div class="toolbar" style="margin-top:10px"><button class="btn primary" data-act="gxFtSoumettre" ${peut && (adm || !prev) ? '' : 'disabled'}>Soumettre pour vérification</button>
          ${adm ? `<button class="btn" data-act="gxFtConforme" style="background:#145c36;color:#fff" ${S.mode === 'db' && v.ok ? '' : 'disabled'}>Confirmer : Validée GEC-CI</button><button class="btn" data-act="gxFtNonConforme" ${S.mode === 'db' ? '' : 'disabled'}>Déclarer non conforme</button>` : ''}
          <span class="sp"></span>${suivF(it) ? `<button class="btn" data-act="gxFtSuivant">Critère suivant : ${e_(suivF(it).cc)} →</button>` : ''}</div></div>`;
    }
    const OF0 = ACT.openFt;
    function ouvrirF(cc) {
      const it = itF(cc); if (!it) return; OF0({ dataset: { cc } }); const r = recF(cc) || {};
      if (S.drawer) { let d = S.drawer.replace('</div><footer>', blocF(it, r) + '</div><footer>'); if (GX.role !== 'admin') d = d.replace(/<option\s*(selected)?\s*>Validée GEC-CI<\/option>/g, ''); S.drawer = d; render(); }
    }
    GX.ouvrirRef.ftpreuves = ouvrirF;
    ACT.openFt = function (el) { ouvrirF(el.dataset.cc); };
    const curF = () => S.editing && S.editing.cc ? { it: itF(S.editing.cc), r: recF(S.editing.cc) || { id: idF(S.editing.cc), cc: S.editing.cc } } : null;
    const lireF = (r) => ({ ...r, refs: val('ft-r'), date: val('ft-d') || r.date || '', par: val('ft-p'), note: val('ft-c'), justif: val('ft-j') });
    async function ecrireF(o, texte) { try { await GX.ecrireDoc('ft_preuves', { ...o, maj: todayISO }); if (texte) msg(texte); return true; } catch (x) { msg('Enregistrement refusé : ' + x.message, true); return false; } }
    const refsF = (r) => r.refs || (r.pieces || []).map(p => p.nom).join(', ');
    document.addEventListener('change', (ev) => { const el = ev.target; if (!el.classList || !el.classList.contains('gx-cvf')) return; const c = curF(); if (!c) return;
      const cv = { ...(c.r.couverture || {}) }; cv[el.dataset.i] = el.checked; ecrireF({ ...lireF(c.r), id: idF(c.it.cc), cc: c.it.cc, couverture: cv, statut: c.r.statut || 'En cours' }).then(() => ouvrirF(c.it.cc)); });
    ACT.gxFtPiece = async (el) => {
      const c = curF(); if (!c) return; const i = +el.dataset.i;
      const fs = await GX.choisir('.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx', true); if (!fs.length) return;
      const pieces = (c.r.pieces || []).slice(); let n = 0;
      for (const f of fs) { try { const m = await GX.envoyer('ft_preuves', idF(c.it.cc), f); pieces.push({ ...m, attendu: i }); n++; } catch (x) { msg(x.message || String(x), true); } }
      if (!n) return; const cv = { ...(c.r.couverture || {}) }; if (i >= 0) cv[i] = true;
      const o = { ...lireF(c.r), id: idF(c.it.cc), cc: c.it.cc, pieces, couverture: cv, statut: ['À préparer', '', undefined].includes(c.r.statut) ? 'En cours' : c.r.statut };
      if (await ecrireF(o, n + ' document(s) déposé(s).')) ouvrirF(c.it.cc);
    };
    ACT.gxFtSoumettre = async () => {
      const c = curF(); if (!c) return;
      if (GX.role !== 'admin') { const p = precF(c.it); if (p) return msg(`Terminez d’abord le critère ${p.cc} de ce chapitre.`, true); }
      const o = { ...lireF(c.r), id: idF(c.it.cc), cc: c.it.cc }; const v = verifF(c.it, o, o.date); if (!v.ok) { msg('Soumission refusée : ' + v.err[0], true); return ouvrirF(c.it.cc); }
      o.refs = refsF(o); o.statut = 'Preuve disponible'; o.soumis_le = new Date().toISOString(); o.soumis_par = GX.email; delete o.validation;
      if (await ecrireF(o, `Critère ${c.it.cc} soumis : l’administrateur est averti.`)) { if (GX.role !== 'admin') GX.notifier({ type: 'preuve', titre: `Preuves du critère Fairtrade ${c.it.cc} à vérifier`, detail: `${(o.pieces || []).length} document(s) déposé(s) par ${GX.email}.`, page: 'ftpreuves', ref: c.it.cc }); ouvrirF(c.it.cc); }
    };
    ACT.gxFtConforme = async () => {
      const c = curF(); if (!c || GX.role !== 'admin') return; const o = { ...lireF(c.r), id: idF(c.it.cc), cc: c.it.cc };
      const v = verifF(c.it, o, o.date); if (!v.ok) return msg('Contrôle automatique non passé : ' + v.err[0], true);
      o.refs = refsF(o); o.statut = 'Validée GEC-CI'; o.validePar = o.validePar || GX.email; o.validation = { mot: 'Conforme', par: GX.email, le: new Date().toISOString() };
      if (await ecrireF(o, `Critère ${c.it.cc} : Validée GEC-CI.`)) ouvrirF(c.it.cc);
    };
    ACT.gxFtNonConforme = async () => {
      const c = curF(); if (!c || GX.role !== 'admin') return; const motif = (window.prompt('Motif de la non-conformité (il sera visible par l’équipe) :') || '').trim(); if (!motif) return;
      const o = { ...lireF(c.r), id: idF(c.it.cc), cc: c.it.cc, statut: 'Non conforme', validation: { mot: 'Non conforme', motif, par: GX.email, le: new Date().toISOString() } };
      if (await ecrireF(o, `Critère ${c.it.cc} : non conforme. Ouvrez une non-conformité dans le registre.`)) ouvrirF(c.it.cc);
    };
    ACT.gxFtSuivant = () => { const c = curF(); if (!c) return; const n = suivF(c.it); if (n) ouvrirF(n.cc); };
    ACT.saveFt = async () => {
      const c = curF(); if (!c) return; const st = val('ft-s');
      if (st === 'Validée GEC-CI' && c.r.statut !== 'Validée GEC-CI') return GX.role === 'admin' ? ACT.gxFtConforme() : msg('Seul l’administrateur confirme la conformité d’une preuve.', true);
      if (st === 'Preuve disponible' && c.r.statut !== 'Preuve disponible') return ACT.gxFtSoumettre();
      if (st === 'Non applicable' && !val('ft-j')) return msg('Écrivez pourquoi le critère ne s’applique pas.', true);
      if (await ecrireF({ ...lireF(c.r), id: idF(c.it.cc), cc: c.it.cc, statut: st }, 'Critère ' + c.it.cc + ' : ' + st + '.')) closeDrawer();
    };
    const PFT = PAGES.ftpreuves;
    PAGES.ftpreuves = function () {
      const h = String(PFT.apply(this, arguments));
      return h.replace(/<td onclick="event.stopPropagation\(\)"><select class="inp ft-st" data-cc="([^"]+)"[^>]*>[\s\S]*?<\/select><\/td>/g, (m, c0) => {
        const cc = c0.replace(/&amp;/g, '&'); const r = recF(cc) || {}; const st = r.statut || 'À préparer';
        return `<td>${chip(e_(st), st === 'Validée GEC-CI' ? 'ok' : st === 'Non conforme' ? 'bad' : st === 'Preuve disponible' ? 'info' : st === 'Non applicable' ? '' : 'warn')}${r.validation && r.validation.mot === 'Conforme' ? `<div class="note">validée par ${e_(r.validation.par || '')}</div>` : ''}${(r.pieces || []).length ? `<div class="note">${r.pieces.length} document(s)</div>` : ''}</td>`; });
    };
  }

  /* =================================================================
     Lot 11 · RSPO (norme ISH 2024) et Hévéa (loi n° 2017-540, CHPC)
     - fiche de preuve par indicateur ISH ou par exigence hévéa : pièces,
       soumission, « Conforme » réservé à l'administrateur (base) ;
     - registre du travail des enfants (ISH 3.2, loi ivoirienne) ;
     - RSPO : tirage de l'échantillon de l'audit interne (ISH B1.1) ;
     - Hévéa : règles de la filière (sources citées) et veille.
     ================================================================= */
  if (F === 'palm') {
    const HV11 = PF === 'hv';
    const adm = () => GX.role === 'admin';
    const CFG = HV11
      ? { page: 'exigences', col: 'exig', cle: 'n', liste: () => REF.exig || [], idDe: (n) => 'EX-' + n, titre: (x) => x.exig, preuve: (x) => x.preuve, aide: (x) => x.interp, sel: /<td><select class="inp ex-st" data-n="([^"]+)"[^>]*>[\s\S]*?<\/select><\/td>/g, defaut: 'À évaluer', statuts: ['À évaluer', 'Conforme', 'En cours', 'Non conforme', 'Non applicable'], lib: 'exigence' }
      : { page: 'indicateurs', col: 'gap', cle: 'code', liste: () => REF.inds || [], idDe: (c) => safeId(c), titre: (x) => x.texte, preuve: (x) => x.preuve, aide: (x) => x.critT ? 'Critère ' + x.crit + ' · ' + x.critT : '', sel: /<td><select class="inp g-st" data-code="([^"]+)"[^>]*>[\s\S]*?<\/select><\/td>/g, defaut: 'À vérifier', statuts: ['À vérifier', 'Conforme', 'Partiellement conforme', 'Non conforme', 'Non applicable'], lib: 'indicateur' };
    if (PAGES[CFG.page] && CFG.liste().length) {
      const recI = (k) => (S.data[CFG.col] || []).find(x => String(x[CFG.cle]) === String(k)) || null;
      const itemI = (k) => CFG.liste().find(x => String(x[CFG.cle]) === String(k));
      const SORTES_I = { preuve: 'Preuve documentaire', enregistrement: 'Enregistrement ou registre', photo: 'Photo', autre: 'Autre document' };
      const P0 = PAGES[CFG.page];
      PAGES[CFG.page] = function () {
        const h = String(P0.apply(this, arguments)); if (/Module réservé/.test(h)) return h;
        return h.replace(CFG.sel, (m, k0) => { const k = k0.replace(/&amp;/g, '&'); const r = recI(k) || {}; const st = r.statut || CFG.defaut;
          return `<td><button type="button" class="btn small" data-act="gxIndOuvrir" data-k="${k0}">${e_(st)}</button>${r.validation ? `<div class="note">validé par ${e_(r.validation.par)}</div>` : r.soumis ? '<div class="note">soumis à l’administrateur</div>' : ''}${(r.pieces || []).length ? `<div class="note">${r.pieces.length} document(s)</div>` : ''}</td>`; });
      };
      ACT.gxIndOuvrir = (el) => {
        const k = el.dataset.k.replace(/&amp;/g, '&'); const x = itemI(k); if (!x) return; const r = recI(k) || {}; S.editing = { gxInd: k };
        const st = r.statut || CFG.defaut; const opts = CFG.statuts.filter(s => adm() || s !== 'Conforme' || st === 'Conforme');
        drawer((CFG.lib === 'indicateur' ? 'Indicateur ' : 'Exigence ') + k, `<p><b>${e_(CFG.titre(x))}</b></p>${CFG.aide(x) ? `<p class="note">${e_(CFG.aide(x))}</p>` : ''}<p class="note">Preuve attendue : ${e_(CFG.preuve(x) || '—')}</p>
          <p>${r.validation ? `${chip('Conforme', 'ok')} validé par ${e_(r.validation.par)} le ${dfr(String(r.validation.le).slice(0, 10))}` : r.soumis ? `${chip('Soumis à l’administrateur', 'warn')} par ${e_(r.soumis.par)}` : chip(st, '')}</p>
          <div class="form"><label>Statut<select class="inp" id="gx-i-st">${opts.map(s => `<option ${s === st ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>Responsable<input class="inp" id="gx-i-resp" value="${e_(r.responsable || '')}"></label>
          <label class="wide">Preuve constatée ou justification<textarea class="inp" id="gx-i-prv" rows="2">${e_(r.preuve || '')}</textarea></label><label class="wide">Action à mener<textarea class="inp" id="gx-i-act" rows="2">${e_(r.action || '')}</textarea></label><label>Échéance<input class="inp" type="date" id="gx-i-ech" value="${e_(r.echeance || '')}"></label></div>
          <div class="card"><h2>Preuves documentaires</h2><p class="note">« Conforme » demande au moins un document joint ; seul l’administrateur le confirme.</p>${GX.listeHTML(r.pieces, SORTES_I)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-ind', SORTES_I)}${btnAjout('gxIndPiece')}</div></div>`,
          'gxIndSave', adm() ? `<button class="btn" data-act="gxIndConforme" ${(r.pieces || []).length && st !== 'Conforme' ? '' : 'disabled'}>Confirmer : Conforme</button>` : `<button class="btn" data-act="gxIndSoumettre" ${(r.pieces || []).length && st !== 'Conforme' && canWrite() ? '' : 'disabled'}>Soumettre à l’administrateur</button>`);
      };
      const lireI = (k) => ({ ...(recI(k) || {}), id: CFG.idDe(k), [CFG.cle]: k, statut: val('gx-i-st'), responsable: val('gx-i-resp'), preuve: val('gx-i-prv'), action: val('gx-i-act'), echeance: val('gx-i-ech'), date: todayISO });
      const ecrI = async (o, t) => { try { await GX.ecrireDoc(CFG.col, o); if (t) msg(t); return true; } catch (x) { msg('Enregistrement refusé : ' + x.message, true); return false; } };
      ACT.gxIndSave = async () => { const k = S.editing && S.editing.gxInd; if (k == null) return; const o = lireI(k); const cur = recI(k) || {};
        if (o.statut === 'Conforme' && cur.statut !== 'Conforme') return adm() ? ACT.gxIndConforme() : msg('Seul l’administrateur confirme « Conforme ».', true);
        if (o.statut === 'Non applicable' && !o.preuve) return msg('Écrivez pourquoi ce point ne s’applique pas.', true);
        if (o.statut === 'Non conforme' && (!o.action || !o.echeance)) return msg('« Non conforme » demande une action et une échéance.', true);
        if (await ecrI(o, ((CFG.lib === 'indicateur') ? 'Indicateur ' : 'Exigence ') + k + ' : ' + o.statut + '.')) closeDrawer(); };
      ACT.gxIndPiece = async () => { const k = S.editing && S.editing.gxInd; if (k == null) return; const sorte = (document.getElementById('gx-s-ind') || {}).value || 'autre'; const out = await ajouterPieces(CFG.col, lireI(k), sorte); if (out) ACT.gxIndOuvrir({ dataset: { k: String(k) } }); };
      ACT.gxIndSoumettre = async () => { const k = S.editing && S.editing.gxInd; const o = { ...lireI(k), soumis: { par: GX.email, le: new Date().toISOString() } }; if (o.statut === 'Conforme') o.statut = CFG.defaut;
        if (await ecrI(o, 'Soumis à l’administrateur.')) { GX.notifier({ type: 'preuve', titre: `${CFG.lib === 'indicateur' ? 'Indicateur ISH' : 'Exigence'} ${k} à valider`, detail: `${(o.pieces || []).length} document(s) joint(s) par ${GX.email}.`, page: CFG.page, ref: String(k) }); ACT.gxIndOuvrir({ dataset: { k: String(k) } }); } };
      ACT.gxIndConforme = async () => { if (!adm()) return; const k = S.editing && S.editing.gxInd; const o = lireI(k); if (!(o.pieces || []).length) return msg('Joignez au moins un document avant « Conforme ».', true);
        o.statut = 'Conforme'; o.validation = { par: GX.email, le: new Date().toISOString() }; if (await ecrI(o, 'Conforme confirmé.')) ACT.gxIndOuvrir({ dataset: { k: String(k) } }); };
      GX.ouvrirRef[CFG.page] = (k) => ACT.gxIndOuvrir({ dataset: { k: String(k) } });
    }

    /* ---------- registre du travail des enfants ---------- */
    if (typeof COLS !== 'undefined' && !COLS.includes('cas')) { COLS.push('cas'); if (!S.data.cas) S.data.cas = []; }
    const gSoc = NAV.find(g => g[0] === 'Social'); if (gSoc && !gSoc[1].some(x => x[0] === 'enfants')) gSoc[1].push(['enfants', 'Travail des enfants', 'shield']);
    const DANGERS = ['Porter des charges lourdes', 'Outils tranchants (machette, couteau de saignée)', 'Produits chimiques (pesticides, acide de coagulation)', 'Grimper ou travailler en hauteur', 'Brûlage ou feu', 'Travail de nuit ou trop long'];
    function qualifier(c) {
      const age = +c.age; const dang = (c.dangers || []).length > 0;
      if (!age) return { niv: 'À compléter', ton: '', txt: 'Indiquez l’âge de l’enfant.' };
      if (age >= 18) return { niv: 'Adulte', ton: 'ok', txt: 'Plus de 18 ans : ce n’est pas un enfant au sens de la norme.' };
      if (dang) return { niv: 'Travail dangereux', ton: 'bad', txt: 'Moins de 18 ans exposé à un travail dangereux : à retirer immédiatement et à traiter.' };
      if (age < 13) return { niv: 'Travail des enfants', ton: 'bad', txt: 'Moins de 13 ans : aucun travail, même léger, selon le cadre légal ivoirien repris dans les manuels GEC-CI.' };
      if (c.menage && c.supervision && !c.ecole && age >= 13) return { niv: 'Aide familiale permise', ton: 'ok', txt: 'Enfant du ménage, sous supervision d’un adulte, sans effet sur l’école ni travail dangereux (norme RSPO ISH 2024, 3.2 jalon B) : à vérifier aux prochaines visites.' };
      return { niv: 'Travail des enfants', ton: 'bad', txt: 'Les conditions de l’aide familiale ne sont pas réunies (supervision, école, ménage) : cas à traiter.' };
    }
    GX.casPalm = qualifier;
    const SORTES_CAS = { fiche: 'Fiche de visite signée', photo: 'Photo (sans visage d’enfant)', ecole: 'Certificat de scolarité', autre: 'Autre document' };
    PAGES.enfants = () => {
      const vm = window.__VM; if (vm && vm.charge && vm.cols && vm.cols.cas && !vm.cols.cas.some(m => vm.ok.has(m))) return phead('Social', 'Travail des enfants', 'Module réservé : ce registre est rangé dans le module Réclamations. Demandez l’accès à l’administrateur du groupe.', 'plaintes');
      const L = (S.data.cas || []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      const P = by(S.data.producteurs || [], 'id');
      return phead(HV11 ? 'Social · cadre légal ivoirien' : 'Social · norme RSPO ISH 2024, critère 3.2', 'Travail des enfants : repérer, retirer, suivre', 'Chaque situation observée est enregistrée, qualifiée et suivie jusqu’à sa clôture. Un enfant est une personne de moins de 18 ans (norme RSPO ISH 2024, annexe 1). L’aide d’un enfant sur l’exploitation familiale n’est permise que sous la supervision d’un adulte, sans effet sur sa santé, sa sécurité et son école, et sans travail dangereux (ISH 3.2, jalon B). Les âges du travail léger suivent la loi ivoirienne : vérifiez le texte en vigueur avant un audit.', 'plaintes',
        `${chip(L.length + ' cas', 'info')}${chip(L.filter(c => c.statut !== 'Clos').length + ' ouverts', L.some(c => c.statut !== 'Clos') ? 'warn' : 'ok')}`) +
        `<div class="toolbar"><span class="sp"></span><button class="btn primary" data-act="gxCas" ${canWrite() ? '' : 'disabled'}>+ Enregistrer un cas</button></div>` +
        tableHTML(['N°', 'Date', 'Producteur', 'Enfant', 'Qualification', 'Suivi'], L.map(c => { const q = qualifier(c); return `<tr class="clk" tabindex="0" data-act="gxCas" data-id="${e_(c.id)}"><td class="code">${e_(c.id)}</td><td>${dfr(c.date)}</td><td>${e_(P[c.producteur] ? P[c.producteur].nom + ' ' + (P[c.producteur].prenoms || '') : c.producteur || '')}</td><td>${e_(c.initiales || '')} · ${e_(c.age || '?')} ans</td><td>${chip(q.niv, q.ton)}</td><td>${chip(c.statut || 'Ouvert', c.statut === 'Clos' ? 'ok' : 'warn')}${c.prochainSuivi ? `<div class="note">prochain suivi le ${dfr(c.prochainSuivi)}</div>` : ''}</td></tr>`; }), { empty: 'Aucun cas enregistré.' });
    };
    ACT.gxCas = (el) => {
      const c = el && el.dataset && el.dataset.id ? (S.data.cas || []).find(x => x.id === el.dataset.id) : null; const x = c || { statut: 'Ouvert', date: todayISO, dangers: [] }; S.editing = { gxCas: c ? c.id : null };
      const q = qualifier(x);
      drawer(c ? 'Cas ' + c.id : 'Nouveau cas', `<div class="form"><label>Date de l’observation<input class="inp" type="date" id="gx-c-d" value="${e_(x.date || todayISO)}"></label>
        <label class="wide">Producteur<select class="inp" id="gx-c-p">${(S.data.producteurs || []).map(p => `<option value="${e_(p.id)}" ${x.producteur === p.id ? 'selected' : ''}>${e_(p.id)} · ${e_(p.nom)} ${e_(p.prenoms || '')}</option>`).join('')}</select></label>
        <label>Initiales de l’enfant (pas le nom complet)<input class="inp" id="gx-c-i" value="${e_(x.initiales || '')}"></label><label>Âge<input class="inp" type="number" min="0" max="25" id="gx-c-a" value="${e_(x.age ?? '')}"></label>
        <label class="wide">Activité observée<input class="inp" id="gx-c-act" value="${e_(x.activite || '')}"></label></div>
        <div class="card"><h2>Conditions</h2>${DANGERS.map((dd, i) => `<label class="chk"><input type="checkbox" class="gx-c-dg" value="${i}" ${(x.dangers || []).includes(i) ? 'checked' : ''}> ${e_(dd)}</label>`).join('')}
          <label class="chk"><input type="checkbox" id="gx-c-men" ${x.menage ? 'checked' : ''}> Enfant du ménage du producteur</label><label class="chk"><input type="checkbox" id="gx-c-sup" ${x.supervision ? 'checked' : ''}> Sous la supervision d’un adulte</label><label class="chk"><input type="checkbox" id="gx-c-eco" ${x.ecole ? 'checked' : ''}> Le travail empêche ou gêne l’école</label></div>
        <p>${chip(q.niv, q.ton)} <span class="note">${e_(q.txt)}</span></p>
        <div class="form"><label class="wide">Mesures prises (retrait, inscription à l’école, sensibilisation du ménage)<textarea class="inp" id="gx-c-mes" rows="2">${e_(x.mesures || '')}</textarea></label>
        <label>Prochain suivi<input class="inp" type="date" id="gx-c-ps" value="${e_(x.prochainSuivi || '')}"></label><label>Statut<select class="inp" id="gx-c-st">${['Ouvert', 'En suivi', 'Clos'].map(s => `<option ${s === (x.statut || 'Ouvert') ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>
        ${c ? `<div class="card"><h2>Documents</h2>${GX.listeHTML(c.pieces, SORTES_CAS)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-cas', SORTES_CAS)}${btnAjout('gxCasPiece')}</div></div>` : ''}`, 'gxCasSave');
    };
    const lireCas = () => { const id0 = S.editing && S.editing.gxCas; const c = id0 ? (S.data.cas || []).find(x => x.id === id0) : null;
      return { ...(c || {}), id: c ? c.id : nextId(S.data.cas || [], 'TE-', 4), date: val('gx-c-d'), producteur: val('gx-c-p'), initiales: val('gx-c-i'), age: val('gx-c-a') === '' ? '' : +val('gx-c-a'), activite: val('gx-c-act'),
        dangers: [...document.querySelectorAll('.gx-c-dg:checked')].map(x => +x.value), menage: !!(document.getElementById('gx-c-men') || {}).checked, supervision: !!(document.getElementById('gx-c-sup') || {}).checked, ecole: !!(document.getElementById('gx-c-eco') || {}).checked,
        mesures: val('gx-c-mes'), prochainSuivi: val('gx-c-ps'), statut: val('gx-c-st'), maj: todayISO }; };
    ACT.gxCasSave = async () => {
      const o = lireCas(); if (!o.producteur || o.age === '') return msg('Choisissez le producteur et indiquez l’âge de l’enfant.', true);
      const q = qualifier(o); o.qualification = q.niv;
      if (o.statut === 'Clos' && q.ton === 'bad' && !o.mesures) return msg('Un cas de travail des enfants ne se clôt qu’avec les mesures prises.', true);
      if (o.statut !== 'Clos' && q.ton === 'bad' && !o.prochainSuivi) return msg('Fixez la date du prochain suivi.', true);
      const nouveau = !(S.data.cas || []).some(x => x.id === o.id);
      try { await GX.ecrireDoc('cas', o); msg('Cas ' + o.id + ' enregistré : ' + q.niv + '.'); if (nouveau && q.ton === 'bad' && !adm()) GX.notifier({ type: 'cas', titre: `Travail des enfants : cas ${o.id}`, detail: `${q.niv} · ${o.age} ans · producteur ${o.producteur}.`, page: 'enfants', ref: o.id }); closeDrawer(); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); }
    };
    ACT.gxCasPiece = async () => { const o = lireCas(); const sorte = (document.getElementById('gx-s-cas') || {}).value || 'autre'; const out = await ajouterPieces('cas', o, sorte); if (out) ACT.gxCas({ dataset: { id: out.id } }); };
    GX.ouvrirRef.enfants = (id) => ACT.gxCas({ dataset: { id } });

    /* ---------- RSPO : échantillon de l'audit interne (ISH B1.1) ---------- */
    if (!HV11 && PAGES.sci) {
      if (typeof COLS !== 'undefined' && !COLS.includes('plan_audit')) { COLS.push('plan_audit'); if (!S.data.plan_audit) S.data.plan_audit = []; }
      const tailleB11 = (y, jalon) => y ? Math.min(y, Math.ceil(Math.sqrt(y) * 2.5 * (jalon === 'B' ? 2 : 1.5))) : 0;
      GX.tailleB11 = tailleB11;
      const PS0 = PAGES.sci;
      PAGES.sci = function () {
        const h = String(PS0.apply(this, arguments)); if (/Module réservé/.test(h)) return h;
        const plan = (S.data.plan_audit || []).find(x => x.id === 'PLAN-B11-' + new Date().getFullYear());
        const P = by(S.data.producteurs || [], 'id');
        const bloc = `<div class="card"><h2>Échantillon de l’audit interne de l’année <span class="sub">ISH 2024, B1.1</span></h2>
          <p class="note">La plateforme tire l’échantillon selon la formule B1.1 en commençant par les membres à risque (alerte SIG, non-conformité ouverte, jamais inspectés), puis au hasard, en couvrant chaque village.</p>
          <div class="toolbar"><label>Jalon <select class="inp" id="gx-b11-j"><option value="A">A (× 1,5)</option><option value="B" ${plan && plan.jalon === 'B' ? 'selected' : ''}>B (× 2)</option></select></label><button class="btn" data-act="gxB11" ${canWrite() ? '' : 'disabled'}>Tirer l’échantillon</button></div>
          ${plan ? `<p>${chip(plan.echantillon.length + ' membre(s) tirés le ' + dfr(plan.date), 'info')}</p><div class="gx-scroll"><table class="gx-t"><thead><tr><th>Membre</th><th>Village</th><th>Motif</th></tr></thead><tbody>${plan.echantillon.map(x => `<tr><td class="code">${e_(x.id)}</td><td>${e_((P[x.id] || {}).village || '')}</td><td>${e_(x.motif)}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
        const i0 = h.indexOf('<div class="toolbar"><h2 style="margin:0;font-size:17px">Inspections</h2>');
        return i0 > 0 ? h.slice(0, i0) + bloc + h.slice(i0) : h + bloc;
      };
      ACT.gxB11 = async () => {
        const jalon = (document.getElementById('gx-b11-j') || {}).value || 'A'; const an = new Date().getFullYear();
        const act = (S.data.producteurs || []).filter(p => !p.statut || /actif/i.test(p.statut)); const n = tailleB11(act.length, jalon);
        const parc = S.data.parcelles || [], nc = S.data.nc || [], insp = S.data.inspections || [];
        const motif = (p) => { if (parc.some(x => x.producteur === p.id && x.alerte && x.alerte !== 'Aucune')) return 'Alerte SIG sur une parcelle'; if (nc.some(x => x.producteur === p.id && x.statut !== 'Clôturée')) return 'Non-conformité ouverte'; if (!insp.some(x => x.producteur === p.id)) return 'Jamais inspecté'; return ''; };
        const risque = act.filter(p => motif(p)); const reste = act.filter(p => !motif(p)).sort(() => Math.random() - 0.5);
        const choix = []; risque.forEach(p => { if (choix.length < n) choix.push({ id: p.id, motif: motif(p) }); });
        const villages = [...new Set(act.map(p => p.village))];
        villages.forEach(v => { if (choix.length < n && !choix.some(c => (act.find(p => p.id === c.id) || {}).village === v)) { const p = reste.find(q => q.village === v && !choix.some(c => c.id === q.id)); if (p) choix.push({ id: p.id, motif: 'Couverture du village ' + v }); } });
        reste.forEach(p => { if (choix.length < n && !choix.some(c => c.id === p.id)) choix.push({ id: p.id, motif: 'Tirage au hasard' }); });
        const o = { id: 'PLAN-B11-' + an, type: 'Plan d’audit interne', date: todayISO, jalon, membres: act.length, taille: n, echantillon: choix, plan: true };
        try { await GX.ecrireDoc('plan_audit', o); msg(`Échantillon tiré : ${choix.length} membre(s) sur ${act.length} (jalon ${jalon}).`); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); }
      };
    }

    /* ---------- Hévéa : règles de la filière et veille ---------- */
    if (HV11) {
      if (typeof COLS !== 'undefined' && !COLS.includes('politiques')) { COLS.push('politiques'); if (!S.data.politiques) S.data.politiques = []; }
      const gRefH = NAV.find(g => g[0] === 'Référentiel'); if (gRefH && !gRefH[1].some(x => x[0] === 'regleshv')) gRefH[1].unshift(['regleshv', 'Règles de la filière hévéa', 'flag']);
      const REGLES = [
        ['Cadre légal', 'Loi n° 2017-540 du 3 août 2017 : règles de régulation, de contrôle et de suivi des filières hévéa et palmier à huile. Elle crée l’organe de régulation (article 23), placé sous la tutelle technique du ministre de l’Agriculture et financière du ministre du Budget (article 25).', 'Site du Conseil Hévéa-Palmier à huile-Coco, page Organisation', 'Texte officiel cité par le Conseil'],
        ['Acheteurs', 'Les sociétés coopératives et leurs unions figurent parmi les acheteurs autorisés (article 5) ; tout acheteur doit détenir un agrément (article 6). L’agrément d’exportateur vaut cinq ans, renouvelable (article 11).', 'Loi n° 2017-540, d’après le site du Conseil', 'Texte officiel cité par le Conseil'],
        ['Prix', 'Les achats se font à un prix fondé sur le cours international, validé et garanti par l’organe de régulation (article 8). Les ententes pour imposer un prix aux producteurs sont interdites (article 19).', 'Loi n° 2017-540, d’après le site du Conseil', 'Texte officiel cité par le Conseil'],
        ['Données', 'Les opérateurs transmettent à l’organe leurs données de production, de transformation et de commercialisation (article 17).', 'Loi n° 2017-540, d’après le site du Conseil', 'Texte officiel cité par le Conseil'],
        ['Fixation du prix', 'Décision n° 0271/CHPC/DG du 29 avril 2026 portant application du dispositif de fixation du prix d’achat du caoutchouc humide, issue de l’accord interprofessionnel du 16 février 2026, en vigueur le 1er mai 2026.', 'KOACI, 20 juin 2026', 'Source presse : vérifier la décision auprès du Conseil'],
        ['Campagne 2026', 'La part du producteur est portée à 66 % du prix de référence net (63 % avant) ; la décote de 2 FCFA par kilo est supprimée ; les primes incitatives sont plafonnées à 10 FCFA par kilo.', 'Déclaration du ministre de l’Agriculture au lancement de la campagne, Yamoussoukro, 19 juin 2026 (revue de presse du Gouvernement, gouv.ci, 22 juin 2026 ; AIP, 21 juin 2026)', 'Déclaration officielle du ministre'],
        ['Référence du prix', 'Le prix de référence serait fondé sur le cours SICOM TSR20 de Singapour, ajusté des coûts, et révisé chaque mois.', 'Agence Ecofin, juin 2026 ; non repris dans la déclaration du ministre', 'Source presse : vérifier le texte officiel'],
        ['Prix du mois', 'Prix hévéa publié pour décembre 2026 : 555 FCFA par kilo (APROMAC). Saisissez chaque nouveau prix mensuel dans les Paramètres.', 'Site du Conseil Hévéa-Palmier à huile-Coco, page d’accueil, décembre 2026', 'Publié par le Conseil'],
        ['Ristourne et transport', 'Ristourne de 10 FCFA par kilo pour les coopératives de production inscrites sur la liste du Conseil, payée seulement pour les livraisons aux ponts-bascules des usines (pas les ponts avancés). Différentiel de transport entre ponts privés agréés et usines : au plus 10 FCFA par kilo sous 100 km, 20 FCFA de 100 à 200 km, 30 FCFA au-delà. Non-respect : suspension d’au moins un mois. En vigueur le 13 octobre 2026.', 'Communiqué du directeur général du Conseil, rapporté par l’AIP le 13 octobre 2026', 'Communiqué rapporté par l’AIP : vérifier le texte du Conseil'],
        ['Ponts-bascules', 'Arrêt immédiat des achats d’hévéa, de palme et de coco sur les ponts-bascules non homologués (29 juillet 2026). Les exploitants de pont-bascule doivent être agréés (dépôt des dossiers prorogé le 30 novembre 2026).', 'Communiqués publiés sur le site du Conseil', 'Publié par le Conseil'],
        ['Opérateurs interdits', 'Le Conseil publie des avis d’interdiction d’exercice visant des acheteurs ou transformateurs d’hévéa (derniers avis : 4 septembre et 21 décembre 2026, liste en PDF). Vérifiez cette liste avant de vendre à un nouvel acheteur.', 'Avis publiés sur le site du Conseil', 'Publié par le Conseil'],
      ];
      PAGES.regleshv = () => {
        const tab = S.gxHvTab || 'regles'; const L = (S.data.politiques || []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        const prix = S.cfg.prixOfficiel;
        return phead('Référentiel · filière hévéa en Côte d’Ivoire', 'Règles de la filière hévéa', 'Ce que la loi et l’organe de régulation imposent aux coopératives, avec la source de chaque règle. Une règle tirée de la presse reste à vérifier sur le texte officiel du Conseil avant un audit. Le prix bord champ change chaque mois : mettez-le à jour dans les Paramètres pour que chaque achat sous le prix soit refusé.', 'documents',
          `${chip(prix ? 'Prix bord champ saisi : ' + nf(prix) + ' FCFA/kg' : 'Prix bord champ non saisi', prix ? 'info' : 'bad')}${chip(L.filter(p => !p.validation).length + ' texte(s) à confirmer', L.some(p => !p.validation) ? 'warn' : 'ok')}`) +
          `<div class="gx-tabs"><button type="button" data-act="gxHvTab" data-t="regles" class="${tab === 'regles' ? 'on' : ''}">Règles et sources</button><button type="button" data-act="gxHvTab" data-t="veille" class="${tab === 'veille' ? 'on' : ''}">Veille réglementaire</button></div>` +
          (tab === 'regles' ? tableHTML(['Sujet', 'Règle', 'Source', 'Fiabilité'], REGLES.map(r => `<tr><td><b>${e_(r[0])}</b></td><td>${e_(r[1])}</td><td class="note">${e_(r[2])}</td><td>${chip(r[3], /presse|vérifier/.test(r[3]) ? 'warn' : 'ok')}</td></tr>`)) + '<p class="note">Le règlement européen sur la déforestation (RDUE) s’applique aussi au caoutchouc : la plateforme le suit dans « Recherche et dossier EUDR ».</p>'
            : `<div class="card"><div class="toolbar"><span class="sp"></span><button class="btn primary" data-act="gxPolHv" ${canWrite() ? '' : 'disabled'}>+ Texte ou décision</button></div>${L.length ? `<table class="gx-t"><thead><tr><th>Date</th><th>Texte</th><th>Effet</th><th>État</th></tr></thead><tbody>${L.map(p => `<tr class="clk" data-act="gxPolHv" data-id="${e_(p.id)}"><td>${p.date ? dfr(p.date) : '—'}</td><td><b>${e_(p.titre)}</b><div class="note">${e_(p.reference || '')}</div></td><td>${e_(p.effet || '')}</td><td>${p.validation ? chip('Vérifié', 'ok') : chip('À CONFIRMER', 'bad')}</td></tr>`).join('')}</tbody></table>` : '<p class="note">Aucun texte enregistré. Ajoutez chaque nouvelle décision du Conseil avec son texte officiel joint.</p>'}</div>`);
      };
      ACT.gxHvTab = (el) => { S.gxHvTab = el.dataset.t; render(); };
      const SORTES_POLH = { officiel: 'Texte officiel', communique: 'Communiqué', autre: 'Autre document' };
      ACT.gxPolHv = (el) => {
        const p = el && el.dataset && el.dataset.id ? (S.data.politiques || []).find(x => x.id === el.dataset.id) : null; const x = p || {}; S.editing = { gxPolHv: p ? p.id : null };
        drawer(p ? p.titre : 'Nouveau texte ou décision', `<div class="form"><label class="wide">Titre<input class="inp" id="gx-ph-t" value="${e_(x.titre || '')}"></label><label>Date<input class="inp" type="date" id="gx-ph-d" value="${e_(x.date || '')}"></label><label>Référence<input class="inp" id="gx-ph-r" value="${e_(x.reference || '')}"></label><label class="wide">Effet pour la coopérative<textarea class="inp" id="gx-ph-e" rows="2">${e_(x.effet || '')}</textarea></label></div>
          ${p ? `<div class="card">${GX.listeHTML(p.pieces, SORTES_POLH)}<div class="toolbar" style="margin-top:8px">${selSorte('gx-s-polh', SORTES_POLH)}${btnAjout('gxPolHvPiece')}</div></div>` : ''}`, 'gxPolHvSave', p && adm() && !p.validation ? `<button class="btn" data-act="gxPolHvValider" ${(p.pieces || []).some(q => q.sorte === 'officiel') ? '' : 'disabled'}>Marquer « Vérifié »</button>` : '');
      };
      const lirePh = () => { const id0 = S.editing && S.editing.gxPolHv; const p = id0 ? (S.data.politiques || []).find(x => x.id === id0) : null; return { ...(p || {}), id: p ? p.id : nextId(S.data.politiques || [], 'POL-', 4), titre: val('gx-ph-t'), date: val('gx-ph-d'), reference: val('gx-ph-r'), effet: val('gx-ph-e'), maj: todayISO }; };
      ACT.gxPolHvSave = async () => { const o = lirePh(); if (!o.titre) return msg('Indiquez le titre.', true); try { await GX.ecrireDoc('politiques', o); msg('Texte enregistré : à confirmer.'); closeDrawer(); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); } };
      ACT.gxPolHvPiece = async () => { const sorte = (document.getElementById('gx-s-polh') || {}).value || 'autre'; const out = await ajouterPieces('politiques', lirePh(), sorte); if (out) ACT.gxPolHv({ dataset: { id: out.id } }); };
      ACT.gxPolHvValider = async () => { if (!adm()) return; const o = lirePh(); o.validation = { par: GX.email, le: new Date().toISOString() }; try { await GX.ecrireDoc('politiques', o); msg('Texte vérifié.'); ACT.gxPolHv({ dataset: { id: o.id } }); } catch (x) { msg('Enregistrement refusé : ' + x.message, true); } };
    }
  }

})();
