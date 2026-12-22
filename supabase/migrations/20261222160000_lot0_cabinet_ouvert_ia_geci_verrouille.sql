-- Lot 0 (demande d'Emmanuel du 22/12/2026, 15:21) :
-- le Cabinet GEC-CI devient visible par tous les membres, et la page « IA GECI — Enterprise OS »
-- de chaque plateforme devient réservée à l'administrateur (ou aux personnes à qui il l'ouvre).
-- La page IA GECI ne lit aucun registre des plateformes : ses données restent protégées par les rôles
-- de la console IA GECI ; ce verrou ferme la page elle-même.

delete from public.ra_modules where module = 'gecci';
delete from public.palm_modules where module = 'gecci';

insert into public.ra_modules(module, libelle, collections, config_cles, garde_journal, ordre)
values ('geci', 'IA GECI — Enterprise OS', '{}'::text[], '{}'::text[], false, 13)
on conflict (module) do update set libelle = excluded.libelle;
insert into public.palm_modules(module, libelle, collections, config_cles, garde_journal, ordre)
values ('geci', 'IA GECI — Enterprise OS', '{}'::text[], '{}'::text[], false, 4)
on conflict (module) do update set libelle = excluded.libelle;
insert into public.iso_modules(module, libelle, collections, config_cles, garde_journal, ordre)
values ('geci', 'IA GECI — Enterprise OS', '{}'::text[], '{}'::text[], false, 8)
on conflict (module) do update set libelle = excluded.libelle;
