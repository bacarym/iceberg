# Iceberg — cadrage adaptatif avant le parcours de recherche

Date : 27 septembre 2026
Statut : design approuvé par Bacary, implémenté localement sur `fix/adaptive-discovery` ; vérification du navigateur bloquée.

## Objectif

L'assistant commence par comprendre la demande et déterminer si elle doit être
cadrée. Il pose les questions utiles jusqu'à ce que l'objectif de recherche soit
clair. Il entre ensuite dans le parcours de recherche existant, demande où
chercher, puis prépare les méthodes et le plan à partir des sources choisies.

L'adaptation concerne le contenu et le nombre des questions. La recherche et la
production des résultats passent par le parcours de recherche existant.

Cas concret : trouver au moins cinq problèmes émergents ou tendances,
principalement aux États-Unis, auxquels une application simple pourrait répondre.
Des concurrents peuvent exister ; il faut pouvoir identifier un angle accessible.

## Diagnostic vérifié

Base examinée : commit `7bb855e`, copie locale de `main`.

- `src/app/api/chat/route.ts:29` impose deux à trois questions avant de proposer
  une recherche, même lorsque la demande fournit déjà des informations utiles.
- `src/app/api/chat/route.ts:624` impose aussi une progression selon le nombre de
  messages, injectée dans toutes les phases.
- `src/app/api/chat/route.ts:732` déclenche les transitions à partir de phrases
  précises et de mots de confirmation.
- `src/lib/research/planner.ts` choisit des thèmes et une à trois méthodes par
  thème dans le catalogue disponible pour le mode de recherche.
- `src/app/api/research/plan/route.ts` reçoit le sujet, le contexte et le mode,
  mais aucun choix explicite de sources transmis comme contrainte structurée.
- Le plan existant permet d'ajuster les quantités, de refuser et de demander
  des modifications dans le chat avant de lancer la collecte.
- `src/components/chat/chat-panel.tsx` utilise le premier message comme sujet
  principal du plan, avec l'historique complet en complément.
- `src/lib/research/orchestrator.ts` prévoit un secours Tavily lorsqu'une source
  échoue ou ne renvoie rien. Le respect du choix des sources doit inclure ce cas.
- `src/lib/conversation-engine.ts` contient un ancien questionnaire ; aucune
  utilisation de son générateur de réponses n'a été trouvée dans le parcours actif.

La réponse exacte affichée en production n'a pas pu être lue : le contrôle de
sécurité du navigateur a refusé l'accès. Le diagnostic ci-dessus vient du code.

La capture locale fournie ensuite a révélé un second problème : le formulaire
du Dashboard enregistrait la demande uniquement comme nom de projet. La page
envoyait un historique vide à `/api/chat`, qui renvoyait l'accueil anglais fixe.
Le nouveau cadrage ne recevait donc jamais le texte initial. La correction
transmet ce texte comme premier message et reprend les anciens projets dont le
seul message est cet accueil. `initialRequestSent` empêche les doubles envois et
les relances automatiques après erreur. `isPlaceholder` distingue les noms
automatiques des vraies demandes saisies. Un message utilisateur citant l'ancien
accueil reste visible.

## Parcours cible

### 1. Évaluer et cadrer la demande

Le modèle identifie les informations fournies, les ambiguïtés qui changeraient
la recherche et les préférences encore ouvertes. Il réutilise l'historique et
respecte les corrections les plus récentes.

Les dimensions utiles dépendent de la demande : objectif, résultat attendu,
marché, public, période, contraintes et exclusions. Elles servent de repères
internes, pas de formulaire à remplir systématiquement.

- Si une information manque et change réellement le travail, poser une question
  ciblée avec des options compréhensibles.
- Ne pas redemander une information donnée et ne pas poser de question pour
  atteindre un quota de messages.
- Une exploration volontairement large peut être suffisamment claire. Ne pas
  obliger l'utilisateur à choisir un secteur alors qu'il veut en découvrir.
- Si plusieurs approches conduiraient à des recherches très différentes,
  expliquer brièvement cette différence et aider à choisir.
- Lorsque la demande est claire, reformuler brièvement le périmètre retenu et
  passer à la sélection des sources sans exiger une confirmation supplémentaire
  déjà couverte par les réponses de l'utilisateur.

Pour le cas de Bacary, les États-Unis, le minimum de cinq pistes et la simplicité
sont déjà acquis. La distinction grand public / professionnels peut être une
question pertinente si elle change la stratégie ; « les deux » reste une réponse
valide. Cette question n'est pas une nouvelle étape obligatoire.

### 2. Demander où chercher dans le parcours de recherche

Quand le périmètre est clair, l'assistant présente une recommandation de sources
et demande à l'utilisateur où il souhaite chercher. Il explique en une phrase
ce que chaque source recommandée pourrait apporter à cette demande précise.

L'utilisateur peut choisir, exclure, combiner des sources ou répondre « suis
ta recommandation ». Si les sources ont déjà été choisies explicitement dans
son message, reprendre cette sélection plutôt que la lui faire saisir à nouveau.

Exemple de formulation une fois le cadrage terminé :

> On cherche donc au moins cinq pistes d'apps simples pour le marché US, avec
> une concurrence laissant un angle possible. Où veux-tu chercher ? Je te
> propose Reddit pour les frustrations exprimées, TikTok pour les signaux
> émergents et le web avec Product Hunt pour les solutions existantes. Tu peux
> garder cette sélection ou choisir d'autres sources.

Cet exemple décrit la question attendue, pas des résultats de recherche déjà obtenus.

### 3. Préparer le plan avec les méthodes existantes

À partir du périmètre clarifié et des sources choisies, le planificateur construit
les thèmes, choisit les méthodes pertinentes dans le catalogue et adapte les
requêtes. Il respecte les exclusions, la géographie et le résultat demandé.

Le plan conserve les réglages de quantité, l'estimation de durée/coût et les
possibilités de modification déjà disponibles. Les choix de sources doivent
être contraignants côté serveur, pas seulement mentionnés dans une consigne.
Une méthode incompatible avec le mode choisi doit être expliquée avant de
proposer un mode compatible ou une autre méthode.

### 4. Lancer, puis restituer

Le lancement explicite du plan déclenche la collecte existante, l'analyse et la
synthèse. Aucune collecte n'a lieu pendant le cadrage ou avant le choix des sources.
Le rapport répond à la demande initiale et à ses corrections, avec des preuves
et des limites clairement indiquées.

Pour le cas de Bacary : au moins cinq pistes si les éléments le permettent,
problème, public US, signal observé, sources, application minimale, alternatives,
angle possible, difficulté et hypothèse de monétisation. Si les preuves sont
insuffisantes, le dire. Peu de concurrents trouvés ne prouve pas une faible saturation.

## Méthodes déjà définies dans le code

Le catalogue `src/lib/research/catalog.ts` contient neuf méthodes sur sept sources :

| Source | Méthodes présentes |
| --- | --- |
| Reddit | Plaintes et frustrations ; discussions et expériences |
| X | Publications de frustration ; discussions |
| YouTube | Avis, transcriptions et commentaires |
| Hacker News | Discussions, questions et lancements |
| Product Hunt | Produits concurrents et commentaires de lancement |
| TikTok | Signaux de douleur, désir, contournement, intention d'achat et contradiction |
| Web | Recherche générale via Tavily |

TikTok est actuellement réservé au mode approfondi. Il s'agit d'un inventaire
vérifié dans le code, pas d'une validation en direct de chaque connecteur en production.

## Intégration prévue

- `src/app/api/chat/route.ts` : remplacer le quota de questions et le compteur
  prescriptif par l'évaluation des informations disponibles et des ambiguïtés.
  Rendre explicite le passage du cadrage au choix des sources, puis au plan.
- `src/types/index.ts` et `src/store/project-store.ts` : conserver le périmètre
  courant et le choix des sources par projet, en restant compatibles avec les
  projets existants. Une décision structurée pilote la transition ; une phrase
  du modèle ne constitue plus le mécanisme de navigation.
- `src/components/chat/chat-panel.tsx` : insérer le choix des sources dans le
  parcours existant et transmettre le périmètre actuel, puis les sources choisies,
  à la génération et à la révision du plan. Suivre le skill `frontend-design`
  pour toute modification d'interface.
- `src/app/api/research/plan/route.ts` et `src/lib/research/planner.ts` : valider la
  sélection et limiter les méthodes autorisées à ce choix et au mode compatible.
- `src/lib/research/orchestrator.ts` et les routes d'exécution : maintenir les
  exclusions lors du lancement, des ajouts et des relances. Le secours web doit
  rester limité aux plateformes choisies lorsque c'est possible ; s'il élargit
  la recherche à une source exclue, demander ce changement au lieu de le faire
  silencieusement. Si l'utilisateur interdit aussi le fournisseur web, ne pas
  l'utiliser comme secours.

Réutiliser les méthodes et le parcours actuels. La correction ne crée pas de
recherche web autonome dans le chat de cadrage. Aucun nouveau fournisseur ni
refonte de la phase Solution n'est nécessaire pour cette première correction.

## Critères d'acceptation

- Une demande claire passe au choix des sources sans quota de questions.
- La demande saisie lors de la création devient le premier message ; un ancien
  projet contenant seulement l'accueil fixe peut reprendre depuis cette demande.
- Une demande ambiguë reçoit les questions utiles avant le choix des sources.
- Le message de Bacary conserve US, cinq pistes, simplicité et concurrence
  acceptable ; toute question supplémentaire porte sur une ambiguïté réelle.
- Le système demande où chercher et permet une sélection ou une délégation
  explicite à sa recommandation.
- Aucun connecteur de collecte n'est appelé avant le lancement du plan choisi.
- Les sources exclues restent exclues après génération, révision, ajout et relance.
- Une source incompatible avec le mode n'est ni ajoutée ni ignorée silencieusement.
- « Non, ne lance pas » ne déclenche ni transition abusive ni collecte.
- Une correction de cible actualise le périmètre transmis au plan et au rapport.
- Les images, documents, projets existants et modèles sélectionnés restent compatibles.
- Tests ciblés sur les transitions, choix de sources, génération et exécution,
  puis tests du projet, vérification des types et compilation.
- Un essai réel du modèle, un essai des connecteurs de collecte et un essai dans
  le navigateur sont distingués des tests simulés et les uns des autres.

## État de livraison

Le cadrage adaptatif, la sélection des sources, leur application jusqu'à la
synthèse et l'invalidation des plans après correction sont implémentés localement.
Les revues indépendantes de conformité et de qualité ont été validées. Les 748
tests du projet, la vérification des types, la compilation et le contrôle de style
des fichiers modifiés passent. Les tests couvrent aussi les changements de projet,
la reprise d'une recherche active et les annulations confirmées ou échouées.

Aucun changement n'a été publié sur GitHub ou Railway. La suite normale simule
les fournisseurs et ignore le test réel, qui doit être lancé explicitement.
Les clés locales ont été configurées dans `.env.local`, privé et ignoré par Git.
Le dernier essai réel de cinq appels au modèle a confirmé la demande US,
le choix Reddit uniquement, sa conservation après une correction vers la France,
puis la génération d'un plan limité à Reddit. Une demande vague distincte a reçu
une question de cadrage et est restée en phase Discover. Aucune collecte n'a été
lancée. Résultats et extraits réels : `docs/qa/2026-09-27-discovery-start.md`.
Le contrôle de sécurité du navigateur étant indisponible, le parcours visuel
local et la conversation de production restent non vérifiés.
