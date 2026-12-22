-- Lot 5 (plan validé par Emmanuel le 22/12/2026) : nouveau registre « plaintes_comite » (composition du
-- comité de réclamation, canaux, langues), gardé par le même verrou que les réclamations (module « plaintes »).
alter table public.ra_docs drop constraint ra_docs_collection_check;
alter table public.ra_docs add constraint ra_docs_collection_check check (collection = any (array['config','producteurs','parcelles','achats','lots','ventes','inspections','nc','audits','formations','plaintes','cas','primes','couts','prospects','diag','exig','docs','risques','ac','preuves','contrat','factures','echanges','juridique','transmissions','satisf','reclient','concurrents','ethique','ft_preuves','ft_ventes','ft_pdf','ft_ag','ft_exploitants','clmrs_eval','clmrs_menages','clmrs_visites','clmrs_suivi','clmrs_personnel','clmrs_acteurs','ombrage_inv','rapport_diag','plaintes_comite']::text[]));
update public.ra_modules set collections = array_append(collections, 'plaintes_comite')
 where module = 'plaintes' and not ('plaintes_comite' = any(collections));
