\set ON_ERROR_STOP 0
\pset footer off
-- comptes : A admin, E éditeur, L lecteur, X non membre
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','admin@test'),('00000000-0000-0000-0000-00000000000e','editeur@test'),('00000000-0000-0000-0000-00000000000f','lecteur@test'),('00000000-0000-0000-0000-000000000009','autre@test');
create or replace function pg_temp.who(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
-- RA : création du groupe par l'admin
set role authenticated;
select pg_temp.who('00000000-0000-0000-0000-00000000000a');
select public.ra_create_group('Coop test') as g \gset
select public.ra_add_member(:'g', 'editeur@test', 'editeur'), public.ra_add_member(:'g', 'lecteur@test', 'lecteur');
insert into ra_docs(group_id,collection,id,data) values (:'g','producteurs','P1','{"nom":"Kouassi"}'),(:'g','primes','V1','{"montant":100}'),(:'g','cas','C1','{"enfant":"x"}'),(:'g','config','main','{"structure":"Coop","prixOfficiel":1200,"comptages":{}}'),(:'g','clmrs_suivi','S1','{"cas":"C1"}');
\echo '--- T1 admin voit tout (5 attendus)'
select count(*) from ra_docs where group_id=:'g';
\echo '--- T2 éditeur : registres libres seulement (producteurs, config = 2)'
select pg_temp.who('00000000-0000-0000-0000-00000000000e');
select collection from ra_docs where group_id=:'g' order by 1;
\echo '--- T3 éditeur écrit un registre libre (OK)'
insert into ra_docs(group_id,collection,id,data) values (:'g','achats','A1','{"kg":50}');
\echo '--- T4 éditeur écrit une prime (REFUS attendu)'
insert into ra_docs(group_id,collection,id,data) values (:'g','primes','V2','{"montant":5}');
\echo '--- T5 éditeur modifie une prime existante (0 ligne attendue)'
update ra_docs set data='{"montant":0}' where group_id=:'g' and collection='primes';
\echo '--- T6 éditeur change comptages (clé libre, OK)'
update ra_docs set data = data || '{"comptages":{"2026-12":10}}' where group_id=:'g' and collection='config';
\echo '--- T7 éditeur change prixOfficiel (REFUS Paramètres attendu)'
update ra_docs set data = data || '{"prixOfficiel":1}' where group_id=:'g' and collection='config';
\echo '--- T8 éditeur change sas02 (REFUS projet de norme attendu)'
update ra_docs set data = data || '{"sas02":{"x":1}}' where group_id=:'g' and collection='config';
\echo '--- T9 éditeur tente de se donner accès (REFUS attendu)'
select public.ra_acces_donner(:'g','00000000-0000-0000-0000-00000000000e','prime',true);
\echo '--- T10 éditeur lit la liste des accès (REFUS attendu)'
select count(*) from public.ra_acces_liste(:'g');
\echo '--- T11 éditeur insère directement un accès (REFUS attendu)'
insert into ra_module_access(group_id,user_id,module) values (:'g','00000000-0000-0000-0000-00000000000e','prime');
\echo '--- T12 éditeur : journal (Équipe verrouillé = 0 ligne)'
select count(*) from ra_journal where group_id=:'g';
\echo '--- T13 mes modules éditeur : autorisés'
select string_agg(module, ',') filter (where autorise) as autorises, count(*) filter (where not autorise) as verrouilles from public.ra_mes_modules(:'g');
\echo '--- T14 admin donne Prime et Équipe à l éditeur'
select pg_temp.who('00000000-0000-0000-0000-00000000000a');
select public.ra_acces_donner(:'g','00000000-0000-0000-0000-00000000000e','prime',true), public.ra_acces_donner(:'g','00000000-0000-0000-0000-00000000000e','equipe',true);
select count(*) as lignes_liste, count(*) filter (where accorde) as accordes from public.ra_acces_liste(:'g');
\echo '--- T15 éditeur voit et écrit les primes maintenant'
select pg_temp.who('00000000-0000-0000-0000-00000000000e');
insert into ra_docs(group_id,collection,id,data) values (:'g','primes','V2','{"montant":5}');
select collection, id from ra_docs where group_id=:'g' order by 1,2;
\echo '--- T16 journal éditeur : ni cas ni suivi des cas (verrouillés), accès visibles'
select collection, count(*) from ra_journal where group_id=:'g' group by 1 order by 1;
\echo '--- T17 lecteur : pas d écriture même avec accès'
select pg_temp.who('00000000-0000-0000-0000-00000000000a');
select public.ra_acces_donner(:'g','00000000-0000-0000-0000-00000000000f','prime',true);
select pg_temp.who('00000000-0000-0000-0000-00000000000f');
select count(*) as primes_lues from ra_docs where group_id=:'g' and collection='primes';
insert into ra_docs(group_id,collection,id,data) values (:'g','primes','V3','{}');
\echo '--- T18 admin retire Prime ; éditeur ne voit plus'
select pg_temp.who('00000000-0000-0000-0000-00000000000a');
select public.ra_acces_donner(:'g','00000000-0000-0000-0000-00000000000e','prime',false);
select pg_temp.who('00000000-0000-0000-0000-00000000000e');
select count(*) as primes_lues from ra_docs where group_id=:'g' and collection='primes';
\echo '--- T19 non membre : rien'
select pg_temp.who('00000000-0000-0000-0000-000000000009');
select count(*) from ra_docs; select count(*) from public.ra_mes_modules(:'g');
\echo '--- T20 éditeur retiré du groupe : accès Équipe sans effet'
select pg_temp.who('00000000-0000-0000-0000-00000000000a');
select public.ra_set_member_active(:'g','00000000-0000-0000-0000-00000000000e',false);
select pg_temp.who('00000000-0000-0000-0000-00000000000e');
select count(*) from ra_journal where group_id=:'g';
\echo '--- T21 nouveaux registres SSRTE acceptés (admin)'
select pg_temp.who('00000000-0000-0000-0000-00000000000a');
insert into ra_docs(group_id,collection,id,data) values (:'g','clmrs_menages','M1','{}'),(:'g','ombrage_inv','O1','{}');
\echo '--- T22 anonyme : aucun droit'
reset role; set role anon;
select count(*) from ra_docs;
reset role; set role authenticated;

-- PALM
select pg_temp.who('00000000-0000-0000-0000-00000000000a');
select public.palm_create_group('rspo','Groupe RSPO') as pg \gset
select public.palm_add_member(:'pg','editeur@test','editeur');
insert into palm_docs(group_id,collection,id,data) values (:'pg','plaintes','PL1','{}'),(:'pg','producteurs','P1','{}'),(:'pg','config','main','{"groupe":"G"}');
select pg_temp.who('00000000-0000-0000-0000-00000000000e');
\echo '--- P1 éditeur RSPO : producteurs + config seulement'
select collection from palm_docs where group_id=:'pg' order by 1;
\echo '--- P2 éditeur RSPO écrit une plainte (REFUS)'
insert into palm_docs(group_id,collection,id,data) values (:'pg','plaintes','PL2','{}');
\echo '--- P3 éditeur RSPO change le nom du groupe en config (REFUS Paramètres)'
update palm_docs set data = data || '{"groupe":"X"}' where group_id=:'pg' and collection='config';

-- ISO
select pg_temp.who('00000000-0000-0000-0000-00000000000a');
select public.iso_create_group('9001','Usine test') as ig \gset
select public.iso_add_member(:'ig','editeur@test','editeur');
insert into iso_docs(group_id,collection,id,data) values (:'ig','reg_RAP-Q-01','R1','{}'),(:'ig','reg_REG-Q-09','N1','{}'),(:'ig','config','main','{"raison":"SA"}');
select pg_temp.who('00000000-0000-0000-0000-00000000000e');
\echo '--- I1 éditeur ISO : pas le rapport d audit interne'
select collection from iso_docs where group_id=:'ig' order by 1;
\echo '--- I2 éditeur ISO : _maj et _par libres, raison refusée'
update iso_docs set data = data || '{"_maj":"2026","_par":"e"}' where group_id=:'ig' and collection='config';
update iso_docs set data = data || '{"raison":"Autre"}' where group_id=:'ig' and collection='config';
\echo '--- I3 admin donne reg_audit ; éditeur voit le rapport'
select pg_temp.who('00000000-0000-0000-0000-00000000000a');
select public.iso_acces_donner(:'ig','00000000-0000-0000-0000-00000000000e','reg_audit',true);
select pg_temp.who('00000000-0000-0000-0000-00000000000e');
select collection from iso_docs where group_id=:'ig' order by 1;
