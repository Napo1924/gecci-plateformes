# Module « projet de norme Rainforest Alliance cacao v0.2 »

Ce module ajoute aux plateformes GEC-CI Pro Rainforest Alliance et Fairtrade (cacao) les trois éléments du projet de norme Rainforest Alliance pour le cacao, version 0.2, mis en consultation du 18 décembre 2026 au 18 janvier 2027.

Le premier élément est le module SSRTE (CLMRS) et ses 30 exigences. Rainforest Alliance le présente comme optionnel ; GEC-CI le rend obligatoire pour tous ses groupes. Chaque exigence est notée de 1 à 5 à partir d’une liste de contrôle GEC-CI, les indicateurs des critères de base sont calculés sur les registres, un indicateur sous son seuil plafonne l’exigence au niveau 2, un constat grave la ramène au niveau 1 et plafonne le niveau global à 2, et le niveau global suit la règle des sept thèmes du projet.

Le deuxième élément est l’ombrage : au moins 25 arbres par hectare, de 3 espèces dont des espèces locales, à atteindre au deuxième audit de certification. Le troisième est la géolocalisation : un point GPS pour toutes les parcelles et un polygone à partir de 4 hectares, au premier audit de surveillance.

Tous les seuils et délais se règlent dans la page « Paramètres du projet de norme », car le texte peut encore changer avant la publication annoncée pour mars 2027. Les données sont enregistrées dans la table existante ra_docs, sous de nouvelles collections (clmrs_eval, clmrs_menages, clmrs_visites, clmrs_suivi, clmrs_personnel, clmrs_acteurs, ombrage_inv) : aucune table ni règle de sécurité Supabase n’est modifiée.

Les sources sont dans le dossier modules. Après toute modification, lancez `python3 tools/inject_sas_module.py` : le script remplace le bloc du module dans rainforest-alliance.html et fairtrade.html, juste avant le démarrage de l’application.

Source du texte des exigences : « [PRÉLIMINAIRE] Rainforest Alliance SSRTE Module v0.2 », version française publiée sur le Knowledge Hub de Rainforest Alliance, mise à jour du 18 décembre 2026. Les listes de contrôle sont un classement interne GEC-CI, pas la liste officielle de l’auditeur.
