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
  const GX = window.GX = { client: null, group: null, role: null, email: '', notifs: [], ouvert: false };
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
      GX.ouvert = false; panneau(); if (n.page && PAGES[n.page]) go(n.page); chargerNotifs();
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
    { k: 'lat', l: 'Latitude', type: 'nombre', syn_col: ['latitude', 'lat', 'y', 'coord y', 'gps latitude'] },
    { k: 'lon', l: 'Longitude', type: 'nombre', syn_col: ['longitude', 'lon', 'long', 'x', 'coord x', 'gps longitude'] },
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
        if ((o.lat === '') !== (o.lon === '')) throw new Error('latitude et longitude vont ensemble');
        if (o.lat !== '' && (o.lat < 4 || o.lat > 11 || o.lon > -2 || o.lon < -9)) throw new Error('coordonnées hors de Côte d’Ivoire (latitude positive, longitude négative)');
        const ex = o.id ? c.par.get(o.id) : null;
        let id = ex ? ex.id : o.id;
        if (!id) { c.nb[p.id] = (c.nb[p.id] || 0) + 1; id = `PAR-CI-${p.id.slice(-6)}-P` + String(c.nb[p.id]).padStart(2, '0'); while (c.par.has(id) || c.vus.has(id)) { c.nb[p.id]++; id = `PAR-CI-${p.id.slice(-6)}-P` + String(c.nb[p.id]).padStart(2, '0'); } }
        if (c.vus.has(id)) throw new Error(`code ${id} en double dans le fichier`); c.vus.add(id);
        const rec = { ...(ex || {}), id, producteur: p.id };
        Object.entries(o).forEach(([kk, v]) => { if (!['id', 'producteur'].includes(kk) && v !== '' && v != null) rec[kk] = v; });
        if (rec.lat !== undefined && rec.lat !== '') { rec.lat = String(rec.lat); rec.lon = String(rec.lon); }
        if (!rec.risque) rec.risque = 'Non analysé';
        if (!rec.statut) rec.statut = 'Active';
        if (rec.zoneProtegee) rec.statut = 'Exclue';
        rec.polygone = !!rec.polygone; rec.zoneProtegee = !!rec.zoneProtegee; rec.maj = todayISO;
        return { rec, maj: !!ex };
      },
      ecrire: (rec) => GX.ecrireDoc('parcelles', rec),
      apres: (b) => { msg(`${b.total - b.echecs.length} parcelle(s) importée(s).`); if (GX.role !== 'admin') GX.notifier({ type: 'import', titre: `Import de ${b.total - b.echecs.length} parcelle(s)`, detail: `Par ${GX.email}.`, page: 'parcelles' }); },
    });
  }
  ACT.gxImpProd = () => importerMembres();
  ACT.gxImpParc = () => importerParcelles();
  const bouton = (act) => `<button class="btn" data-act="${act}" ${peutImporter() ? '' : 'disabled'}>Importer (Excel ou CSV)</button>`;
  const PP = PAGES.producteurs;
  PAGES.producteurs = function () { return String(PP.apply(this, arguments)).replace('<button class="btn primary" data-act="newProd"', bouton('gxImpProd') + '<button class="btn primary" data-act="newProd"'); };
  if (PAGES.parcelles) { const PA = PAGES.parcelles; PAGES.parcelles = function () { return String(PA.apply(this, arguments)).replace('<button class="btn primary" data-act="newParc"', bouton('gxImpParc') + '<button class="btn primary" data-act="newParc"'); }; }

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
})();
