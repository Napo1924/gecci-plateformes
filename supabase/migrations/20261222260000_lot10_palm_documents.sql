-- Lot 10 (plateformes RSPO et Hévéa, famille « palm ») : l'approbation d'une version d'un document
-- du système documentaire (palm_docs, collection « docs », champ data->'approbation') est réservée
-- à l'administrateur du groupe, contrôlée par la base, comme sur la plateforme Rainforest Alliance (lot 9).
create or replace function public.palm_ref_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare prev jsonb;
begin
  if new.collection <> 'docs' then return new; end if;
  if coalesce(public.palm_role(new.group_id), '') = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then prev := old.data;
  else select d.data into prev from public.palm_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id; end if;
  if (new.data->'approbation') is distinct from (prev->'approbation') then
    raise exception 'Réservé à l''administrateur : seule l''administration approuve un document' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.palm_ref_garde() from public, anon, authenticated;
create trigger palm_ref_garde before insert or update on public.palm_docs
  for each row execute function public.palm_ref_garde();
