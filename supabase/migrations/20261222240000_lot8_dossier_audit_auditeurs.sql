-- Lot 8 (plan validé par Emmanuel le 22/12/2026) : registres « audit_dossier » (plan, échantillon, liste de contrôle,
-- entretiens, constats, piste d'audit) et « auditeurs » (engagements signés), gardés par le verrou du module « audits ».
-- Contrairement au registre « audits » (résumé lisible par tous les membres), ces deux registres ne sont lisibles
-- que par l'administrateur et les personnes à qui il ouvre le module : les entretiens et les engagements restent confidentiels.
alter table public.ra_docs drop constraint ra_docs_collection_check;
alter table public.ra_docs add constraint ra_docs_collection_check check (collection = any (array['config','producteurs','parcelles','achats','lots','ventes','inspections','nc','audits','formations','plaintes','cas','primes','couts','prospects','diag','exig','docs','risques','ac','preuves','contrat','factures','echanges','juridique','transmissions','satisf','reclient','concurrents','ethique','ft_preuves','ft_ventes','ft_pdf','ft_ag','ft_exploitants','clmrs_eval','clmrs_menages','clmrs_visites','clmrs_suivi','clmrs_personnel','clmrs_acteurs','ombrage_inv','rapport_diag','plaintes_comite','aa_systeme','insp_plan','audit_dossier','auditeurs']::text[]));
update public.ra_modules set collections = collections || array['audit_dossier','auditeurs']::text[]
 where module = 'audits' and not ('audit_dossier' = any(collections));
