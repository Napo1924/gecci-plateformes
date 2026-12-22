-- Lot 10c (Fairtrade cacao) : les règles du lot 3 s'appliquent aussi aux preuves des critères FLOCERT
-- (collection « ft_preuves ») : seul l'administrateur du groupe passe un critère à « Validée GEC-CI »,
-- écrit la validation ou modifie une preuve déjà validée. Contrôle fait par la base.
create or replace function public.ra_preuves_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare prev jsonb;
begin
  if new.collection not in ('preuves', 'ft_preuves') then return new; end if;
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
