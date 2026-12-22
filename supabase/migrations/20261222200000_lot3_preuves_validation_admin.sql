-- Lot 3 (plan validé par Emmanuel le 22/12/2026) : preuves documentaires validées par l'administrateur.
-- Seul l'administrateur du groupe peut passer une preuve à « Validée GEC-CI » (mention « Conforme »),
-- écrire ou changer la validation, ou modifier une preuve déjà validée. Le contrôle est fait par la base,
-- pas seulement à l'écran. Un « upsert » déclenche d'abord BEFORE INSERT : la ligne existante est relue.
create or replace function public.ra_preuves_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare prev jsonb;
begin
  if new.collection <> 'preuves' then return new; end if;
  if coalesce(public.ra_role(new.group_id), '') = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then prev := old.data;
  else select d.data into prev from public.ra_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id; end if;
  if coalesce(prev->>'statut', '') = 'Validée GEC-CI' and new.data is distinct from prev then
    raise exception 'Module réservé à l''administrateur : preuve déjà validée, seule l''administration peut la rouvrir' using errcode = '42501';
  end if;
  if coalesce(new.data->>'statut', '') = 'Validée GEC-CI' and coalesce(prev->>'statut', '') <> 'Validée GEC-CI' then
    raise exception 'Module réservé à l''administrateur : seule l''administration confirme la conformité d''une preuve' using errcode = '42501';
  end if;
  if (new.data->'validation') is distinct from (prev->'validation') then
    raise exception 'Module réservé à l''administrateur : la validation d''une preuve est réservée à l''administration' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.ra_preuves_garde() from public, anon, authenticated;
create trigger ra_preuves_garde before insert or update on public.ra_docs
  for each row execute function public.ra_preuves_garde();
