-- Lot 6 (plan validé par Emmanuel le 22/12/2026) : registre « aa_systeme » du système « évaluer et traiter »
-- (exigences 5.1.1 à 5.1.8 et procédure), gardé par le même verrou que les cas (module « cas »).
-- La validation de la procédure (champ « validation ») est réservée à l'administrateur du groupe, contrôlée par la base.
alter table public.ra_docs drop constraint ra_docs_collection_check;
alter table public.ra_docs add constraint ra_docs_collection_check check (collection = any (array['config','producteurs','parcelles','achats','lots','ventes','inspections','nc','audits','formations','plaintes','cas','primes','couts','prospects','diag','exig','docs','risques','ac','preuves','contrat','factures','echanges','juridique','transmissions','satisf','reclient','concurrents','ethique','ft_preuves','ft_ventes','ft_pdf','ft_ag','ft_exploitants','clmrs_eval','clmrs_menages','clmrs_visites','clmrs_suivi','clmrs_personnel','clmrs_acteurs','ombrage_inv','rapport_diag','plaintes_comite','aa_systeme']::text[]));
update public.ra_modules set collections = array_append(collections, 'aa_systeme')
 where module = 'cas' and not ('aa_systeme' = any(collections));

create or replace function public.ra_aa_garde() returns trigger
language plpgsql security definer set search_path to '' as $$
declare prev jsonb;
begin
  if new.collection <> 'aa_systeme' then return new; end if;
  if coalesce(public.ra_role(new.group_id), '') = 'admin' then return new; end if;
  if tg_op = 'UPDATE' then prev := old.data;
  else select d.data into prev from public.ra_docs d where d.group_id = new.group_id and d.collection = new.collection and d.id = new.id; end if;
  if (new.data->'validation') is distinct from (prev->'validation') then
    raise exception 'Module réservé à l''administrateur : seule l''administration valide la procédure « évaluer et traiter »' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.ra_aa_garde() from public, anon, authenticated;
create trigger ra_aa_garde before insert or update on public.ra_docs
  for each row execute function public.ra_aa_garde();
