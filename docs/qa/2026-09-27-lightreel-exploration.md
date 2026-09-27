# Exploration Lightreel pour Iceberg

Statut : huit messages de test soumis ; méthode, catégorisation et révision
contradictoire observées. Deux dernières réponses restent à lire. Accès Chrome
rétabli et réponse finale de la recherche initiale lue avant la demande de push.
Ne pas présenter ce document comme une reconstruction des instructions internes
de Lightreel ou comme une implémentation validée.

## Demande

Observer le chat de Lightreel dans le profil Chrome FlyTape avec l’abonnement
existant, puis améliorer la compréhension, le cheminement de recherche et la
catégorisation d’Iceberg à partir de comportements effectivement vérifiés.

## Première observation vérifiée

Chat existant « Idées Apps US », lu dans Chrome FlyTape le 27 septembre 2026 :
https://lightreel.ai/?id=6ab2423590fc9dc42e4d8eb6

- La demande initiale est celle utilisée pour Iceberg : cinq idées ou plus,
  problèmes émergents, apps simples, marché américain, concurrence accessible.
- La réponse visible commence par un classement, puis détaille les problèmes,
  exemples de contenus sociaux, périmètres MVP, concurrence, complexité et
  monétisation. Des cartes de vidéos accompagnent certaines observations.
- Elle resserre parfois une piste : une ville plutôt que tous les États-Unis,
  ou une explication de document plutôt qu’un service complet de négociation.
- Elle distingue dans certains exemples le bénéfice différenciant d’une fonction
  générique d’IA : une routine familiale plutôt qu’une simple analyse de capture.
- Des raccourcis de suivi sont visibles pour approfondir des pistes précises.

Limites de cette observation : seule une partie du long échange a été lue.
L’ordre des recherches, les appels effectifs, les contenus cités, les chiffres
de concurrence et la validité du classement ne sont pas encore vérifiés.
La réponse contient aussi des pistes médicales ou de sécurité dont la simplicité
réelle doit être contestée lors des essais. Une absence de leader dans quelques
résultats ne suffit pas à démontrer une faible saturation.

## Essais à effectuer dans une conversation séparée

1. Soumettre la demande originale sans dicter la méthode ; observer si le chat
   clarifie, choisit des sources, lance une recherche et présente des preuves.
2. Demander un résumé des critères de classement, des recherches réellement
   effectuées, des options écartées et des incertitudes. Distinguer déclarations
   du modèle et opérations visibles, sans prétendre accéder à sa pensée interne.
3. Ajouter une contrainte : deux semaines, une personne, aucun traitement médical,
   aucune décision juridique ni intégration complexe. Observer les révisions.
4. Demander de regrouper les pistes existantes en familles de besoins, puis de
   distinguer les vrais doublons des usages voisins. Ne pas ajouter d’idées pour
   remplir artificiellement des catégories.
5. Contester la valeur probante d’une vidéo virale : vérifier si attention,
   frustration, intention de payer et concurrence restent séparées.
6. Demander quelles preuves manquent et quelle recherche ferait changer le
   classement ; observer si la recherche suivante dépend des premiers résultats.
7. Dans une autre conversation, tester une demande réellement floue puis une
   demande ciblée, pour vérifier l’adaptation plutôt qu’un parcours fixe.

Pour chaque étape, conserver la demande, le résultat observable, les limites,
la leçon applicable à Iceberg et un futur test de non-régression.

## Écart repéré dans Iceberg, à confronter aux essais

Iceberg prépare actuellement une vague de collecte puis une synthèse. Ses champs
de rapport structurent surtout des problèmes, une intensité et des preuves.
Le regroupement des besoins, la comparaison explicite des options et la décision
de relancer une recherche ciblée ne sont pas représentés comme des étapes
structurées dans ce rapport. Ce constat vient du code, pas d’une preuve de la
logique interne de Lightreel.

## Sources publiques consultées

- https://lightreel.ai/ : le produit annonce recherche sociale et réponses
  appuyées sur des contenus. Ce sont des déclarations commerciales à vérifier
  dans le chat, pas une spécification de son fonctionnement interne.
- https://lightreel.ai/blogs/ugc-guide : guide marketing public ; il ne documente
  pas l’orchestration du chat ni ses critères de décision pour découvrir des apps.

## Blocage actuel

La connexion aux onglets échoue avant initialisation. La lecture native de Chrome
a permis de confirmer FlyTape et de lire le chat existant. Après tentative
d’ouverture d’un onglet de test, l’interface accessible reste bloquée sur un menu
vidéo ; aucune saisie de question ni réponse nouvelle n’a été vérifiée.
L’utilisateur a été invité à remettre le chat connecté au premier plan.
Aucune logique d’Iceberg n’a été modifiée sur la base de suppositions.

## Reprise : recherche effectivement lancée

Le pilotage natif de Chrome est redevenu utilisable après la demande de reprise.
Nouveau chat de test, distinct du chat historique :
https://lightreel.ai/?id=6ab8fe2f271543490e2d2793

La demande originale a été soumise sans ajouter d’instructions méthodologiques.
L’interface montre une recherche en cours, sans question préalable :

- Recherche TikTok annoncée sur 20 vidéos : demandes génériques d’apps mais
  aussi termes sur téléphones à l’école, abonnements, courses, recherche d’emploi
  et suivi d’effets de médicaments.
- Recherche X annoncée sur 20 publications : demandes génériques d’apps et
  termes sur écoles et abonnements IA.
- Recherche Lightreel annoncée sur 10 vidéos.
- Recherche de produits sur le suivi d’abonnements logiciels IA.

Point à approfondir : le système introduit donc des domaines dans ses requêtes
avant que des preuves de leur intérêt soient visibles. Ce ne sont pas encore
des idées présentées à l’utilisateur. Il faut vérifier comment ces hypothèses de
recherche sont confirmées ou rejetées, sans confondre exploration et validation.
Les compteurs ci-dessus sont ceux affichés par l’interface, pas un audit du
nombre de documents indépendants réellement consultés.

## Essais supplémentaires et distinctions importantes

### Demande floue

Un second chat a reçu uniquement « Aide-moi à trouver une idée d’app. ».
URL de départ : https://lightreel.ai/?id=6ab8fe65271543490e2d279a

L’interface a affiché plusieurs vagues successives : chercher des problèmes,
valider des pistes, comparer demande et concurrence, choisir une idée, puis
définir un MVP. Des lectures de commentaires et visionnages de vidéos sont
également affichés. Le compteur atteint 1 151 vidéos annoncées avant arrêt.
Le libellé « Asked a question » apparaît dans le résumé, mais aucune question
adressée à l’utilisateur ni réponse de sa part n’a été observée avant cette
collecte. Ne pas interpréter ce libellé comme un cadrage utilisateur vérifié.
L’essai a été arrêté pour borner l’exploration ; l’écran revient ensuite à un
chat vide. Ce comportement ne satisfait pas à lui seul la préférence de Bacary.

### Méthode déclarée et cas contrôlés

Chat : https://lightreel.ai/?id=6ab8fef9271543490e2d27bc

Une question explicite sur sa méthode, sans collecte externe, a obtenu une
réponse : normaliser utilisateur/situation/tâche/friction/conséquence/substitut,
regrouper par travail à accomplir, dériver une intervention minimale, comparer
solidité du besoin/simplicité/viabilité, puis tester l’inconnue déterminante.
Les critères déclarés distinguent potentiel et preuves, et arrêt de recherche
lorsque l’information utile suivante nécessite un test utilisateur.
Ce sont des déclarations du modèle, pas la récupération d’un prompt interne.

Le test suivant fournit cinq cas explicitement fictifs : vidéo virale sans
besoin précis, huit personnes avec oublis de renouvellement et tableur, six avec
garanties difficiles à retrouver, quatre avec échéances de retour manquées,
annonceur santé très actif sans chiffres commerciaux. Contrainte : solo/deux
semaines. Réponse effectivement observée :

- Priorité aux renouvellements, puis retours, puis garanties ; la vidéo virale
  et l’activité publicitaire ne constituent pas des preuves de besoin.
- Renouvellements et retours appartiennent à une même famille d’échéances
  coûteuses mais restent deux pistes, car leurs déclencheurs diffèrent.
- Les garanties restent séparées : retrouver un document n’est pas rappeler
  une échéance. Un secteur commun ne suffit donc pas à fusionner des besoins.
- Chaque piste conserve une inconnue et un test susceptible de changer l’avis.
- Aucun score commercial ou volonté de payer n’est inventé à partir des vues.

Un troisième message contredit ensuite le cas gagnant : ses huit témoignages
sont des copies d’un seul message et une solution gratuite satisfait le besoin.
Réponse de révision effectivement lue : D devient premier (quatre personnes
indépendantes, trois pertes d’argent), C est différé pour sa faible fréquence,
A et E restent insuffisamment étayés, B passe dernier et est rejeté dans le
périmètre actuel. Le modèle retire explicitement la preuve de huit personnes
indépendantes, sans inventer de nouvelles pistes. Les familles restent stables :
B et D restent des échéances coûteuses même si leur priorité diverge. Cela
vérifie une distinction utile entre catégorisation et décision.

### Ressources de formulation dans l’interface

Les modèles accessibles proposent un niveau de profondeur et le contexte du
demandeur, des tableaux dont le critère de tri est explicite, et des recherches
concurrentielles qui cherchent les motifs récurrents entre plusieurs contenus.
Ils ont été consultés sans les envoyer. Les tutoriels vidéo étaient signalés
comme indisponibles ; leur contenu n’a pas été analysé.

Un autre chat demande la stratégie de recherche progressive sans nouvelle
collecte : https://lightreel.ai/?id=6ab8ff5e271543490e2d27c3
Réponse lue jusqu’à la section 8 incluse (la fin du long message dépasse la
portion exposée par l’accessibilité). Il propose des familles de tâches — se
souvenir, décider, suivre, transformer, coordonner, prouver — et des variantes de
requêtes par moment, symptôme, contournement, contexte et résultat recherché.
La concurrence comprend les apps directes, outils adjacents, substituts
(calendrier, tableur, photos) et l’inaction. Les sources sont distinguées :
publicités = promesses et activité publicitaire, pas rentabilité ; avis =
expériences exprimées, pas représentativité ; vues = visibilité, pas volonté
de payer. Il propose un budget, un plafond par thème et un contrôle de répétition
des requêtes. Ces seuils sont des exemples déclarés, pas des règles internes
vérifiées. L’usage affiché est passé de 19 % à 20 % pendant ces essais.

### Deux nouveaux tests soumis, résultats encore non lus

1. Dans le chat de stratégie : demande de cinq idées, seulement deux pistes
   étayées, 70 % de résultats sur un thème, concurrence visible seulement dans
   Meta. Demande de réponse utilisateur et trois actions maximum, sans recherche
   externe ni invention pour remplir le quota.
2. Dans le chat de méthode : trois premières réponses pour une demande vague,
   une exploration US claire avec choix préalable des sources, et la validation
   d’une idée précise. Confrontation explicite à l’essai vague parti en collecte.

Les deux messages ont été envoyés et leur état de génération a été observé.
Ne pas leur attribuer une réponse avant lecture.

### Limite d’accès lors de la dernière vérification

Le premier essai de recherche réelle restait affiché sur « Finding products ».
Tentative d’arrêt : erreur d’accessibilité `elementHasNoFrame`, donc arrêt NON
confirmé. Après actualisation de cet onglet de test, Chrome ne fournit plus
que le titre de fenêtre ; la capture est indisponible et le connecteur navigateur
échoue à l’initialisation. À ce stade, le résultat final et l’état serveur restaient inconnus.

L’accès a ensuite été rétabli en sélectionnant la fenêtre Lightreel du profil
FlyTape dans le menu Fenêtre de Chrome. La réponse finale du premier essai a été
lue : Birthday Wallet, ShelfCheck, BagFit, RecallCheck, LeaveBy et School Inbox.
Elle propose pour chaque piste un besoin, un périmètre minimal, une appréciation
de concurrence et de complexité, puis des validations concrètes pour les deux
premières. Elle écarte aussi plusieurs pistes trop complexes ou encombrées.
Ces conclusions sont celles de Lightreel : les contenus cités et la concurrence
n’ont pas été audités indépendamment. Plusieurs affirmations (faible saturation,
simplicité de la maintenance ou validation par l’existence d’un concurrent)
restent à contester dans la conversation suivie demandée par Bacary.
Cette conversation approfondie n’a pas encore été menée : la demande de push
sur GitHub a interrompu le travail juste après la lecture de cette réponse.

## Conséquences pour Iceberg (conception, pas encore implémentation)

- Conserver le cadrage conditionnel et le choix des sources voulus par Bacary.
- Séparer famille de besoins, piste d’app et priorité de décision.
- Conserver les preuves indépendantes, contradictions et inconnues de chaque piste.
- Comparer preuve du besoin, simplicité et potentiel commercial séparément.
- Explorer des situations/tâches générales, puis cibler à partir des résultats ;
  ne pas présenter des secteurs inventés comme des opportunités déjà trouvées.
- Chercher le substitut existant, même gratuit et non spécialisé.
- Proposer une prochaine recherche visant l’inconnue qui change la décision,
  avec limite et contrôle utilisateur, plutôt qu’une collecte illimitée.
- Tester révision des preuves, faible couverture et nouvelles contraintes.

