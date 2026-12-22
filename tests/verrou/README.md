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
