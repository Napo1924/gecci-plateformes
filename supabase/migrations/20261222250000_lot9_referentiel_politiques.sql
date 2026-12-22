-- Lot 9 (référentiel) : registre « politiques » (veille réglementaire cacao Côte d'Ivoire et règles de certification),
-- ouvert comme les autres registres du référentiel (docs, exig, ac) à tous les membres du groupe.
-- Deux décisions sont réservées à l'administrateur du groupe, contrôlées par la base :
--   l'approbation d'une version d'un document (docs.data->'approbation')
--   la vérification d'un texte réglementaire (politiques.data->'validation').
alter table public.ra_docs drop constraint ra_docs_collection_check;
alter table public.ra_docs add constraint ra_docs_collection_check check (collection = any (array['config','producteurs','parcelles','achats','lots','ventes','inspections','nc','audits','formations','plaintes','cas','primes','couts','prospects','diag','exig','docs','risques','ac','preuves','contrat','factures','echanges','juridique','transmissions','satisf','reclient','concurrents','ethique','ft_preuves','ft_ventes','ft_pdf','ft_ag','ft_exploitants','clmrs_eval','clmrs_menages','clmrs_visites','clmrs_suivi','clmrs_personnel','clmrs_acteurs','ombrage_inv','rapport_diag','plaintes_comite','aa_systeme','insp_plan','audit_dossier','auditeurs','politiques']::text[]));

create or replace function public.ra_ref_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare prev jsonb; champ text;
begin
  if new.collection = 'docs' then champ := 'approbation';
  elsif new.collection = 'politiques' then champ := 'validation';
  else return new; end if;
  if coalesce(public.ra_role(new.group_id), '') = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then prev := old.data;
  else select d.data into prev from public.ra_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id; end if;
  if (new.data->champ) is distinct from (prev->champ) then
    raise exception 'Réservé à l''administrateur : seule l''administration approuve un document ou vérifie un texte réglementaire' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.ra_ref_garde() from public, anon, authenticated;
create trigger ra_ref_garde before insert or update on public.ra_docs
  for each row execute function public.ra_ref_garde();
