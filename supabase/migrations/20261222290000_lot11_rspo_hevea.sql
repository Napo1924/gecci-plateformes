-- Lot 11 (plateformes RSPO et Hévéa, famille « palm »)
-- 1. Décisions réservées à l'administrateur du groupe, contrôlées par la base :
--    docs : approbation d'une version (lot 10a) ;
--    gap (indicateurs ISH) et exig (exigences hévéa) : passer à « Conforme » et la validation ;
--    politiques : vérification d'un texte réglementaire.
-- 2. Le registre du travail des enfants (« cas ») est rangé dans le module Réclamations (accès donné par l'administrateur).
create or replace function public.palm_ref_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare prev jsonb; champ text; valeur text;
begin
  if new.collection = 'docs' then champ := 'approbation'; valeur := null;
  elsif new.collection in ('gap', 'exig') then champ := 'validation'; valeur := 'Conforme';
  elsif new.collection = 'politiques' then champ := 'validation'; valeur := null;
  else return new; end if;
  if coalesce(public.palm_role(new.group_id), '') = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then prev := old.data;
  else select d.data into prev from public.palm_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id; end if;
  if (new.data->champ) is distinct from (prev->champ)
     or (valeur is not null and new.data->>'statut' = valeur and coalesce(prev->>'statut', '') <> valeur) then
    raise exception 'Réservé à l''administrateur : seule l''administration approuve, valide « Conforme » ou vérifie un texte' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.palm_ref_garde() from public, anon, authenticated;
update public.palm_modules set collections = array_append(collections, 'cas')
 where module = 'plaintes' and not ('cas' = any(collections));
