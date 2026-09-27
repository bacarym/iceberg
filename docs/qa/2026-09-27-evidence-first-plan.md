# Recherche avant idées — correction du plan

## Problème reproduit

La préparation demandait explicitement « Themes come first » et imposait
plusieurs thèmes. Avec la demande originale de Bacary (au moins cinq apps simples,
marché US, concurrence accessible), un appel réel à GPT-5.6 Luna a présélectionné
arnaques, abonnements, emploi, aidants et pannes sans aucun résultat collecté.
Le test de régression a échoué sur ces secteurs inventés avant la correction.

## Changement

- La préparation choisit des méthodes de collecte adaptées à la demande.
  Une exploration ouverte reste ouverte : aucun secteur, public, problème ou
  produit n’est ajouté dans les titres, objectifs ou requêtes.
- Un sujet explicitement fourni par l’utilisateur reste un périmètre à étudier.
  Les anciennes propositions de l’assistant ne deviennent pas des preuves.
- Le nombre final d’idées demandé n’impose plus un nombre de thèmes ; une seule
  méthode utile est acceptée. Les sources sélectionnées restent obligatoires.
- Le cadrage et la synthèse rappellent la même séquence : preuves collectées,
  puis pistes d’apps ; manque de preuves signalé plutôt que quota inventé.
- Le plan affiche les requêtes consultables, indique que la collecte n’a pas
  commencé et propose « Repréparer le plan ». Un brouillon déjà affiché doit
  être repréparé pour bénéficier des nouvelles consignes. Aucun lancement
  de collecte automatique n’a été ajouté.

## Appels réels vérifiés

`ICEBERG_LIVE_EVIDENCE_PLAN=1 npx vitest run src/lib/research/evidence-first-plan.live.test.ts`

Trois cas réussis en 244,84 secondes le 27 septembre 2026 :

1. Demande originale US, cinq sources choisies : « Frustrations exprimées »,
   « Demandes explicites et contournements », « Avis récents d’apps »,
   « Offres visibles et concurrence », « Signaux émergents sur le web ».
   Les requêtes cherchent par exemple « is there an app for » ou
   « I use a spreadsheet for », sans présélection de secteurs.
2. Révision d’un ancien plan contenant les cinq thèmes de la capture : les
   thèmes arbitraires sont abandonnés, au profit des besoins et contournements.
3. Demande explicitement centrée sur les dépôts de garantie des locataires US :
   les requêtes conservent ce sujet, sans le présenter comme un résultat validé.

Ces appels ont uniquement contacté OpenAI. Tous les plans restent en brouillon,
avec des agents en attente et sans résultats. Aucune collecte Apple, Meta,
Reddit ou web n’est déclenchée pendant la préparation.
Les trois réponses ont aussi été lues pour contrôler les titres, objectifs et
requêtes : le contrôle automatique de secteurs connus ne prouve pas à lui seul
l’absence universelle d’invention dans toutes les futures réponses du modèle.

Preuves privées ignorées par Git : `qa-reports/evidence-first-plan-before.json`
et `qa-reports/evidence-first-plan-live.json`.

## Contrôles du code et des composants

- Régressions reproduites avant correction : un groupe unique était refusé et
  les requêtes prévues n’étaient pas consultables. Les tests passent après correction.
- Suite finale : `npx vitest run --maxWorkers=1 --testTimeout=30000`, **837 tests
  réussis**, 72 fichiers réussis, 3 fichiers de tests réels facultatifs exclus
  (9 cas), aucun échec ; durée 86,29 secondes.
- Les premiers passages ont rencontré des dépassements du délai par défaut de
  5 secondes dans des composants non modifiés, puis des échecs en cascade. La
  machine présentait une charge très élevée et plus de 10 Go de swap utilisés.
  Le passage final réduit la concurrence et adapte le délai uniquement via la
  commande, sans modifier le code de ces composants ni leurs assertions.
- Un test TikTok utilisait un texte désormais présent à la fois dans le titre
  et le détail des requêtes : son assertion cible maintenant le titre accessible.
- TypeScript, ESLint sur les fichiers modifiés, compilation de production
  (14 routes) et contrôle des espaces Git : réussis.
- Le port local 3000 reste occupé par le serveur Iceberg ; cela ne constitue
  pas une preuve du rendu ou du parcours dans le navigateur.

## Limites

- Cette vérification porte sur la préparation, pas sur la pertinence des futurs
  résultats ni sur un parcours de collecte complet.
- Pour App Store et Meta Ads sans catégorie choisie, « app » fournit seulement
  un échantillon initial. Il faudra approfondir les apps réellement trouvées ;
  ce premier échantillon ne mesure pas la saturation du marché.
- Le contrôle automatisé du navigateur reste refusé par sa politique de sécurité.
  Aucun accès indirect à localhost n’a été utilisé. Les tests de composants,
  de modèle et la compilation ne sont pas présentés comme une validation visuelle.
- Travail local, sans push ni déploiement.
