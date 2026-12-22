// Faux client Supabase pour les tests : chaque requête est exécutée dans la vraie base Postgres locale,
// sous le rôle « authenticated » et l'identité de l'utilisateur connecté (les règles RLS s'appliquent).
const { Pool } = require('pg');
const pool = new Pool({ host: '/tmp', port: 5544, user: 'postgres', database: process.env.PGDB || 't', max: 4 });

async function runAs(uid, sql, params) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    if (uid) { await c.query("select set_config('role','authenticated',true), set_config('request.jwt.claim.sub',$1,true)", [uid]); }
    else await c.query("select set_config('role','anon',true)");
    const r = await c.query(sql, params);
    await c.query('commit');
    return { data: r.rows, error: null };
  } catch (e) {
    try { await c.query('rollback'); } catch (x) { }
    return { data: null, error: { message: e.message, code: e.code } };
  } finally { c.release(); }
}
const ident = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const log = [];

function makeClient(users, getUser) {
  // users : { email: uid }
  let session = null; const u = getUser && getUser();
  if (u) session = { user: { id: users[u], email: u } };
  const uid = () => session && session.user.id;
  function builder(table) {
    const st = { table, cols: '*', filters: [], order: [], lim: null, off: null, op: 'select', row: null, conflict: null };
    const b = {
      select(cols) { if (st.op === 'select') st.cols = cols || '*'; return b; },
      eq(c, v) { st.filters.push([c, '=', v]); return b; },
      neq(c, v) { st.filters.push([c, '<>', v]); return b; },
      gt(c, v) { st.filters.push([c, '>', v]); return b; },
      in(c, v) { st.filters.push([c, 'in', v]); return b; },
      is(c, v) { st.filters.push([c, 'is', v]); return b; },
      order(c, o) { st.order.push([c, o && o.ascending === false ? 'desc' : 'asc']); return b; },
      range(a, z) { st.off = a; st.lim = z - a + 1; return b; },
      limit(n) { st.lim = n; return b; },
      single() { st.single = true; return b; }, maybeSingle() { st.single = true; return b; },
      upsert(row, opt) { st.op = 'upsert'; st.row = row; st.conflict = opt && opt.onConflict; return b; },
      insert(row) { st.op = 'insert'; st.row = row; return b; },
      update(row) { st.op = 'update'; st.row = row; return b; },
      then(res, rej) { return exec().then(res, rej); },
    };
    function where(params, alias) {
      const w = [];
      st.filters.forEach(([c, op, v]) => {
        let col;
        if (c.includes('.')) { const [rel, f] = c.split('.'); col = `(select x.${ident(f)} from public.${ident(rel)} x where x.id = ${alias}.group_id)`; }
        else col = `${alias}.${ident(c)}`;
        if (op === 'in') { params.push(v); w.push(`${col}::text = any($${params.length}::text[])`); }
        else if (op === 'is') w.push(`${col} is ${v === null ? 'null' : v}`);
        else { params.push(v); w.push(`${col} ${op} $${params.length}`); }
      });
      return w.length ? ' where ' + w.join(' and ') : '';
    }
    async function exec() {
      const params = []; let sql;
      if (st.op === 'select') {
        const parts = []; let depth = 0, cur = '';
        for (const ch of st.cols) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur.trim()); cur = ''; } else cur += ch; }
        if (cur.trim()) parts.push(cur.trim());
        const sel = parts.map(p => {
          const m = p.match(/^(\w+)(!inner)?\((.*)\)$/);
          if (m) { const f = m[3].split(',').map(s => s.trim()); return `(select json_build_object(${f.map(x => `'${x}', x.${ident(x)}`).join(',')}) from public.${ident(m[1])} x where x.id = t.group_id) as ${ident(m[1])}`; }
          return p === '*' ? 't.*' : `t.${ident(p)}`;
        });
        sql = `select ${sel.join(', ')} from public.${ident(table)} t${where(params, 't')}`;
        const inner = parts.filter(p => /!inner\(/.test(p)).map(p => p.split('!')[0]);
        if (inner.length) sql = `select * from (${sql}) z where ${inner.map(r => `z.${ident(r)} is not null`).join(' and ')}`;
        if (st.order.length) sql += ' order by ' + st.order.map(([c, o]) => `${ident(c)} ${o}`).join(', ');
        if (st.lim != null) sql += ` limit ${st.lim}`; if (st.off != null) sql += ` offset ${st.off}`;
      } else if (st.op === 'upsert' || st.op === 'insert') {
        const rows = Array.isArray(st.row) ? st.row : [st.row]; const cols = Object.keys(rows[0]);
        const vals = rows.map(r => '(' + cols.map(c => { params.push(typeof r[c] === 'object' && r[c] !== null ? JSON.stringify(r[c]) : r[c]); return '$' + params.length; }).join(',') + ')');
        sql = `insert into public.${ident(table)} (${cols.map(ident).join(',')}) values ${vals.join(',')}`;
        if (st.op === 'upsert') { const k = (st.conflict || 'id').split(','); sql += ` on conflict (${k.map(ident).join(',')}) do update set ${cols.filter(c => !k.includes(c)).map(c => `${ident(c)} = excluded.${ident(c)}`).join(', ')}`; }
      } else if (st.op === 'update') {
        const cols = Object.keys(st.row);
        sql = `update public.${ident(table)} t set ${cols.map(c => { params.push(st.row[c]); return `${ident(c)} = $${params.length}`; }).join(', ')}${where(params, 't')}`;
      }
      const r = await runAs(uid(), sql, params);
      log.push({ uid: uid(), table, op: st.op, err: r.error && r.error.message, row: r.error ? st.row : undefined });
      if (r.error) return { data: null, error: r.error };
      return { data: st.single ? (r.data[0] || null) : (st.op === 'select' ? r.data : null), error: null };
    }
    return b;
  }
  const client = {
    auth: {
      async getSession() { return { data: { session } }; },
      async getUser() { return { data: { user: session && session.user } }; },
      async signInWithPassword({ email }) { if (!users[email]) return { error: { message: 'Invalid login' } }; session = { user: { id: users[email], email } }; return { data: { session }, error: null }; },
      async signOut() { session = null; return {}; },
      async signUp() { return { error: { message: 'non disponible en test' } }; },
      async resetPasswordForEmail() { return {}; },
      async updateUser() { return { data: {}, error: null }; },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() { } } } }; },
    },
    from: builder,
    async rpc(fn, args) {
      const keys = Object.keys(args || {}); const params = keys.map(k => args[k]);
      const sql = `select * from public.${ident(fn)}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')})`;
      const r = await runAs(uid(), sql, params);
      log.push({ uid: uid(), rpc: fn, err: r.error && r.error.message });
      if (r.error) return { data: null, error: r.error };
      const rows = r.data; if (rows.length === 1 && Object.keys(rows[0]).length === 1 && Object.keys(rows[0])[0] === fn) return { data: rows[0][fn], error: null };
      return { data: rows, error: null };
    },
    channel() { const ch = { on() { return ch; }, subscribe(cb) { setTimeout(() => cb && cb('CLOSED'), 0); return ch; }, unsubscribe() { } }; return ch; },
    removeChannel() { },
    storage: { from() { return { async list() { return { data: [], error: null }; } }; } },
  };
  return client;
}
module.exports = { makeClient, runAs, pool, log };
