-- GEC-CI Pro : verrou des modules sensibles (décembre 2026)
-- Chaque plateforme garde ses rôles par groupe (administrateur, éditeur, lecteur).
-- Les modules listés dans <famille>_modules sont réservés à l'administrateur du groupe ;
-- lui seul donne ou retire l'accès à une personne (<famille>_acces_donner), et chaque
-- changement est inscrit au journal. Le contrôle est fait par la base (règles RLS et
-- déclencheur sur la configuration), pas seulement par l'écran.
-- Généré par tools/verrou_sql.py.

-- Correctif : registres du module SSRTE, ombrage et géolocalisation (projet de norme RA cacao v0.2,
-- en ligne depuis le 21/12/2026) absents de la liste autorisée de ra_docs.
alter table public.ra_docs drop constraint ra_docs_collection_check;
alter table public.ra_docs add constraint ra_docs_collection_check check (collection = any (array['config', 'producteurs', 'parcelles', 'achats', 'lots', 'ventes', 'inspections', 'nc', 'audits', 'formations', 'plaintes', 'cas', 'primes', 'couts', 'prospects', 'diag', 'exig', 'docs', 'risques', 'ac', 'preuves', 'contrat', 'factures', 'echanges', 'juridique', 'transmissions', 'satisf', 'reclient', 'concurrents', 'ethique', 'ft_preuves', 'ft_ventes', 'ft_pdf', 'ft_ag', 'ft_exploitants', 'clmrs_eval', 'clmrs_menages', 'clmrs_visites', 'clmrs_suivi', 'clmrs_personnel', 'clmrs_acteurs', 'ombrage_inv']::text[]));

-- =====================================================================
-- Famille ra_*
-- =====================================================================
create table public.ra_modules (
  module text primary key,
  libelle text not null,
  collections text[] not null default '{}',
  config_cles text[] not null default '{}',
  garde_journal boolean not null default false,
  ordre int not null default 0
);
comment on table public.ra_modules is 'Modules sensibles verrouillés : seul l''administrateur du groupe y accède, ou la personne à qui il a donné l''accès (ra_module_access).';
create table public.ra_config_libres (cle text primary key);
comment on table public.ra_config_libres is 'Clés de la configuration du groupe que les éditeurs peuvent modifier sans accès au module Paramètres.';
create table public.ra_module_access (
  group_id uuid not null references public.ra_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null references public.ra_modules(module) on delete cascade,
  accorde_par uuid references auth.users(id) on delete set null,
  accorde_le timestamptz not null default now(),
  primary key (group_id, user_id, module)
);
create index ra_module_access_user_idx on public.ra_module_access(user_id);
insert into public.ra_modules(module, libelle, collections, config_cles, garde_journal, ordre) values
  ('parametres', 'Paramètres', '{}'::text[], '{}'::text[], false, 1),
  ('sasparam', 'Paramètres du projet de norme RA cacao v0.2', '{}'::text[], array['sas02']::text[], false, 2),
  ('equipe', 'Équipe et journal', array['_acces']::text[], '{}'::text[], true, 3),
  ('contrat', 'Contrat, jalons et paiements', array['contrat', 'factures']::text[], '{}'::text[], false, 4),
  ('prime', 'Prime et versements', array['primes']::text[], '{}'::text[], false, 5),
  ('ftargent', 'Fairtrade · prime et différentiel', array['ft_ventes']::text[], '{}'::text[], false, 6),
  ('couts', 'Coûts et revenu', array['couts']::text[], '{}'::text[], false, 7),
  ('offre', 'Offre et calcul du prix', array['prospects']::text[], '{}'::text[], false, 8),
  ('prospection', 'Prospection', array['prospects']::text[], '{}'::text[], false, 9),
  ('client', 'Relation client', array['satisf', 'reclient']::text[], '{}'::text[], false, 10),
  ('portefeuille', 'Portefeuille et zones', array['concurrents']::text[], '{}'::text[], false, 11),
  ('admin', 'Administratif et juridique', array['juridique', 'ethique', 'echanges']::text[], array['forme', 'zone', 'profil', 'intensite', 'gerant', 'telGerant', 'pca', 'rsi', 'immat', 'agrement', 'delegation']::text[], false, 12),
  ('gecci', 'Cabinet GEC-CI', '{}'::text[], '{}'::text[], false, 13),
  ('cas', 'Évaluer et traiter (cas de travail des enfants)', array['cas']::text[], '{}'::text[], false, 14),
  ('ssrtecas', 'SSRTE · suivi des cas', array['clmrs_suivi']::text[], '{}'::text[], false, 15),
  ('plaintes', 'Réclamations', array['plaintes']::text[], '{}'::text[], false, 16),
  ('risques', 'Risques et fraudes', array['risques']::text[], '{}'::text[], false, 17),
  ('audits', 'Audits interne et blanc', array['audits']::text[], '{}'::text[], false, 18);
insert into public.ra_config_libres(cle) values ('comptages'), ('premierAuditFait'), ('_maj'), ('_par');

alter table public.ra_modules enable row level security;
alter table public.ra_config_libres enable row level security;
alter table public.ra_module_access enable row level security;
create policy ra_modules_lecture on public.ra_modules for select to authenticated using (true);
create policy ra_config_libres_lecture on public.ra_config_libres for select to authenticated using (true);
create policy ra_module_access_lecture on public.ra_module_access for select to authenticated
  using (user_id = (select auth.uid()) or public.ra_role(group_id) = 'admin');
revoke all on public.ra_modules, public.ra_config_libres, public.ra_module_access from public, anon, authenticated;
grant select on public.ra_modules, public.ra_config_libres, public.ra_module_access to authenticated;

-- accès à un module : administrateur actif = tout ; module non verrouillé = tout membre actif ; sinon accès donné
create or replace function public.ra_peut(g uuid, m text) returns boolean
language sql stable security definer set search_path to '' as $$
  select case
    when public.ra_role(g) is null then false
    when public.ra_role(g) = 'admin' then true
    when not exists (select 1 from public.ra_modules mo where mo.module = m) then true
    else exists (select 1 from public.ra_module_access a where a.group_id = g and a.user_id = (select auth.uid()) and a.module = m)
  end $$;

-- accès à un registre (collection) : libre s'il n'appartient à aucun module verrouillé, sinon accès à l'un de ses modules
create or replace function public.ra_peut_collection(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select case
    when public.ra_role(g) is null then false
    when public.ra_role(g) = 'admin' then true
    when not exists (select 1 from public.ra_modules mo where c = any(mo.collections)) then true
    else exists (select 1 from public.ra_modules mo join public.ra_module_access a on a.module = mo.module
                 where c = any(mo.collections) and a.group_id = g and a.user_id = (select auth.uid()))
  end $$;

-- journal : il faut l'accès au module qui garde le journal, et au registre concerné
create or replace function public.ra_peut_journal(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.ra_peut_collection(g, coalesce(c, ''))
     and not exists (select 1 from public.ra_modules mo where mo.garde_journal and not public.ra_peut(g, mo.module)) $$;

-- configuration du groupe : chaque clé modifiée doit être libre ou relever d'un module auquel la personne a accès
create or replace function public.ra_config_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare k text; mods text[]; ok boolean; vieux jsonb;
begin
  if new.collection <> 'config' or (select auth.uid()) is null then return new; end if;
  if public.ra_role(new.group_id) = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then vieux := old.data;
  else -- un upsert passe d'abord par l'insertion : on compare à la ligne existante
    select d.data into vieux from public.ra_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id;
    vieux := coalesce(vieux, '{}'::jsonb);
  end if;
  for k in select x from (select jsonb_object_keys(new.data) x union select jsonb_object_keys(vieux)) t loop
    if (new.data -> k) is not distinct from (vieux -> k) then continue; end if;
    if exists (select 1 from public.ra_config_libres l where l.cle = k) then continue; end if;
    select array_agg(mo.module) into mods from public.ra_modules mo where k = any(mo.config_cles);
    if mods is null then mods := array['parametres']; end if;
    select bool_or(public.ra_peut(new.group_id, m)) into ok from unnest(mods) m;
    if not coalesce(ok, false) then
      raise exception 'Module réservé à l''administrateur : %', (select string_agg(mo.libelle, ', ') from public.ra_modules mo where mo.module = any(mods))
        using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
create trigger ra_docs_config_garde before insert or update on public.ra_docs for each row execute function public.ra_config_garde();

-- règles des registres et du journal : le verrou s'ajoute aux règles existantes
drop policy if exists "membres lisent les registres" on public.ra_docs;
drop policy if exists "editeurs creent" on public.ra_docs;
drop policy if exists "editeurs modifient" on public.ra_docs;
drop policy if exists "membres lisent le journal" on public.ra_journal;
create policy ra_docs_lecture on public.ra_docs for select to authenticated
  using (public.ra_peut_collection(group_id, collection));
create policy ra_docs_creation on public.ra_docs for insert to authenticated
  with check (public.ra_role(group_id) in ('admin', 'editeur') and public.ra_peut_collection(group_id, collection));
create policy ra_docs_modification on public.ra_docs for update to authenticated
  using (public.ra_role(group_id) in ('admin', 'editeur') and public.ra_peut_collection(group_id, collection))
  with check (public.ra_role(group_id) in ('admin', 'editeur') and public.ra_peut_collection(group_id, collection));
create policy ra_journal_lecture on public.ra_journal for select to authenticated
  using (public.ra_peut_journal(group_id, collection));

-- ce que la personne connectée peut ouvrir
create or replace function public.ra_mes_modules(p_group uuid)
returns table(module text, libelle text, collections text[], autorise boolean, ordre int)
language sql stable security definer set search_path to '' as $$
  select mo.module, mo.libelle, mo.collections, public.ra_peut(p_group, mo.module), mo.ordre
  from public.ra_modules mo where public.ra_role(p_group) is not null order by mo.ordre $$;

-- tableau des accès (administrateur seulement)
create or replace function public.ra_acces_liste(p_group uuid)
returns table(user_id uuid, email text, role text, actif boolean, module text, accorde boolean, accorde_le timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if public.ra_role(p_group) is distinct from 'admin' then raise exception 'Réservé à l''administrateur du groupe' using errcode = '42501'; end if;
  return query
    select m.user_id, m.email, m.role, m.actif, mo.module, (a.user_id is not null or m.role = 'admin'), a.accorde_le
    from public.ra_members m cross join public.ra_modules mo
    left join public.ra_module_access a on a.group_id = m.group_id and a.user_id = m.user_id and a.module = mo.module
    where m.group_id = p_group order by m.email, mo.ordre;
end $$;

-- donner ou retirer l'accès à un module (administrateur seulement, inscrit au journal)
create or replace function public.ra_acces_donner(p_group uuid, p_user uuid, p_module text, p_accorde boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare em text; lib text;
begin
  if public.ra_role(p_group) is distinct from 'admin' then raise exception 'Réservé à l''administrateur du groupe' using errcode = '42501'; end if;
  select mo.libelle into lib from public.ra_modules mo where mo.module = p_module;
  if lib is null then raise exception 'Module inconnu ou non verrouillé : %', p_module; end if;
  select m.email into em from public.ra_members m where m.group_id = p_group and m.user_id = p_user;
  if em is null then raise exception 'Cette personne n''est pas membre du groupe'; end if;
  if p_accorde then
    insert into public.ra_module_access(group_id, user_id, module, accorde_par) values (p_group, p_user, p_module, (select auth.uid()))
      on conflict (group_id, user_id, module) do nothing;
    if not found then return; end if;
  else
    delete from public.ra_module_access a where a.group_id = p_group and a.user_id = p_user and a.module = p_module;
    if not found then return; end if;
  end if;
  insert into public.ra_journal(group_id, collection, doc_id, action, new_data, user_id)
    values (p_group, '_acces', p_module, case when p_accorde then 'accès accordé' else 'accès retiré' end,
            jsonb_build_object('module', p_module, 'libelle', lib, 'personne', em), (select auth.uid()));
end $$;

revoke execute on function public.ra_peut(uuid, text), public.ra_peut_collection(uuid, text), public.ra_peut_journal(uuid, text),
  public.ra_config_garde(), public.ra_mes_modules(uuid), public.ra_acces_liste(uuid), public.ra_acces_donner(uuid, uuid, text, boolean) from public, anon;
revoke execute on function public.ra_config_garde() from authenticated;
grant execute on function public.ra_peut(uuid, text), public.ra_peut_collection(uuid, text), public.ra_peut_journal(uuid, text),
  public.ra_mes_modules(uuid), public.ra_acces_liste(uuid), public.ra_acces_donner(uuid, uuid, text, boolean) to authenticated;


-- =====================================================================
-- Famille palm_*
-- =====================================================================
create table public.palm_modules (
  module text primary key,
  libelle text not null,
  collections text[] not null default '{}',
  config_cles text[] not null default '{}',
  garde_journal boolean not null default false,
  ordre int not null default 0
);
comment on table public.palm_modules is 'Modules sensibles verrouillés : seul l''administrateur du groupe y accède, ou la personne à qui il a donné l''accès (palm_module_access).';
create table public.palm_config_libres (cle text primary key);
comment on table public.palm_config_libres is 'Clés de la configuration du groupe que les éditeurs peuvent modifier sans accès au module Paramètres.';
create table public.palm_module_access (
  group_id uuid not null references public.palm_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null references public.palm_modules(module) on delete cascade,
  accorde_par uuid references auth.users(id) on delete set null,
  accorde_le timestamptz not null default now(),
  primary key (group_id, user_id, module)
);
create index palm_module_access_user_idx on public.palm_module_access(user_id);
insert into public.palm_modules(module, libelle, collections, config_cles, garde_journal, ordre) values
  ('parametres', 'Paramètres', '{}'::text[], '{}'::text[], false, 1),
  ('equipe', 'Équipe et journal', array['_acces']::text[], '{}'::text[], true, 2),
  ('offre', 'Offre et budget / calcul du prix', '{}'::text[], '{}'::text[], false, 3),
  ('gecci', 'Cabinet GEC-CI', '{}'::text[], '{}'::text[], false, 4),
  ('plaintes', 'Plaintes et réclamations', array['plaintes']::text[], '{}'::text[], false, 5),
  ('risques', 'Risques et fraudes', array['risques']::text[], '{}'::text[], false, 6),
  ('audits', 'Audits interne et blanc (Hévéa)', array['audits']::text[], '{}'::text[], false, 7);
insert into public.palm_config_libres(cle) values ('_maj'), ('_par');

alter table public.palm_modules enable row level security;
alter table public.palm_config_libres enable row level security;
alter table public.palm_module_access enable row level security;
create policy palm_modules_lecture on public.palm_modules for select to authenticated using (true);
create policy palm_config_libres_lecture on public.palm_config_libres for select to authenticated using (true);
create policy palm_module_access_lecture on public.palm_module_access for select to authenticated
  using (user_id = (select auth.uid()) or public.palm_role(group_id) = 'admin');
revoke all on public.palm_modules, public.palm_config_libres, public.palm_module_access from public, anon, authenticated;
grant select on public.palm_modules, public.palm_config_libres, public.palm_module_access to authenticated;

-- accès à un module : administrateur actif = tout ; module non verrouillé = tout membre actif ; sinon accès donné
create or replace function public.palm_peut(g uuid, m text) returns boolean
language sql stable security definer set search_path to '' as $$
  select case
    when public.palm_role(g) is null then false
    when public.palm_role(g) = 'admin' then true
    when not exists (select 1 from public.palm_modules mo where mo.module = m) then true
    else exists (select 1 from public.palm_module_access a where a.group_id = g and a.user_id = (select auth.uid()) and a.module = m)
  end $$;

-- accès à un registre (collection) : libre s'il n'appartient à aucun module verrouillé, sinon accès à l'un de ses modules
create or replace function public.palm_peut_collection(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select case
    when public.palm_role(g) is null then false
    when public.palm_role(g) = 'admin' then true
    when not exists (select 1 from public.palm_modules mo where c = any(mo.collections)) then true
    else exists (select 1 from public.palm_modules mo join public.palm_module_access a on a.module = mo.module
                 where c = any(mo.collections) and a.group_id = g and a.user_id = (select auth.uid()))
  end $$;

-- journal : il faut l'accès au module qui garde le journal, et au registre concerné
create or replace function public.palm_peut_journal(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.palm_peut_collection(g, coalesce(c, ''))
     and not exists (select 1 from public.palm_modules mo where mo.garde_journal and not public.palm_peut(g, mo.module)) $$;

-- configuration du groupe : chaque clé modifiée doit être libre ou relever d'un module auquel la personne a accès
create or replace function public.palm_config_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare k text; mods text[]; ok boolean; vieux jsonb;
begin
  if new.collection <> 'config' or (select auth.uid()) is null then return new; end if;
  if public.palm_role(new.group_id) = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then vieux := old.data;
  else -- un upsert passe d'abord par l'insertion : on compare à la ligne existante
    select d.data into vieux from public.palm_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id;
    vieux := coalesce(vieux, '{}'::jsonb);
  end if;
  for k in select x from (select jsonb_object_keys(new.data) x union select jsonb_object_keys(vieux)) t loop
    if (new.data -> k) is not distinct from (vieux -> k) then continue; end if;
    if exists (select 1 from public.palm_config_libres l where l.cle = k) then continue; end if;
    select array_agg(mo.module) into mods from public.palm_modules mo where k = any(mo.config_cles);
    if mods is null then mods := array['parametres']; end if;
    select bool_or(public.palm_peut(new.group_id, m)) into ok from unnest(mods) m;
    if not coalesce(ok, false) then
      raise exception 'Module réservé à l''administrateur : %', (select string_agg(mo.libelle, ', ') from public.palm_modules mo where mo.module = any(mods))
        using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
create trigger palm_docs_config_garde before insert or update on public.palm_docs for each row execute function public.palm_config_garde();

-- règles des registres et du journal : le verrou s'ajoute aux règles existantes
drop policy if exists palm_docs_read on public.palm_docs;
drop policy if exists palm_docs_insert on public.palm_docs;
drop policy if exists palm_docs_update on public.palm_docs;
drop policy if exists palm_journal_read on public.palm_journal;
create policy palm_docs_lecture on public.palm_docs for select to authenticated
  using (public.palm_peut_collection(group_id, collection));
create policy palm_docs_creation on public.palm_docs for insert to authenticated
  with check (public.palm_role(group_id) in ('admin', 'editeur') and public.palm_peut_collection(group_id, collection));
create policy palm_docs_modification on public.palm_docs for update to authenticated
  using (public.palm_role(group_id) in ('admin', 'editeur') and public.palm_peut_collection(group_id, collection))
  with check (public.palm_role(group_id) in ('admin', 'editeur') and public.palm_peut_collection(group_id, collection));
create policy palm_journal_lecture on public.palm_journal for select to authenticated
  using (public.palm_peut_journal(group_id, collection));

-- ce que la personne connectée peut ouvrir
create or replace function public.palm_mes_modules(p_group uuid)
returns table(module text, libelle text, collections text[], autorise boolean, ordre int)
language sql stable security definer set search_path to '' as $$
  select mo.module, mo.libelle, mo.collections, public.palm_peut(p_group, mo.module), mo.ordre
  from public.palm_modules mo where public.palm_role(p_group) is not null order by mo.ordre $$;

-- tableau des accès (administrateur seulement)
create or replace function public.palm_acces_liste(p_group uuid)
returns table(user_id uuid, email text, role text, actif boolean, module text, accorde boolean, accorde_le timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if public.palm_role(p_group) is distinct from 'admin' then raise exception 'Réservé à l''administrateur du groupe' using errcode = '42501'; end if;
  return query
    select m.user_id, m.email, m.role, m.actif, mo.module, (a.user_id is not null or m.role = 'admin'), a.accorde_le
    from public.palm_members m cross join public.palm_modules mo
    left join public.palm_module_access a on a.group_id = m.group_id and a.user_id = m.user_id and a.module = mo.module
    where m.group_id = p_group order by m.email, mo.ordre;
end $$;

-- donner ou retirer l'accès à un module (administrateur seulement, inscrit au journal)
create or replace function public.palm_acces_donner(p_group uuid, p_user uuid, p_module text, p_accorde boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare em text; lib text;
begin
  if public.palm_role(p_group) is distinct from 'admin' then raise exception 'Réservé à l''administrateur du groupe' using errcode = '42501'; end if;
  select mo.libelle into lib from public.palm_modules mo where mo.module = p_module;
  if lib is null then raise exception 'Module inconnu ou non verrouillé : %', p_module; end if;
  select m.email into em from public.palm_members m where m.group_id = p_group and m.user_id = p_user;
  if em is null then raise exception 'Cette personne n''est pas membre du groupe'; end if;
  if p_accorde then
    insert into public.palm_module_access(group_id, user_id, module, accorde_par) values (p_group, p_user, p_module, (select auth.uid()))
      on conflict (group_id, user_id, module) do nothing;
    if not found then return; end if;
  else
    delete from public.palm_module_access a where a.group_id = p_group and a.user_id = p_user and a.module = p_module;
    if not found then return; end if;
  end if;
  insert into public.palm_journal(group_id, collection, doc_id, action, new_data, user_id)
    values (p_group, '_acces', p_module, case when p_accorde then 'accès accordé' else 'accès retiré' end,
            jsonb_build_object('module', p_module, 'libelle', lib, 'personne', em), (select auth.uid()));
end $$;

revoke execute on function public.palm_peut(uuid, text), public.palm_peut_collection(uuid, text), public.palm_peut_journal(uuid, text),
  public.palm_config_garde(), public.palm_mes_modules(uuid), public.palm_acces_liste(uuid), public.palm_acces_donner(uuid, uuid, text, boolean) from public, anon;
revoke execute on function public.palm_config_garde() from authenticated;
grant execute on function public.palm_peut(uuid, text), public.palm_peut_collection(uuid, text), public.palm_peut_journal(uuid, text),
  public.palm_mes_modules(uuid), public.palm_acces_liste(uuid), public.palm_acces_donner(uuid, uuid, text, boolean) to authenticated;


-- =====================================================================
-- Famille iso_*
-- =====================================================================
create table public.iso_modules (
  module text primary key,
  libelle text not null,
  collections text[] not null default '{}',
  config_cles text[] not null default '{}',
  garde_journal boolean not null default false,
  ordre int not null default 0
);
comment on table public.iso_modules is 'Modules sensibles verrouillés : seul l''administrateur du groupe y accède, ou la personne à qui il a donné l''accès (iso_module_access).';
create table public.iso_config_libres (cle text primary key);
comment on table public.iso_config_libres is 'Clés de la configuration du groupe que les éditeurs peuvent modifier sans accès au module Paramètres.';
create table public.iso_module_access (
  group_id uuid not null references public.iso_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null references public.iso_modules(module) on delete cascade,
  accorde_par uuid references auth.users(id) on delete set null,
  accorde_le timestamptz not null default now(),
  primary key (group_id, user_id, module)
);
create index iso_module_access_user_idx on public.iso_module_access(user_id);
insert into public.iso_modules(module, libelle, collections, config_cles, garde_journal, ordre) values
  ('parametres', 'Paramètres', '{}'::text[], '{}'::text[], false, 1),
  ('equipe', 'Équipe et journal', array['_acces']::text[], '{}'::text[], true, 2),
  ('reg_audit', 'Audits internes (programme, check-lists, rapports, constats)', array['reg_CHK-Q-01', 'reg_PLAN-E-04', 'reg_PLAN-H-03', 'reg_PLAN-Q-03', 'reg_PLAN-S-04', 'reg_RAP-E-01', 'reg_RAP-H-01', 'reg_RAP-Q-01', 'reg_RAP-S-01', 'reg_REG-E-17', 'reg_REG-Q-16']::text[], '{}'::text[], false, 3),
  ('reg_revue', 'Revue de direction', array['reg_RAP-E-02', 'reg_RAP-H-02', 'reg_RAP-Q-02', 'reg_RAP-S-02']::text[], '{}'::text[], false, 4),
  ('reg_ethique', 'Signalements éthiques', array['reg_FOR-Q-09', 'reg_REG-Q-18']::text[], '{}'::text[], false, 5),
  ('reg_donnees', 'Traitements de données personnelles', array['reg_REG-Q-19']::text[], '{}'::text[], false, 6);
insert into public.iso_config_libres(cle) values ('_maj'), ('_par');

alter table public.iso_modules enable row level security;
alter table public.iso_config_libres enable row level security;
alter table public.iso_module_access enable row level security;
create policy iso_modules_lecture on public.iso_modules for select to authenticated using (true);
create policy iso_config_libres_lecture on public.iso_config_libres for select to authenticated using (true);
create policy iso_module_access_lecture on public.iso_module_access for select to authenticated
  using (user_id = (select auth.uid()) or public.iso_role(group_id) = 'admin');
revoke all on public.iso_modules, public.iso_config_libres, public.iso_module_access from public, anon, authenticated;
grant select on public.iso_modules, public.iso_config_libres, public.iso_module_access to authenticated;

-- accès à un module : administrateur actif = tout ; module non verrouillé = tout membre actif ; sinon accès donné
create or replace function public.iso_peut(g uuid, m text) returns boolean
language sql stable security definer set search_path to '' as $$
  select case
    when public.iso_role(g) is null then false
    when public.iso_role(g) = 'admin' then true
    when not exists (select 1 from public.iso_modules mo where mo.module = m) then true
    else exists (select 1 from public.iso_module_access a where a.group_id = g and a.user_id = (select auth.uid()) and a.module = m)
  end $$;

-- accès à un registre (collection) : libre s'il n'appartient à aucun module verrouillé, sinon accès à l'un de ses modules
create or replace function public.iso_peut_collection(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select case
    when public.iso_role(g) is null then false
    when public.iso_role(g) = 'admin' then true
    when not exists (select 1 from public.iso_modules mo where c = any(mo.collections)) then true
    else exists (select 1 from public.iso_modules mo join public.iso_module_access a on a.module = mo.module
                 where c = any(mo.collections) and a.group_id = g and a.user_id = (select auth.uid()))
  end $$;

-- journal : il faut l'accès au module qui garde le journal, et au registre concerné
create or replace function public.iso_peut_journal(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.iso_peut_collection(g, coalesce(c, ''))
     and not exists (select 1 from public.iso_modules mo where mo.garde_journal and not public.iso_peut(g, mo.module)) $$;

-- configuration du groupe : chaque clé modifiée doit être libre ou relever d'un module auquel la personne a accès
create or replace function public.iso_config_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare k text; mods text[]; ok boolean; vieux jsonb;
begin
  if new.collection <> 'config' or (select auth.uid()) is null then return new; end if;
  if public.iso_role(new.group_id) = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then vieux := old.data;
  else -- un upsert passe d'abord par l'insertion : on compare à la ligne existante
    select d.data into vieux from public.iso_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id;
    vieux := coalesce(vieux, '{}'::jsonb);
  end if;
  for k in select x from (select jsonb_object_keys(new.data) x union select jsonb_object_keys(vieux)) t loop
    if (new.data -> k) is not distinct from (vieux -> k) then continue; end if;
    if exists (select 1 from public.iso_config_libres l where l.cle = k) then continue; end if;
    select array_agg(mo.module) into mods from public.iso_modules mo where k = any(mo.config_cles);
    if mods is null then mods := array['parametres']; end if;
    select bool_or(public.iso_peut(new.group_id, m)) into ok from unnest(mods) m;
    if not coalesce(ok, false) then
      raise exception 'Module réservé à l''administrateur : %', (select string_agg(mo.libelle, ', ') from public.iso_modules mo where mo.module = any(mods))
        using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
create trigger iso_docs_config_garde before insert or update on public.iso_docs for each row execute function public.iso_config_garde();

-- règles des registres et du journal : le verrou s'ajoute aux règles existantes
drop policy if exists iso_docs_read on public.iso_docs;
drop policy if exists iso_docs_insert on public.iso_docs;
drop policy if exists iso_docs_update on public.iso_docs;
drop policy if exists iso_journal_read on public.iso_journal;
create policy iso_docs_lecture on public.iso_docs for select to authenticated
  using (public.iso_peut_collection(group_id, collection));
create policy iso_docs_creation on public.iso_docs for insert to authenticated
  with check (public.iso_role(group_id) in ('admin', 'editeur') and public.iso_peut_collection(group_id, collection));
create policy iso_docs_modification on public.iso_docs for update to authenticated
  using (public.iso_role(group_id) in ('admin', 'editeur') and public.iso_peut_collection(group_id, collection))
  with check (public.iso_role(group_id) in ('admin', 'editeur') and public.iso_peut_collection(group_id, collection));
create policy iso_journal_lecture on public.iso_journal for select to authenticated
  using (public.iso_peut_journal(group_id, collection));

-- ce que la personne connectée peut ouvrir
create or replace function public.iso_mes_modules(p_group uuid)
returns table(module text, libelle text, collections text[], autorise boolean, ordre int)
language sql stable security definer set search_path to '' as $$
  select mo.module, mo.libelle, mo.collections, public.iso_peut(p_group, mo.module), mo.ordre
  from public.iso_modules mo where public.iso_role(p_group) is not null order by mo.ordre $$;

-- tableau des accès (administrateur seulement)
create or replace function public.iso_acces_liste(p_group uuid)
returns table(user_id uuid, email text, role text, actif boolean, module text, accorde boolean, accorde_le timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if public.iso_role(p_group) is distinct from 'admin' then raise exception 'Réservé à l''administrateur du groupe' using errcode = '42501'; end if;
  return query
    select m.user_id, m.email, m.role, m.actif, mo.module, (a.user_id is not null or m.role = 'admin'), a.accorde_le
    from public.iso_members m cross join public.iso_modules mo
    left join public.iso_module_access a on a.group_id = m.group_id and a.user_id = m.user_id and a.module = mo.module
    where m.group_id = p_group order by m.email, mo.ordre;
end $$;

-- donner ou retirer l'accès à un module (administrateur seulement, inscrit au journal)
create or replace function public.iso_acces_donner(p_group uuid, p_user uuid, p_module text, p_accorde boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare em text; lib text;
begin
  if public.iso_role(p_group) is distinct from 'admin' then raise exception 'Réservé à l''administrateur du groupe' using errcode = '42501'; end if;
  select mo.libelle into lib from public.iso_modules mo where mo.module = p_module;
  if lib is null then raise exception 'Module inconnu ou non verrouillé : %', p_module; end if;
  select m.email into em from public.iso_members m where m.group_id = p_group and m.user_id = p_user;
  if em is null then raise exception 'Cette personne n''est pas membre du groupe'; end if;
  if p_accorde then
    insert into public.iso_module_access(group_id, user_id, module, accorde_par) values (p_group, p_user, p_module, (select auth.uid()))
      on conflict (group_id, user_id, module) do nothing;
    if not found then return; end if;
  else
    delete from public.iso_module_access a where a.group_id = p_group and a.user_id = p_user and a.module = p_module;
    if not found then return; end if;
  end if;
  insert into public.iso_journal(group_id, collection, doc_id, action, new_data, user_id)
    values (p_group, '_acces', p_module, case when p_accorde then 'accès accordé' else 'accès retiré' end,
            jsonb_build_object('module', p_module, 'libelle', lib, 'personne', em), (select auth.uid()));
end $$;

revoke execute on function public.iso_peut(uuid, text), public.iso_peut_collection(uuid, text), public.iso_peut_journal(uuid, text),
  public.iso_config_garde(), public.iso_mes_modules(uuid), public.iso_acces_liste(uuid), public.iso_acces_donner(uuid, uuid, text, boolean) from public, anon;
revoke execute on function public.iso_config_garde() from authenticated;
grant execute on function public.iso_peut(uuid, text), public.iso_peut_collection(uuid, text), public.iso_peut_journal(uuid, text),
  public.iso_mes_modules(uuid), public.iso_acces_liste(uuid), public.iso_acces_donner(uuid, uuid, text, boolean) to authenticated;

