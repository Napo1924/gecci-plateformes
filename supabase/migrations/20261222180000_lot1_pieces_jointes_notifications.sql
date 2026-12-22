-- Lot 1 (plan validé par Emmanuel le 22/12/2026) : socle commun des plateformes GEC-CI Pro.
-- 1. Stockage privé « gecci-pro » pour les pièces jointes (documents scannés, photos).
--    Chemin : <famille>/<groupe>/<registre>/<identifiant>/<fichier>. Lire une pièce demande le droit de lire
--    le registre ; en déposer une demande le rôle admin ou éditeur et l'accès au registre (verrou des modules).
--    Aucune modification ni suppression : une pièce déposée reste une preuve.
-- 2. Notifications à l'administrateur du groupe (table gecci_notifications).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gecci-pro', 'gecci-pro', false, 10485760, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv'])
on conflict (id) do nothing;

create or replace function public.gecci_role(f text, g uuid) returns text
language sql stable security definer set search_path to '' as $$
  select case f when 'ra' then public.ra_role(g) when 'palm' then public.palm_role(g) when 'iso' then public.iso_role(g) end $$;

create or replace function public.gecci_objet_ok(nom text, ecrire boolean) returns boolean
language plpgsql stable security definer set search_path to '' as $$
declare p text[] := string_to_array(nom, '/'); f text; g uuid; c text;
begin
  if coalesce(array_length(p, 1), 0) < 5 then return false; end if;
  f := p[1]; c := p[3];
  if f not in ('ra', 'palm', 'iso') or p[2] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or coalesce(c, '') = '' then return false; end if;
  g := p[2]::uuid;
  if ecrire then
    return coalesce(public.gecci_role(f, g) in ('admin', 'editeur'), false) and case f
      when 'ra' then public.ra_peut_collection(g, c) when 'palm' then public.palm_peut_collection(g, c) else public.iso_peut_collection(g, c) end;
  end if;
  return case f when 'ra' then public.ra_peut_lire(g, c) when 'palm' then public.palm_peut_lire(g, c) else public.iso_peut_lire(g, c) end;
end $$;
revoke execute on function public.gecci_role(text, uuid), public.gecci_objet_ok(text, boolean) from public, anon;
grant execute on function public.gecci_role(text, uuid), public.gecci_objet_ok(text, boolean) to authenticated;

create policy gecci_pro_lecture on storage.objects for select to authenticated
  using (bucket_id = 'gecci-pro' and public.gecci_objet_ok(name, false));
create policy gecci_pro_depot on storage.objects for insert to authenticated
  with check (bucket_id = 'gecci-pro' and public.gecci_objet_ok(name, true));

create table public.gecci_notifications (
  id bigint generated always as identity primary key,
  famille text not null check (famille in ('ra', 'palm', 'iso')),
  group_id uuid not null,
  plateforme text not null default '',
  type text not null default 'info',
  titre text not null check (length(titre) <= 200),
  detail text not null default '' check (length(detail) <= 1000),
  page text not null default '',
  ref text not null default '',
  cree_par uuid,
  cree_par_email text,
  cree_le timestamptz not null default now(),
  lu_le timestamptz,
  lu_par uuid
);
comment on table public.gecci_notifications is 'Notifications destinées à l''administrateur d''un groupe (imports, preuves à vérifier, etc.).';
create index gecci_notifications_groupe_idx on public.gecci_notifications (famille, group_id, cree_le desc);

create or replace function public.gecci_notifications_tampon() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  new.cree_par := (select auth.uid());
  new.cree_par_email := (select u.email from auth.users u where u.id = new.cree_par);
  new.cree_le := now(); new.lu_le := null; new.lu_par := null;
  return new;
end $$;
revoke execute on function public.gecci_notifications_tampon() from public, anon, authenticated;
create trigger gecci_notifications_tampon before insert on public.gecci_notifications
  for each row execute function public.gecci_notifications_tampon();

alter table public.gecci_notifications enable row level security;
create policy gecci_notifications_lecture on public.gecci_notifications for select to authenticated
  using (public.gecci_role(famille, group_id) = 'admin' or cree_par = (select auth.uid()));
create policy gecci_notifications_creation on public.gecci_notifications for insert to authenticated
  with check (public.gecci_role(famille, group_id) is not null);
revoke all on public.gecci_notifications from public, anon, authenticated;
grant select, insert on public.gecci_notifications to authenticated;

create or replace function public.gecci_notif_lue(p_famille text, p_group uuid, p_id bigint) returns integer
language plpgsql security definer set search_path to '' as $$
declare n integer;
begin
  if coalesce(public.gecci_role(p_famille, p_group), '') <> 'admin' then raise exception 'Réservé à l''administrateur du groupe' using errcode = '42501'; end if;
  update public.gecci_notifications set lu_le = now(), lu_par = (select auth.uid())
   where famille = p_famille and group_id = p_group and lu_le is null and (p_id is null or id = p_id);
  get diagnostics n = row_count; return n;
end $$;
revoke execute on function public.gecci_notif_lue(text, uuid, bigint) from public, anon;
grant execute on function public.gecci_notif_lue(text, uuid, bigint) to authenticated;
