# Tests du verrou des modules sensibles

Base Postgres locale (port 5544, socket /tmp) qui reproduit les tables de production, puis la migration :

    createdb t && psql -d t -f 00_mock_supabase.sql -f 01_base_prod.sql -f 02_mock_storage.sql -f ../../supabase/migrations/20261222120000_verrou_modules_sensibles.sql -f ../../supabase/migrations/20261222140000_verrou_diagnostic_audit_blanc.sql -f ../../supabase/migrations/20261222160000_lot0_cabinet_ouvert_ia_geci_verrouille.sql -f ../../supabase/migrations/20261222180000_lot1_pieces_jointes_notifications.sql
    psql -d t -f test_verrou.sql          # 22 contrôles en SQL (11 refus attendus)
    npm install jsdom@24 pg@8 && node test_ui.js   # 71 contrôles sur les vraies pages, compte admin et compte éditeur
    node test_lot0.js        # 42 contrôles du lot 0 : Cabinet GEC-CI ouvert et mis en avant, IA GECI réservé, Fairtrade retiré de RA
    node test_lot1.js        # 40 contrôles du lot 1 : pièces jointes (règles du stockage), notifications, import Excel et CSV des membres et parcelles
    node test_lot2.js        # 26 contrôles du lot 2 : GMR, risque calculé des parcelles, registre des pesées, documents du contrat et du dossier juridique
    PGDB=t2 node test_sans_migration.js   # la page reste utilisable tant que la base n'est pas migrée (base t2 sans la migration)

fakesupa.js remplace le client Supabase : chaque requête est exécutée dans la base locale sous le rôle
« authenticated » et l'identité du compte connecté, donc les règles RLS de la migration s'appliquent.

## Lot 3 — preuves par exigence et validation « Conforme »

`node test_lot3.js` (base `t` avec la migration 20261222200000) : un éditeur ne peut ni valider une preuve ni écrire la mention « Conforme » (refus de la base), il dépose les documents sous l’exigence, le contrôle automatique signale les éléments manquants, la soumission suit l’ordre des exigences du chapitre, l’administrateur reçoit la notification, ouvre le dossier, voit le document et confirme « Conforme » ; une preuve validée ne se modifie plus. 28 contrôles.

## Lot 4 — formations : preuves obligatoires et PV automatique

`node test_lot4.js` : création d’une session puis ouverture immédiate de son dossier, blocage d’une nouvelle session tant que la liste de présence signée et la photo de la précédente ne sont pas déposées, refus d’un PDF comme photo, dossier complet et notification à l’administrateur, cochage des présents depuis un fichier Excel (code ou nom), observations, onglet « Procès-verbaux (PV) » généré automatiquement et impression. 23 contrôles. Pas de migration.

## Lot 5 — réclamations : comité et Protocole de résolution

`node test_lot5.js` (base `t` avec la migration 20261222210000) : registre « plaintes_comite » gardé par le module Réclamations, comité (représentants des membres, formation, femmes, canaux), bascule automatique vers le Protocole de résolution de l’Annexe sociale v1.3 pour les atteintes aux droits, 6 étapes et échéances (48 h, 48 h, 4, 12 et 52 semaines ; 10 et 50 semaines après un audit), test de gravité à 4 questions, notification à l’administrateur, clôture refusée sans corrections, causes, suivi, retour au plaignant et protection contre les représailles, procédure ordinaire 7 et 30 jours avec retard signalé, documents. 24 contrôles.

## Lot 6 — travail des enfants : évaluer et traiter, Protocole, SSRTE

`node test_lot6.js` (base `t` avec la migration 20261222220000) : registre « aa_systeme » gardé par le module « cas », validation de la procédure réservée à l’administrateur (refus de la base), suivi des exigences 5.1.1 à 5.1.8, procédure signée déposée, soumise puis validée avec sa version (une nouvelle version demande une nouvelle validation), qualification des cas selon les règles ivoiriennes du manuel, enquête détaillée, Protocole de résolution et clôture contrôlée, notifications, documents, passage d’une visite SSRTE à la fiche de cas pré-remplie. 29 contrôles.

## Lot 7 — inspection interne façon FIA et CAPA

`node test_lot7.js` (base `t` avec la migration 20261222230000) : planification de l’échantillon (registre « insp_plan »), affectation avec refus d’un inspecteur du même nom de famille, inspection depuis le plan, attestation d’indépendance, GPS contrôlé (Côte d’Ivoire), photo prouvée par le dépôt, revue puis décision signée sur le statut du membre (1.4.3) et retour au producteur, notification des suspensions, import Excel des inspections avec création des NC, rapport final et auto-évaluation (1.4.2), CAPA des NC (dates, trois « pourquoi », vérificateur différent de l’inspecteur). 26 contrôles.

## Lot 8 — audit interne complet

`node test_lot8.js` (base `t` avec la migration 20261222240000) : registres « audit_dossier » et « auditeurs » réservés au module Audits (entretiens non lisibles sans accès), taille d’échantillon (racine carrée, 3 au moins) et entretiens minimum (tableau AR9) des Règles d’audit RA SA-R-GA-5-V1, registre des auditeurs et engagements, dossier à 8 onglets, plan et périmètre, échantillon selon le risque (aire protégée, risque moyen, villages), liste de contrôle par exigence avec guide et preuve de la plateforme, constats créés par les NC, entretiens, création des NC liées à l’audit, documents, piste d’audit horodatée, clôture bloquée puis acceptée avec mise à jour du résumé de l’audit, notification. 25 contrôles.

## Lot 9 — référentiel, matrice, système documentaire, concordance et politiques du cacao

`node test_lot9.js` (base `t` avec la migration 20261222250000) : registre « politiques » ouvert aux membres, approbation d’un document et vérification d’un texte réglementaire réservées à l’administrateur (refus de la base), menu Référentiel complété, lecture des 144 exigences v1.4 avec filtres et fiche (texte, preuves, entretiens, lien vers le dossier de preuve), matrice A à E pilotée (responsable, échéance, plan, preuve ; « Conforme » exige une preuve, « Non conforme » un plan et une échéance, retards signalés), maîtrise documentaire (dépôt de la version, soumission, notification, approbation par l’administrateur, revue à un an, « appliqué », nouvelle version à réapprouver, statut sans approbation signalé), concordance RA, SNT et RDUE membre par membre, page des politiques du cacao (contenu du manuel) et veille réglementaire « À CONFIRMER » jusqu’à vérification sur le texte officiel joint. 30 contrôles. Plateforme Rainforest Alliance seulement.

## Lot 10a — plateformes RSPO et Hévéa

`node test_lot10.js` (base `t` avec la migration 20261222260000) : approbation des documents réservée à l’administrateur sur `palm_docs` (refus de la base), socle commun chargé sur rspo.html et hevea.html, import du registre des producteurs et des parcelles avec les champs et les codes propres à chaque plateforme (PR-CI- et code-P01 pour RSPO, PR-HV-CI- et PAR-HV-CI- pour l’hévéa, parcelle à risque élevé en « Exclue »), contrôle GPS, notification de l’import, formations avec liste de présence et photo obligatoires, blocage de la session suivante, PV avec la référence de la plateforme, fichiers dans le stockage privé de la famille palm, fiche de maîtrise des documents (dépôt, soumission, notification, approbation par l’administrateur), non-conformité majeure notifiée et pièces jointes. 30 contrôles. Les blocs propres au cacao (preuves RA, réclamations selon l’Annexe sociale, travail des enfants, inspection façon FIA, audit RA) restent réservés à Rainforest Alliance et Fairtrade.

## Lot 10b — plateformes ISO 9001, 14001, 45001 et 22000

`node test_lot10b.js` (base `t` avec la migration 20261222270000) : « Conforme » d’un article et « Approuvé » d’un document réservés à l’administrateur sur `iso_docs` (refus de la base, un éditeur peut compléter sans changer ce statut), preuves documentaires jointes à chaque article, soumission bloquée sans document, notification, « Conforme » refusé sans document quand la norme impose une information documentée, validation enregistrée, fiche « Fichier et approbation » de chaque document (dépôt de la version, soumission, approbation par l’administrateur, revue à un an), import Excel ou CSV dans un registre et document joint à une ligne, cloche des notifications de l’administrateur, outils chargés sur les quatre normes. 25 contrôles. Le module (`modules/outils-iso.js`) est inséré par `tools/inject_outils_iso.py`, qui reprend du socle commun la lecture Excel, l’assistant d’import et les pièces jointes.

## Lot 10c — Fairtrade cacao

`node test_lot10c.js` (base `t` avec la migration 20261222280000) : règles du lot 3 étendues aux preuves des critères FLOCERT (`ft_preuves` : « Validée GEC-CI », validation et réouverture réservées à l’administrateur, refus de la base), statut retiré de la liste, dépôt des fichiers par preuve attendue, contrôle automatique, soumission dans l’ordre du chapitre, notification, validation par l’administrateur, maîtrise des documents et page des politiques du cacao (contexte ivoirien et règlement européen seulement) sur Fairtrade, Rainforest Alliance inchangé. 18 contrôles.

## Lot 11 — RSPO (norme ISH 2024) et Hévéa (loi n° 2017-540, Conseil Hévéa-Palmier à huile-Coco)

`node test_lot11.js` (base `t` avec la migration 20261222290000) : « Conforme » des indicateurs ISH (`gap`) et des exigences hévéa (`exig`) et vérification des textes (`politiques`) réservés à l’administrateur (refus de la base), registre du travail des enfants (`cas`) rangé dans le module Réclamations, fiche de preuve par indicateur ou exigence (documents, soumission, notification, validation), qualification des cas (moins de 18 ans, aide familiale permise sous les conditions ISH 3.2 jalon B, travail dangereux), suivi obligatoire, échantillon de l’audit interne ISH B1.1 (√y × 2,5 × 1,5 ou × 2) tiré en priorité sur les membres à risque (`plan_audit`), page des règles de la filière hévéa avec sources et fiabilité, veille réglementaire. 23 contrôles.

## Balayage complet avant usage

`node test_balayage.js` : ouvre chaque page des 8 plateformes (RA, Fairtrade, RSPO, Hévéa, ISO 9001, 14001, 45001, 22000), en administrateur puis en éditeur, avec des données (dont une plainte sans date), ouvre les fiches de chaque page et chaque article et document ISO, et signale toute erreur JavaScript ou page vide. 32 contrôles. Il a trouvé que les pages Plaintes plantaient sur une plainte sans date (date vide à l’import) : `addDays` renvoie maintenant une date vide et les tris par date acceptent les dates manquantes.
