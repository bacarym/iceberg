# Vérification du démarrage d’Iceberg — 27 septembre 2026

Le comportement de l’assistant a été testé avec le vrai modèle. Le parcours dans
le navigateur reste non vérifié : le contrôle de sécurité administrateur a refusé
l’accès à `http://localhost:3000`. Cette restriction n’a pas été contournée.

## Problème reproduit et correction

Le Dashboard enregistrait la demande comme nom de projet. La conversation
commençait ensuite avec un historique vide, ce qui produisait l’accueil anglais
fixe visible dans la capture de Bacary. La nouvelle logique de cadrage ne recevait
jamais la demande.

La demande saisie est maintenant envoyée comme premier message. Les anciens
projets qui ne contiennent que cet accueil peuvent reprendre depuis leur titre.
Les tests couvrent ce rattrapage, l’envoi unique, l’échec suivi d’une relance
manuelle et la distinction avec les noms de projet créés automatiquement.

## Essai avec le vrai modèle

Dernière exécution : 27 septembre 2026, de 12:12:28 à 12:14:17, heure de Paris.
Modèle : `gpt-5.6-luna`. Cinq appels HTTPS réels à OpenAI, tous réussis.

Le test appelle le code du stockage de projet, le traitement de conversation et
le planificateur. Le traitement de conversation s’exécute directement en mémoire,
sans passer par une page ni une requête HTTP au serveur local. Aucun résultat du
modèle n’est simulé. Aucun connecteur de collecte n’est appelé.

| Scénario exécuté | Résultat observé |
| --- | --- |
| Demande de Bacary : au moins cinq apps simples, problèmes émergents, marché US, concurrence acceptable | Demande reconnue comme suffisamment claire ; passage au choix des sources ; aucune source sélectionnée automatiquement |
| « Cherche uniquement sur Reddit. Aucun secours web. Garde le marché US. » | Reddit seul, secours web désactivé, périmètre US conservé |
| « Finalement, vise la France et garde seulement Reddit. Toujours au moins cinq apps simples. » | France dans le périmètre courant, Reddit seul, secours web toujours désactivé |
| Préparation du plan à partir du périmètre corrigé | Plan en brouillon, dix agents utilisant tous Reddit ; aucune collecte lancée |
| Nouveau projet : « Aide-moi avec mon projet. » | Question de cadrage, phase Discover conservée, aucune source sélectionnée |

Extrait réel pour la demande détaillée :

> Le besoin est suffisamment clair : identifier au moins 5 opportunités émergentes ou tendances du marché américain pouvant être traitées par une app simple, rapide à réaliser et peu saturée.

La même réponse recommande ensuite des sources et pose la question :

> Quelles sources veux-tu utiliser, ou me délègues-tu leur sélection ?

Réponse réelle à la demande vague :

> Bien sûr. Peux-tu me décrire en une ou deux phrases ton projet et me dire ce sur quoi tu veux avancer maintenant ?

Le journal complet est enregistré localement dans
`qa-reports/live-discovery.json`, ignoré par Git. Il contient les réponses et
l’état du plan, sans clé ni en-tête d’authentification.

## Contrôles automatiques

- 748 tests réussis dans 68 fichiers ; le test réel est ignoré dans cette suite.
- Test réel lancé séparément : un scénario réussi, cinq appels fournisseur,
  durée totale de 109,47 secondes.
- Vérification TypeScript, compilation de production et contrôle de style des
  fichiers modifiés réussis.
- Relecture indépendante du correctif favorable ; deux cas particuliers corrigés
  après reproduction par des tests qui échouaient avant correction.

Le test réel reste volontaire :
`ICEBERG_LIVE_DISCOVERY=1 npx vitest run src/app/api/chat/discovery.live.test.ts`.
Il nécessite la clé configurée dans le fichier local privé `.env.local` et
consomme des appels au fournisseur.

## Limites de cette vérification

Le rendu à l’écran, les clics et la navigation n’ont pas été vérifiés dans un
navigateur réel. La collecte sur Reddit ou les autres plateformes n’a pas été
lancée par cet essai. Ces résultats ne constituent donc pas une validation
complète du parcours visuel et de la recherche jusqu’au rapport final.

La correction est locale, sur `fix/adaptive-discovery`. Aucun changement n’a été
publié sur GitHub ou Railway.
