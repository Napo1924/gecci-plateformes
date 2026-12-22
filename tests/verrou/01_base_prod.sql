-- Copie fidèle des tables et règles de production (migrations rainforest_cacao_platform_schema, palm_rspo_hevea_tables, iso_01_plateformes)
create table public.ra_groups (id uuid primary key default gen_random_uuid(), nom text not null check (char_length(nom) between 2 and 160), created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now());
create table public.ra_members (group_id uuid not null references public.ra_groups(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade, role text not null check (role in ('admin','editeur','lecteur')), email text, added_at timestamptz not null default now(), actif boolean not null default true, primary key (group_id, user_id));
create table public.ra_docs (group_id uuid not null references public.ra_groups(id) on delete cascade,
  collection text not null constraint ra_docs_collection_check check (collection = any (array['config','producteurs','parcelles','achats','lots','ventes','inspections','nc','audits','formations','plaintes','cas','primes','couts','prospects','diag','exig','docs','risques','ac','preuves','contrat','factures','echanges','juridique','transmissions','satisf','reclient','concurrents','ethique','ft_preuves','ft_ventes','ft_pdf','ft_ag','ft_exploitants'])),
  id text not null check (char_length(id) between 1 and 120), data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now(), updated_by uuid references auth.users(id) on delete set null, primary key (group_id, collection, id));
create table public.ra_journal (n bigint generated always as identity primary key, group_id uuid not null references public.ra_groups(id) on delete cascade, collection text not null, doc_id text not null, action text not null, old_data jsonb, new_data jsonb, user_id uuid references auth.users(id) on delete set null, at timestamptz not null default now());
alter table public.ra_groups enable row level security; alter table public.ra_members enable row level security; alter table public.ra_docs enable row level security; alter table public.ra_journal enable row level security;
create or replace function public.ra_role(g uuid) returns text language sql stable security definer set search_path to '' as $$ select m.role from public.ra_members m where m.group_id = g and m.user_id = (select auth.uid()) and m.actif $$;
create or replace function public.ra_create_group(p_nom text) returns uuid language plpgsql security definer set search_path to '' as $$
declare g uuid; uid uuid := (select auth.uid()); em text;
begin if uid is null then raise exception 'Connexion requise'; end if; select email into em from auth.users where id = uid;
  insert into public.ra_groups(nom, created_by) values (trim(p_nom), uid) returning id into g;
  insert into public.ra_members(group_id, user_id, role, email) values (g, uid, 'admin', em); return g; end $$;
create or replace function public.ra_add_member(p_group uuid, p_email text, p_role text) returns void language plpgsql security definer set search_path to '' as $$
declare target uuid; em text;
begin if public.ra_role(p_group) is distinct from 'admin' then raise exception 'Réservé aux administrateurs du groupe'; end if;
  if p_role not in ('admin','editeur','lecteur') then raise exception 'Rôle inconnu'; end if;
  select id, email into target, em from auth.users where lower(email) = lower(trim(p_email));
  if target is null then raise exception 'Aucun compte avec cet e-mail'; end if;
  insert into public.ra_members(group_id, user_id, role, email, actif) values (p_group, target, p_role, em, true) on conflict (group_id, user_id) do update set role = excluded.role, actif = true; end $$;
create or replace function public.ra_set_member_active(p_group uuid, p_user uuid, p_actif boolean) returns void language plpgsql security definer set search_path to '' as $$
begin if public.ra_role(p_group) is distinct from 'admin' then raise exception 'Réservé aux administrateurs du groupe'; end if;
  update public.ra_members set actif = p_actif where group_id = p_group and user_id = p_user; end $$;
create or replace function public.ra_docs_stamp() returns trigger language plpgsql set search_path to '' as $$ begin new.updated_at := now(); new.updated_by := (select auth.uid()); return new; end $$;
create or replace function public.ra_docs_journal() returns trigger language plpgsql security definer set search_path to '' as $$
begin if tg_op = 'UPDATE' then if old.data is distinct from new.data then
  insert into public.ra_journal(group_id, collection, doc_id, action, old_data, new_data, user_id) values (new.group_id, new.collection, new.id, case when coalesce((new.data->>'_annule')::boolean, false) and not coalesce((old.data->>'_annule')::boolean, false) then 'annulation' else 'modification' end, old.data, new.data, (select auth.uid())); end if;
else insert into public.ra_journal(group_id, collection, doc_id, action, new_data, user_id) values (new.group_id, new.collection, new.id, 'création', new.data, (select auth.uid())); end if; return new; end $$;
create trigger ra_docs_stamp before insert or update on public.ra_docs for each row execute function public.ra_docs_stamp();
create trigger ra_docs_journal after insert or update on public.ra_docs for each row execute function public.ra_docs_journal();
create policy "membres lisent les registres" on public.ra_docs for select to authenticated using (public.ra_role(group_id) is not null);
create policy "editeurs creent" on public.ra_docs for insert to authenticated with check (public.ra_role(group_id) in ('admin','editeur'));
create policy "editeurs modifient" on public.ra_docs for update to authenticated using (public.ra_role(group_id) in ('admin','editeur')) with check (public.ra_role(group_id) in ('admin','editeur'));
create policy "membres lisent leur groupe" on public.ra_groups for select to authenticated using (public.ra_role(id) is not null);
create policy "membres lisent le journal" on public.ra_journal for select to authenticated using (public.ra_role(group_id) is not null);
create policy "membres voient les membres" on public.ra_members for select to authenticated using (public.ra_role(group_id) is not null);
revoke execute on function public.ra_role(uuid), public.ra_create_group(text), public.ra_add_member(uuid,text,text), public.ra_set_member_active(uuid,uuid,boolean), public.ra_docs_stamp(), public.ra_docs_journal() from public, anon;
revoke execute on function public.ra_docs_stamp(), public.ra_docs_journal() from authenticated;
grant execute on function public.ra_role(uuid), public.ra_create_group(text), public.ra_add_member(uuid,text,text), public.ra_set_member_active(uuid,uuid,boolean) to authenticated;
revoke all on public.ra_groups, public.ra_members, public.ra_docs, public.ra_journal from anon;
alter publication supabase_realtime add table public.ra_docs;

-- palm
create table public.palm_groups (id uuid primary key default gen_random_uuid(), filiere text not null check (filiere in ('rspo','hevea')), nom text not null, created_by uuid references auth.users(id), created_at timestamptz not null default now());
create table public.palm_members (group_id uuid not null references public.palm_groups(id), user_id uuid not null references auth.users(id), role text not null check (role in ('admin','editeur','lecteur')), email text, added_at timestamptz not null default now(), actif boolean not null default true, primary key (group_id, user_id));
create table public.palm_docs (group_id uuid not null references public.palm_groups(id), collection text not null, id text not null, data jsonb not null, updated_at timestamptz not null default now(), updated_by uuid, primary key (group_id, collection, id));
create table public.palm_journal (n bigint generated always as identity primary key, group_id uuid not null references public.palm_groups(id), collection text, doc_id text, action text, old_data jsonb, new_data jsonb, user_id uuid, at timestamptz not null default now());
create or replace function public.palm_role(g uuid) returns text language sql stable security definer set search_path to '' as $$ select m.role from public.palm_members m where m.group_id = g and m.user_id = (select auth.uid()) and m.actif $$;
create or replace function public.palm_block() returns trigger language plpgsql set search_path to '' as $$ begin raise exception 'Suppression interdite : annuler l''enregistrement (traçabilité)'; end $$;
create or replace function public.palm_docs_stamp() returns trigger language plpgsql set search_path to '' as $$ begin new.updated_at := now(); new.updated_by := (select auth.uid()); return new; end $$;
create or replace function public.palm_docs_journal() returns trigger language plpgsql security definer set search_path to '' as $$
begin if tg_op = 'UPDATE' then if old.data is distinct from new.data then
  insert into public.palm_journal(group_id, collection, doc_id, action, old_data, new_data, user_id) values (new.group_id, new.collection, new.id, case when coalesce((new.data->>'_annule')::boolean,false) and not coalesce((old.data->>'_annule')::boolean,false) then 'annulation' else 'modification' end, old.data, new.data, (select auth.uid())); end if;
else insert into public.palm_journal(group_id, collection, doc_id, action, new_data, user_id) values (new.group_id, new.collection, new.id, 'création', new.data, (select auth.uid())); end if; return new; end $$;
create or replace function public.palm_create_group(p_filiere text, p_nom text) returns uuid language plpgsql security definer set search_path to '' as $$
declare g uuid; uid uuid := (select auth.uid()); em text;
begin if uid is null then raise exception 'Connexion requise'; end if; select email into em from auth.users where id = uid;
  insert into public.palm_groups(filiere, nom, created_by) values (p_filiere, trim(p_nom), uid) returning id into g;
  insert into public.palm_members(group_id, user_id, role, email) values (g, uid, 'admin', em); return g; end $$;
create or replace function public.palm_add_member(p_group uuid, p_email text, p_role text) returns void language plpgsql security definer set search_path to '' as $$
declare target uuid; em text;
begin if public.palm_role(p_group) is distinct from 'admin' then raise exception 'Réservé aux administrateurs du groupe'; end if;
  select id, email into target, em from auth.users where lower(email) = lower(trim(p_email));
  insert into public.palm_members(group_id, user_id, role, email, actif) values (p_group, target, p_role, em, true) on conflict (group_id, user_id) do update set role = excluded.role, actif = true; end $$;
create trigger palm_docs_stamp before insert or update on public.palm_docs for each row execute function public.palm_docs_stamp();
create trigger palm_docs_journal after insert or update on public.palm_docs for each row execute function public.palm_docs_journal();
create trigger palm_docs_nodel before delete on public.palm_docs for each row execute function public.palm_block();
create trigger palm_journal_ro before update or delete on public.palm_journal for each row execute function public.palm_block();
alter table public.palm_groups enable row level security; alter table public.palm_members enable row level security; alter table public.palm_docs enable row level security; alter table public.palm_journal enable row level security;
create policy palm_groups_read on public.palm_groups for select to authenticated using (public.palm_role(id) is not null);
create policy palm_members_read on public.palm_members for select to authenticated using (public.palm_role(group_id) is not null);
create policy palm_docs_read on public.palm_docs for select to authenticated using (public.palm_role(group_id) is not null);
create policy palm_docs_insert on public.palm_docs for insert to authenticated with check (public.palm_role(group_id) in ('admin','editeur'));
create policy palm_docs_update on public.palm_docs for update to authenticated using (public.palm_role(group_id) in ('admin','editeur')) with check (public.palm_role(group_id) in ('admin','editeur'));
create policy palm_journal_read on public.palm_journal for select to authenticated using (public.palm_role(group_id) is not null);
revoke all on public.palm_groups, public.palm_members, public.palm_docs, public.palm_journal from anon, authenticated;
grant select on public.palm_groups, public.palm_members, public.palm_journal to authenticated; grant update (nom) on public.palm_groups to authenticated; grant select, insert, update on public.palm_docs to authenticated;
revoke execute on function public.palm_role(uuid), public.palm_create_group(text,text), public.palm_add_member(uuid,text,text), public.palm_docs_journal(), public.palm_docs_stamp(), public.palm_block() from public, anon;
grant execute on function public.palm_role(uuid), public.palm_create_group(text,text), public.palm_add_member(uuid,text,text) to authenticated;
alter publication supabase_realtime add table public.palm_docs;

-- iso
create table public.iso_groups (id uuid primary key default gen_random_uuid(), norme text not null check (norme in ('9001','14001','45001','22000')), nom text not null, created_by uuid references auth.users(id), created_at timestamptz not null default now());
create table public.iso_members (group_id uuid not null references public.iso_groups(id), user_id uuid not null references auth.users(id), role text not null check (role in ('admin','editeur','lecteur')), email text, added_at timestamptz not null default now(), actif boolean not null default true, primary key (group_id, user_id));
create table public.iso_docs (group_id uuid not null references public.iso_groups(id), collection text not null, id text not null, data jsonb not null, updated_at timestamptz not null default now(), updated_by uuid, primary key (group_id, collection, id));
create table public.iso_journal (n bigint generated always as identity primary key, group_id uuid not null references public.iso_groups(id), collection text, doc_id text, action text, old_data jsonb, new_data jsonb, user_id uuid, at timestamptz not null default now());
alter table public.iso_groups enable row level security; alter table public.iso_members enable row level security; alter table public.iso_docs enable row level security; alter table public.iso_journal enable row level security;
create or replace function public.iso_role(g uuid) returns text language sql stable security definer set search_path = '' as $$ select m.role from public.iso_members m where m.group_id = g and m.user_id = (select auth.uid()) and m.actif $$;
create or replace function public.iso_create_group(p_norme text, p_nom text) returns uuid language plpgsql security definer set search_path = '' as $$
declare g uuid; uid uuid := (select auth.uid()); em text;
begin select email into em from auth.users where id = uid;
  insert into public.iso_groups(norme, nom, created_by) values (p_norme, trim(p_nom), uid) returning id into g;
  insert into public.iso_members(group_id, user_id, role, email) values (g, uid, 'admin', em); return g; end $$;
create or replace function public.iso_add_member(p_group uuid, p_email text, p_role text) returns void language plpgsql security definer set search_path = '' as $$
declare target uuid; em text;
begin if public.iso_role(p_group) is distinct from 'admin' then raise exception 'Réservé aux administrateurs du groupe'; end if;
  select id, email into target, em from auth.users where lower(email) = lower(trim(p_email));
  insert into public.iso_members(group_id, user_id, role, email, actif) values (p_group, target, p_role, em, true) on conflict (group_id, user_id) do update set role = excluded.role, actif = true; end $$;
create or replace function public.iso_docs_stamp() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at := now(); new.updated_by := (select auth.uid()); return new; end $$;
create trigger iso_docs_stamp before insert or update on public.iso_docs for each row execute function public.iso_docs_stamp();
create or replace function public.iso_docs_journal() returns trigger language plpgsql security definer set search_path = '' as $$
begin if tg_op = 'UPDATE' then if old.data is distinct from new.data then
  insert into public.iso_journal(group_id, collection, doc_id, action, old_data, new_data, user_id) values (new.group_id, new.collection, new.id, case when coalesce((new.data->>'_annule')::boolean,false) and not coalesce((old.data->>'_annule')::boolean,false) then 'annulation' else 'modification' end, old.data, new.data, (select auth.uid())); end if;
else insert into public.iso_journal(group_id, collection, doc_id, action, new_data, user_id) values (new.group_id, new.collection, new.id, 'création', new.data, (select auth.uid())); end if; return new; end $$;
create trigger iso_docs_journal after insert or update on public.iso_docs for each row execute function public.iso_docs_journal();
create or replace function public.iso_block() returns trigger language plpgsql set search_path = '' as $$ begin raise exception 'Suppression interdite : annuler l''enregistrement (traçabilité)'; end $$;
create trigger iso_docs_nodel before delete on public.iso_docs for each row execute function public.iso_block();
create trigger iso_journal_ro before update or delete on public.iso_journal for each row execute function public.iso_block();
create policy iso_groups_read on public.iso_groups for select to authenticated using (public.iso_role(id) is not null);
create policy iso_members_read on public.iso_members for select to authenticated using (public.iso_role(group_id) is not null);
create policy iso_docs_read on public.iso_docs for select to authenticated using (public.iso_role(group_id) is not null);
create policy iso_docs_insert on public.iso_docs for insert to authenticated with check (public.iso_role(group_id) in ('admin','editeur'));
create policy iso_docs_update on public.iso_docs for update to authenticated using (public.iso_role(group_id) in ('admin','editeur')) with check (public.iso_role(group_id) in ('admin','editeur'));
create policy iso_journal_read on public.iso_journal for select to authenticated using (public.iso_role(group_id) is not null);
revoke all on public.iso_groups, public.iso_members, public.iso_docs, public.iso_journal from anon;
revoke all on public.iso_journal from authenticated; grant select on public.iso_journal to authenticated;
revoke all on public.iso_members from authenticated; grant select on public.iso_members to authenticated;
revoke all on public.iso_groups from authenticated; grant select, update(nom) on public.iso_groups to authenticated;
revoke all on public.iso_docs from authenticated; grant select, insert, update on public.iso_docs to authenticated;
revoke all on function public.iso_role(uuid), public.iso_create_group(text,text), public.iso_add_member(uuid,text,text), public.iso_docs_stamp(), public.iso_docs_journal(), public.iso_block() from public, anon;
grant execute on function public.iso_role(uuid), public.iso_create_group(text,text), public.iso_add_member(uuid,text,text) to authenticated;
