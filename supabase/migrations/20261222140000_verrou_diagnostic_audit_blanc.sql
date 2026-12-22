-- GEC-CI Pro : Diagnostic et Audit blanc réservés à l'administrateur pour la saisie (22/12/2026)
-- Demande d'Emmanuel : verrouiller aussi l'audit blanc et le diagnostic, en laissant visibles les rapports.
-- Rainforest Alliance, Fairtrade et Hévéa : le rapport de diagnostic est publié dans rapport_diag (lisible par tous
-- les membres) ; les audits restent lisibles par tous les membres mais seuls l'administrateur et les personnes
-- à qui il ouvre le module les saisissent. ISO : la note de diagnostic de la matrice et le diagnostic express sont réservés.
-- Généré par tools/verrou_sql.py.

alter table public.ra_docs drop constraint ra_docs_collection_check;
alter table public.ra_docs add constraint ra_docs_collection_check check (collection = any (array['config', 'producteurs', 'parcelles', 'achats', 'lots', 'ventes', 'inspections', 'nc', 'audits', 'formations', 'plaintes', 'cas', 'primes', 'couts', 'prospects', 'diag', 'exig', 'docs', 'risques', 'ac', 'preuves', 'contrat', 'factures', 'echanges', 'juridique', 'transmissions', 'satisf', 'reclient', 'concurrents', 'ethique', 'ft_preuves', 'ft_ventes', 'ft_pdf', 'ft_ag', 'ft_exploitants', 'clmrs_eval', 'clmrs_menages', 'clmrs_visites', 'clmrs_suivi', 'clmrs_personnel', 'clmrs_acteurs', 'ombrage_inv', 'rapport_diag']::text[]));

-- ----- famille ra_* -----
alter table public.ra_modules add column collections_lecture text[] not null default '{}';
alter table public.ra_modules add column rapport boolean not null default false;
comment on column public.ra_modules.collections_lecture is 'Registres de ce module que tout membre du groupe peut lire (rapports) ; l''écriture reste réservée.';
comment on column public.ra_modules.rapport is 'Vrai si la page montre un rapport en lecture seule aux membres sans accès.';
insert into public.ra_modules(module, libelle, collections, collections_lecture, rapport, ordre) values
  ('diagnostic', 'Diagnostic client', array['diag', 'rapport_diag']::text[], array['rapport_diag']::text[], true, 19);
update public.ra_modules set libelle = 'Audits interne et blanc', collections_lecture = array['audits']::text[], rapport = true where module = 'audits';

-- lecture : registre libre, ou accès au module, ou rapport lisible par tous les membres
create or replace function public.ra_peut_lire(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.ra_peut_collection(g, c)
      or (public.ra_role(g) is not null and exists (select 1 from public.ra_modules mo where c = any(mo.collections_lecture))) $$;
revoke execute on function public.ra_peut_lire(uuid, text) from public, anon;
grant execute on function public.ra_peut_lire(uuid, text) to authenticated;
drop policy if exists ra_docs_lecture on public.ra_docs;
create policy ra_docs_lecture on public.ra_docs for select to authenticated using (public.ra_peut_lire(group_id, collection));

drop function if exists public.ra_mes_modules(uuid);
create function public.ra_mes_modules(p_group uuid)
returns table(module text, libelle text, collections text[], autorise boolean, ordre int, rapport boolean)
language sql stable security definer set search_path to '' as $$
  select mo.module, mo.libelle, mo.collections, public.ra_peut(p_group, mo.module), mo.ordre, mo.rapport
  from public.ra_modules mo where public.ra_role(p_group) is not null order by mo.ordre $$;
revoke execute on function public.ra_mes_modules(uuid) from public, anon;
grant execute on function public.ra_mes_modules(uuid) to authenticated;


-- ----- famille palm_* -----
alter table public.palm_modules add column collections_lecture text[] not null default '{}';
alter table public.palm_modules add column rapport boolean not null default false;
comment on column public.palm_modules.collections_lecture is 'Registres de ce module que tout membre du groupe peut lire (rapports) ; l''écriture reste réservée.';
comment on column public.palm_modules.rapport is 'Vrai si la page montre un rapport en lecture seule aux membres sans accès.';
insert into public.palm_modules(module, libelle, collections, collections_lecture, rapport, ordre) values
  ('diagnostic', 'Diagnostic client (Hévéa)', array['diag', 'rapport_diag']::text[], array['rapport_diag']::text[], true, 8);
update public.palm_modules set libelle = 'Audits interne et blanc (Hévéa)', collections_lecture = array['audits']::text[], rapport = true where module = 'audits';

-- lecture : registre libre, ou accès au module, ou rapport lisible par tous les membres
create or replace function public.palm_peut_lire(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.palm_peut_collection(g, c)
      or (public.palm_role(g) is not null and exists (select 1 from public.palm_modules mo where c = any(mo.collections_lecture))) $$;
revoke execute on function public.palm_peut_lire(uuid, text) from public, anon;
grant execute on function public.palm_peut_lire(uuid, text) to authenticated;
drop policy if exists palm_docs_lecture on public.palm_docs;
create policy palm_docs_lecture on public.palm_docs for select to authenticated using (public.palm_peut_lire(group_id, collection));

drop function if exists public.palm_mes_modules(uuid);
create function public.palm_mes_modules(p_group uuid)
returns table(module text, libelle text, collections text[], autorise boolean, ordre int, rapport boolean)
language sql stable security definer set search_path to '' as $$
  select mo.module, mo.libelle, mo.collections, public.palm_peut(p_group, mo.module), mo.ordre, mo.rapport
  from public.palm_modules mo where public.palm_role(p_group) is not null order by mo.ordre $$;
revoke execute on function public.palm_mes_modules(uuid) from public, anon;
grant execute on function public.palm_mes_modules(uuid) to authenticated;


-- ----- famille iso_* -----
alter table public.iso_modules add column collections_lecture text[] not null default '{}';
alter table public.iso_modules add column rapport boolean not null default false;
comment on column public.iso_modules.collections_lecture is 'Registres de ce module que tout membre du groupe peut lire (rapports) ; l''écriture reste réservée.';
comment on column public.iso_modules.rapport is 'Vrai si la page montre un rapport en lecture seule aux membres sans accès.';
insert into public.iso_modules(module, libelle, collections, collections_lecture, rapport, ordre) values
  ('diag', 'Diagnostic initial', array['diag']::text[], '{}'::text[], true, 7);


-- lecture : registre libre, ou accès au module, ou rapport lisible par tous les membres
create or replace function public.iso_peut_lire(g uuid, c text) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.iso_peut_collection(g, c)
      or (public.iso_role(g) is not null and exists (select 1 from public.iso_modules mo where c = any(mo.collections_lecture))) $$;
revoke execute on function public.iso_peut_lire(uuid, text) from public, anon;
grant execute on function public.iso_peut_lire(uuid, text) to authenticated;
drop policy if exists iso_docs_lecture on public.iso_docs;
create policy iso_docs_lecture on public.iso_docs for select to authenticated using (public.iso_peut_lire(group_id, collection));

drop function if exists public.iso_mes_modules(uuid);
create function public.iso_mes_modules(p_group uuid)
returns table(module text, libelle text, collections text[], autorise boolean, ordre int, rapport boolean)
language sql stable security definer set search_path to '' as $$
  select mo.module, mo.libelle, mo.collections, public.iso_peut(p_group, mo.module), mo.ordre, mo.rapport
  from public.iso_modules mo where public.iso_role(p_group) is not null order by mo.ordre $$;
revoke execute on function public.iso_mes_modules(uuid) from public, anon;
grant execute on function public.iso_mes_modules(uuid) to authenticated;

-- champs protégés dans un registre ouvert (ex. la note de diagnostic dans la matrice ISO)
create table public.iso_champs_gardes (collection text not null, cle text not null, module text not null references public.iso_modules(module) on delete cascade, primary key (collection, cle));
alter table public.iso_champs_gardes enable row level security;
create policy iso_champs_gardes_lecture on public.iso_champs_gardes for select to authenticated using (true);
revoke all on public.iso_champs_gardes from public, anon, authenticated;
grant select on public.iso_champs_gardes to authenticated;
insert into public.iso_champs_gardes(collection, cle, module) values ('matrice', 'diag', 'diag');
create or replace function public.iso_champs_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare r record; vieux jsonb;
begin
  if (select auth.uid()) is null or public.iso_role(new.group_id) = 'admin' then return new; end if;
  if not exists (select 1 from public.iso_champs_gardes c where c.collection = new.collection) then return new; end if;
  if tg_op = 'UPDATE' then vieux := old.data;
  else select d.data into vieux from public.iso_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id;
       vieux := coalesce(vieux, '{}'::jsonb);
  end if;
  for r in select c.cle, c.module, mo.libelle from public.iso_champs_gardes c join public.iso_modules mo on mo.module = c.module where c.collection = new.collection loop
    if (new.data -> r.cle) is distinct from (vieux -> r.cle) and not public.iso_peut(new.group_id, r.module) then
      raise exception 'Module réservé à l''administrateur : %', r.libelle using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.iso_champs_garde() from public, anon, authenticated;
create trigger iso_docs_champs_garde before insert or update on public.iso_docs for each row execute function public.iso_champs_garde();

