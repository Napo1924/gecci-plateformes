-- Lot 10b (plateformes ISO) : deux décisions réservées à l'administrateur du groupe, contrôlées par la base.
--   matrice : passer un article à « Conforme » et l'enregistrement de cette validation (data->'validation') ;
--   docs : passer un document à « Approuvé » et l'enregistrement de cette approbation (data->'approbation').
-- Un article déjà « Conforme » ou un document déjà « Approuvé » peut être complété par un éditeur sans changer ce statut.
create or replace function public.iso_ref_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare prev jsonb; champ text; valeur text;
begin
  if new.collection = 'matrice' then champ := 'validation'; valeur := 'Conforme';
  elsif new.collection = 'docs' then champ := 'approbation'; valeur := 'Approuvé';
  else return new; end if;
  if coalesce(public.iso_role(new.group_id), '') = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then prev := old.data;
  else select d.data into prev from public.iso_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id; end if;
  if (new.data->champ) is distinct from (prev->champ)
     or (new.data->>'statut' = valeur and coalesce(prev->>'statut', '') <> valeur) then
    raise exception 'Réservé à l''administrateur : seule l''administration déclare un article « Conforme » ou approuve un document' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.iso_ref_garde() from public, anon, authenticated;
create trigger iso_ref_garde before insert or update on public.iso_docs
  for each row execute function public.iso_ref_garde();
