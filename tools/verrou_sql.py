"""Génère la migration « verrou des modules sensibles » pour les trois familles de tables
(ra_* : Rainforest Alliance et Fairtrade ; palm_* : RSPO et Hévéa ; iso_* : ISO 9001, 14001, 45001, 22000).

Usage : python3 tools/verrou_sql.py  -> supabase/migrations/20261222120000_verrou_modules_sensibles.sql
Le catalogue des modules verrouillés est ici ; une fois la migration passée, il se modifie
par une nouvelle migration (table <famille>_modules).
"""
import json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'supabase/migrations/20261222120000_verrou_modules_sensibles.sql'

# module, libellé, collections protégées, clés de config protégées, garde le journal
RA = [
    ('parametres', 'Paramètres', [], [], False),
    ('sasparam', 'Paramètres du projet de norme RA cacao v0.2', [], ['sas02'], False),
    ('equipe', 'Équipe et journal', ['_acces'], [], True),
    ('contrat', 'Contrat, jalons et paiements', ['contrat', 'factures'], [], False),
    ('prime', 'Prime et versements', ['primes'], [], False),
    ('ftargent', 'Fairtrade · prime et différentiel', ['ft_ventes'], [], False),
    ('couts', 'Coûts et revenu', ['couts'], [], False),
    ('offre', 'Offre et calcul du prix', ['prospects'], [], False),
    ('prospection', 'Prospection', ['prospects'], [], False),
    ('client', 'Relation client', ['satisf', 'reclient'], [], False),
    ('portefeuille', 'Portefeuille et zones', ['concurrents'], [], False),
    ('admin', 'Administratif et juridique', ['juridique', 'ethique', 'echanges'],
     ['forme', 'zone', 'profil', 'intensite', 'gerant', 'telGerant', 'pca', 'rsi', 'immat', 'agrement', 'delegation'], False),
    ('gecci', 'Cabinet GEC-CI', [], [], False),
    ('cas', 'Évaluer et traiter (cas de travail des enfants)', ['cas'], [], False),
    ('ssrtecas', 'SSRTE · suivi des cas', ['clmrs_suivi'], [], False),
    ('plaintes', 'Réclamations', ['plaintes'], [], False),
    ('risques', 'Risques et fraudes', ['risques'], [], False),
    ('audits', 'Audits interne et blanc', ['audits'], [], False),
]
RA_LIBRES = ['comptages', 'premierAuditFait', '_maj', '_par']
PALM = [
    ('parametres', 'Paramètres', [], [], False),
    ('equipe', 'Équipe et journal', ['_acces'], [], True),
    ('offre', 'Offre et budget / calcul du prix', [], [], False),
    ('gecci', 'Cabinet GEC-CI', [], [], False),
    ('plaintes', 'Plaintes et réclamations', ['plaintes'], [], False),
    ('risques', 'Risques et fraudes', ['risques'], [], False),
    ('audits', 'Audits interne et blanc (Hévéa)', ['audits'], [], False),
]
PALM_LIBRES = ['_maj', '_par']

# ISO : registres sensibles repérés dans les quatre plateformes par leur intitulé
ISO_PAT = [
    ('reg_audit', 'Audits internes (programme, check-lists, rapports, constats)', r"audits? internes?|programme d'audit"),
    ('reg_revue', 'Revue de direction', r'revue de direction'),
    ('reg_ethique', 'Signalements éthiques', r'signalement'),
    ('reg_donnees', 'Traitements de données personnelles', r'données personnelles'),
]
def iso_codes():
    found = {k: [] for k, _, _ in ISO_PAT}
    for f in ['iso9001', 'iso14001', 'iso45001', 'iso22000']:
        s = (ROOT / f'{f}.html').read_text(encoding='utf-8')
        items = re.findall(r'\{"code":\s*"([^"]+)"[^{}]*?"(?:titre|nom|intitule)":\s*"([^"]+)"[^{}]*?"type":\s*"([^"]+)"', s)
        for code, titre, typ in items:
            if typ in ('Manuel', 'Politique', 'Procédure'):
                continue
            for k, _, p in ISO_PAT:
                if re.search(p, titre, re.I):
                    found[k].append('reg_' + code)
    return found
codes = iso_codes()
ISO = [('parametres', 'Paramètres', [], [], False), ('equipe', 'Équipe et journal', ['_acces'], [], True)] + \
      [(k, l, sorted(set(codes[k])), [], False) for k, l, _ in ISO_PAT if codes[k]]
ISO_LIBRES = ['_maj', '_par']

RA_NEW_COLS = ['clmrs_eval', 'clmrs_menages', 'clmrs_visites', 'clmrs_suivi', 'clmrs_personnel', 'clmrs_acteurs', 'ombrage_inv']
RA_OLD_COLS = ['config', 'producteurs', 'parcelles', 'achats', 'lots', 'ventes', 'inspections', 'nc', 'audits', 'formations', 'plaintes', 'cas', 'primes', 'couts', 'prospects', 'diag', 'exig', 'docs', 'risques', 'ac', 'preuves', 'contrat', 'factures', 'echanges', 'juridique', 'transmissions', 'satisf', 'reclient', 'concurrents', 'ethique', 'ft_preuves', 'ft_ventes', 'ft_pdf', 'ft_ag', 'ft_exploitants']

def q(s): return "'" + s.replace("'", "''") + "'"
def arr(xs): return "array[" + ", ".join(q(x) for x in xs) + "]::text[]" if xs else "'{}'::text[]"

def family(f, cat, libres):
    rows = ",\n  ".join(f"({q(m)}, {q(l)}, {arr(c)}, {arr(k)}, {'true' if j else 'false'}, {i + 1})" for i, (m, l, c, k, j) in enumerate(cat))
    lib = ", ".join(f"({q(x)})" for x in libres)
    return f"""
-- =====================================================================
-- Famille {f}_*
-- =====================================================================
create table public.{f}_modules (
  module text primary key,
  libelle text not null,
  collections text[] not null default '{{}}',
  config_cles text[] not null default '{{}}',
  garde_journal boolean not null default false,
  ordre int not null default 0
);
comment on table public.{f}_modules is 'Modules sensibles verrouillés : seul l''administrateur du groupe y accède, ou la personne à qui il a donné l''accès ({f}_module_access).';
create table public.{f}_config_libres (cle text primary key);
comment on table public.{f}_config_libres is 'Clés de la configuration du groupe que les éditeurs peuvent modifier sans accès au module Paramètres.';
create table public.{f}_module_access (
  group_id uuid not null references public.{f}_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null references public.{f}_modules(module) on delete cascade,
  accorde_par uuid references auth.users(id) on delete set null,
  accorde_le timestamptz not null default now(),
  primary key (group_id, user_id, module)
);
create index {f}_module_access_user_idx on public.{f}_module_access(user_id);
insert into public.{f}_modules(module, libelle, collections, config_cles, garde_journal, ordre) values
  {rows};
{"insert into public." + f + "_config_libres(cle) values " + lib + ";" if libres else ""}

alter table public.{f}_modules enable row level security;
alter table public.{f}_config_libres enable row level security;
alter table public.{f}_module_access enable row level security;
create policy {f}_modules_lecture on public.{f}_modules for select to authenticated using (true);
create policy {f}_config_libres_lecture on public.{f}_config_libres for select to authenticated using (true);
create policy {f}_module_access_lecture on public.{f}_module_access for select to authenticated
  using (user_id = (select auth.uid()) or public.{f}_role(group_id) = 'admin');
revoke all on public.{f}_modules, public.{f}_config_libres, public.{f}_module_access from public, anon, authenticated;
grant select on public.{f}_modules, public.{f}_config_libres, public.{f}_module_access to authenticated;

-- accès à un module : administrateur actif = tout ; module non verrouillé = tout membre actif ; sinon accès donné
create or replace function public.{f}_peut(g uuid, m text) returns boolean
language sql stable security definer set search_path to '' as $$
  select case
    when public.{f}_role(g) is null then false
    when public.{f}_role(g) = 'admin' then true
    when not exists (select 1 from public.{f}_modules mo where mo.module = m) then true
    else exists (select 1 from public.{f}_module_access a where a.group_id = g and a.user_id = (select auth.uid()) and a.module = m)
  end $$;

-- accès à un registre (collection) : libre s'il n'appartient à aucun module verrouillé, sinon accès à l'un de ses modules
create or replace function public.{f}_peut_collection(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select case
    when public.{f}_role(g) is null then false
    when public.{f}_role(g) = 'admin' then true
    when not exists (select 1 from public.{f}_modules mo where c = any(mo.collections)) then true
    else exists (select 1 from public.{f}_modules mo join public.{f}_module_access a on a.module = mo.module
                 where c = any(mo.collections) and a.group_id = g and a.user_id = (select auth.uid()))
  end $$;

-- journal : il faut l'accès au module qui garde le journal, et au registre concerné
create or replace function public.{f}_peut_journal(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.{f}_peut_collection(g, coalesce(c, ''))
     and not exists (select 1 from public.{f}_modules mo where mo.garde_journal and not public.{f}_peut(g, mo.module)) $$;

-- configuration du groupe : chaque clé modifiée doit être libre ou relever d'un module auquel la personne a accès
create or replace function public.{f}_config_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare k text; mods text[]; ok boolean; vieux jsonb;
begin
  if new.collection <> 'config' or (select auth.uid()) is null then return new; end if;
  if public.{f}_role(new.group_id) = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then vieux := old.data;
  else -- un upsert passe d'abord par l'insertion : on compare à la ligne existante
    select d.data into vieux from public.{f}_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id;
    vieux := coalesce(vieux, '{{}}'::jsonb);
  end if;
  for k in select x from (select jsonb_object_keys(new.data) x union select jsonb_object_keys(vieux)) t loop
    if (new.data -> k) is not distinct from (vieux -> k) then continue; end if;
    if exists (select 1 from public.{f}_config_libres l where l.cle = k) then continue; end if;
    select array_agg(mo.module) into mods from public.{f}_modules mo where k = any(mo.config_cles);
    if mods is null then mods := array['parametres']; end if;
    select bool_or(public.{f}_peut(new.group_id, m)) into ok from unnest(mods) m;
    if not coalesce(ok, false) then
      raise exception 'Module réservé à l''administrateur : %', (select string_agg(mo.libelle, ', ') from public.{f}_modules mo where mo.module = any(mods))
        using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
create trigger {f}_docs_config_garde before insert or update on public.{f}_docs for each row execute function public.{f}_config_garde();

-- règles des registres et du journal : le verrou s'ajoute aux règles existantes
drop policy if exists {"\"membres lisent les registres\"" if f == 'ra' else f + '_docs_read'} on public.{f}_docs;
drop policy if exists {"\"editeurs creent\"" if f == 'ra' else f + '_docs_insert'} on public.{f}_docs;
drop policy if exists {"\"editeurs modifient\"" if f == 'ra' else f + '_docs_update'} on public.{f}_docs;
drop policy if exists {"\"membres lisent le journal\"" if f == 'ra' else f + '_journal_read'} on public.{f}_journal;
create policy {f}_docs_lecture on public.{f}_docs for select to authenticated
  using (public.{f}_peut_collection(group_id, collection));
create policy {f}_docs_creation on public.{f}_docs for insert to authenticated
  with check (public.{f}_role(group_id) in ('admin', 'editeur') and public.{f}_peut_collection(group_id, collection));
create policy {f}_docs_modification on public.{f}_docs for update to authenticated
  using (public.{f}_role(group_id) in ('admin', 'editeur') and public.{f}_peut_collection(group_id, collection))
  with check (public.{f}_role(group_id) in ('admin', 'editeur') and public.{f}_peut_collection(group_id, collection));
create policy {f}_journal_lecture on public.{f}_journal for select to authenticated
  using (public.{f}_peut_journal(group_id, collection));

-- ce que la personne connectée peut ouvrir
create or replace function public.{f}_mes_modules(p_group uuid)
returns table(module text, libelle text, collections text[], autorise boolean, ordre int)
language sql stable security definer set search_path to '' as $$
  select mo.module, mo.libelle, mo.collections, public.{f}_peut(p_group, mo.module), mo.ordre
  from public.{f}_modules mo where public.{f}_role(p_group) is not null order by mo.ordre $$;

-- tableau des accès (administrateur seulement)
create or replace function public.{f}_acces_liste(p_group uuid)
returns table(user_id uuid, email text, role text, actif boolean, module text, accorde boolean, accorde_le timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if public.{f}_role(p_group) is distinct from 'admin' then raise exception 'Réservé à l''administrateur du groupe' using errcode = '42501'; end if;
  return query
    select m.user_id, m.email, m.role, m.actif, mo.module, (a.user_id is not null or m.role = 'admin'), a.accorde_le
    from public.{f}_members m cross join public.{f}_modules mo
    left join public.{f}_module_access a on a.group_id = m.group_id and a.user_id = m.user_id and a.module = mo.module
    where m.group_id = p_group order by m.email, mo.ordre;
end $$;

-- donner ou retirer l'accès à un module (administrateur seulement, inscrit au journal)
create or replace function public.{f}_acces_donner(p_group uuid, p_user uuid, p_module text, p_accorde boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare em text; lib text;
begin
  if public.{f}_role(p_group) is distinct from 'admin' then raise exception 'Réservé à l''administrateur du groupe' using errcode = '42501'; end if;
  select mo.libelle into lib from public.{f}_modules mo where mo.module = p_module;
  if lib is null then raise exception 'Module inconnu ou non verrouillé : %', p_module; end if;
  select m.email into em from public.{f}_members m where m.group_id = p_group and m.user_id = p_user;
  if em is null then raise exception 'Cette personne n''est pas membre du groupe'; end if;
  if p_accorde then
    insert into public.{f}_module_access(group_id, user_id, module, accorde_par) values (p_group, p_user, p_module, (select auth.uid()))
      on conflict (group_id, user_id, module) do nothing;
    if not found then return; end if;
  else
    delete from public.{f}_module_access a where a.group_id = p_group and a.user_id = p_user and a.module = p_module;
    if not found then return; end if;
  end if;
  insert into public.{f}_journal(group_id, collection, doc_id, action, new_data, user_id)
    values (p_group, '_acces', p_module, case when p_accorde then 'accès accordé' else 'accès retiré' end,
            jsonb_build_object('module', p_module, 'libelle', lib, 'personne', em), (select auth.uid()));
end $$;

revoke execute on function public.{f}_peut(uuid, text), public.{f}_peut_collection(uuid, text), public.{f}_peut_journal(uuid, text),
  public.{f}_config_garde(), public.{f}_mes_modules(uuid), public.{f}_acces_liste(uuid), public.{f}_acces_donner(uuid, uuid, text, boolean) from public, anon;
revoke execute on function public.{f}_config_garde() from authenticated;
grant execute on function public.{f}_peut(uuid, text), public.{f}_peut_collection(uuid, text), public.{f}_peut_journal(uuid, text),
  public.{f}_mes_modules(uuid), public.{f}_acces_liste(uuid), public.{f}_acces_donner(uuid, uuid, text, boolean) to authenticated;
"""

sql = f"""-- GEC-CI Pro : verrou des modules sensibles (décembre 2026)
-- Chaque plateforme garde ses rôles par groupe (administrateur, éditeur, lecteur).
-- Les modules listés dans <famille>_modules sont réservés à l'administrateur du groupe ;
-- lui seul donne ou retire l'accès à une personne (<famille>_acces_donner), et chaque
-- changement est inscrit au journal. Le contrôle est fait par la base (règles RLS et
-- déclencheur sur la configuration), pas seulement par l'écran.
-- Généré par tools/verrou_sql.py.

-- Correctif : registres du module SSRTE, ombrage et géolocalisation (projet de norme RA cacao v0.2,
-- en ligne depuis le 21/12/2026) absents de la liste autorisée de ra_docs.
alter table public.ra_docs drop constraint ra_docs_collection_check;
alter table public.ra_docs add constraint ra_docs_collection_check check (collection = any ({arr(RA_OLD_COLS + RA_NEW_COLS)}));
{family('ra', RA, RA_LIBRES)}
{family('palm', PALM, PALM_LIBRES)}
{family('iso', ISO, ISO_LIBRES)}
"""
OUT.write_text(sql, encoding='utf-8')
print(OUT.relative_to(ROOT), len(sql), 'caractères')
print('ISO :', json.dumps({k: v for k, v in codes.items()}, ensure_ascii=False))

# ---------------------------------------------------------------------------
# Migration 2 (22/12/2026, après-midi) : Diagnostic et Audit blanc réservés à
# l'administrateur pour la saisie ; leurs rapports restent visibles par tous.
# ---------------------------------------------------------------------------
OUT2 = ROOT / 'supabase/migrations/20261222140000_verrou_diagnostic_audit_blanc.sql'

def famille2(f, ajouts, maj, champs=None):
    rows = ",\n  ".join(f"({q(m)}, {q(l)}, {arr(c)}, {arr(lc)}, true, {o})" for m, l, c, lc, o in ajouts)
    upd = "\n".join(f"update public.{f}_modules set libelle = {q(l)}, collections_lecture = {arr(lc)}, rapport = true where module = {q(m)};" for m, l, lc in maj)
    s = f"""
-- ----- famille {f}_* -----
alter table public.{f}_modules add column collections_lecture text[] not null default '{{}}';
alter table public.{f}_modules add column rapport boolean not null default false;
comment on column public.{f}_modules.collections_lecture is 'Registres de ce module que tout membre du groupe peut lire (rapports) ; l''écriture reste réservée.';
comment on column public.{f}_modules.rapport is 'Vrai si la page montre un rapport en lecture seule aux membres sans accès.';
{"insert into public." + f + "_modules(module, libelle, collections, collections_lecture, rapport, ordre) values" + chr(10) + "  " + rows + ";" if ajouts else ""}
{upd}

-- lecture : registre libre, ou accès au module, ou rapport lisible par tous les membres
create or replace function public.{f}_peut_lire(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.{f}_peut_collection(g, c)
      or (public.{f}_role(g) is not null and exists (select 1 from public.{f}_modules mo where c = any(mo.collections_lecture))) $$;
revoke execute on function public.{f}_peut_lire(uuid, text) from public, anon;
grant execute on function public.{f}_peut_lire(uuid, text) to authenticated;
drop policy if exists {f}_docs_lecture on public.{f}_docs;
create policy {f}_docs_lecture on public.{f}_docs for select to authenticated using (public.{f}_peut_lire(group_id, collection));

drop function if exists public.{f}_mes_modules(uuid);
create function public.{f}_mes_modules(p_group uuid)
returns table(module text, libelle text, collections text[], autorise boolean, ordre int, rapport boolean)
language sql stable security definer set search_path to '' as $$
  select mo.module, mo.libelle, mo.collections, public.{f}_peut(p_group, mo.module), mo.ordre, mo.rapport
  from public.{f}_modules mo where public.{f}_role(p_group) is not null order by mo.ordre $$;
revoke execute on function public.{f}_mes_modules(uuid) from public, anon;
grant execute on function public.{f}_mes_modules(uuid) to authenticated;
"""
    if champs:
        lignes = ", ".join(f"({q(c)}, {q(k)}, {q(m)})" for c, k, m in champs)
        s += f"""
-- champs protégés dans un registre ouvert (ex. la note de diagnostic dans la matrice ISO)
create table public.{f}_champs_gardes (collection text not null, cle text not null, module text not null references public.{f}_modules(module) on delete cascade, primary key (collection, cle));
alter table public.{f}_champs_gardes enable row level security;
create policy {f}_champs_gardes_lecture on public.{f}_champs_gardes for select to authenticated using (true);
revoke all on public.{f}_champs_gardes from public, anon, authenticated;
grant select on public.{f}_champs_gardes to authenticated;
insert into public.{f}_champs_gardes(collection, cle, module) values {lignes};
create or replace function public.{f}_champs_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare r record; vieux jsonb;
begin
  if (select auth.uid()) is null or public.{f}_role(new.group_id) = 'admin' then return new; end if;
  if not exists (select 1 from public.{f}_champs_gardes c where c.collection = new.collection) then return new; end if;
  if tg_op = 'UPDATE' then vieux := old.data;
  else select d.data into vieux from public.{f}_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id;
       vieux := coalesce(vieux, '{{}}'::jsonb);
  end if;
  for r in select c.cle, c.module, mo.libelle from public.{f}_champs_gardes c join public.{f}_modules mo on mo.module = c.module where c.collection = new.collection loop
    if (new.data -> r.cle) is distinct from (vieux -> r.cle) and not public.{f}_peut(new.group_id, r.module) then
      raise exception 'Module réservé à l''administrateur : %', r.libelle using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.{f}_champs_garde() from public, anon, authenticated;
create trigger {f}_docs_champs_garde before insert or update on public.{f}_docs for each row execute function public.{f}_champs_garde();
"""
    return s

sql2 = f"""-- GEC-CI Pro : Diagnostic et Audit blanc réservés à l'administrateur pour la saisie (22/12/2026)
-- Demande d'Emmanuel : verrouiller aussi l'audit blanc et le diagnostic, en laissant visibles les rapports.
-- Rainforest Alliance, Fairtrade et Hévéa : le rapport de diagnostic est publié dans rapport_diag (lisible par tous
-- les membres) ; les audits restent lisibles par tous les membres mais seuls l'administrateur et les personnes
-- à qui il ouvre le module les saisissent. ISO : la note de diagnostic de la matrice et le diagnostic express sont réservés.
-- Généré par tools/verrou_sql.py.

alter table public.ra_docs drop constraint ra_docs_collection_check;
alter table public.ra_docs add constraint ra_docs_collection_check check (collection = any ({arr(RA_OLD_COLS + RA_NEW_COLS + ['rapport_diag'])}));
{famille2('ra', [('diagnostic', 'Diagnostic client', ['diag', 'rapport_diag'], ['rapport_diag'], 19)], [('audits', 'Audits interne et blanc', ['audits'])])}
{famille2('palm', [('diagnostic', 'Diagnostic client (Hévéa)', ['diag', 'rapport_diag'], ['rapport_diag'], 8)], [('audits', 'Audits interne et blanc (Hévéa)', ['audits'])])}
{famille2('iso', [('diag', 'Diagnostic initial', ['diag'], [], 7)], [], champs=[('matrice', 'diag', 'diag')])}
"""
OUT2.write_text(sql2, encoding='utf-8')
print(OUT2.relative_to(ROOT), len(sql2), 'caractères')
