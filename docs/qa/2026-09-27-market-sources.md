# App Store et Meta Ads — vérification locale

Demande : remplacer Hacker News et Product Hunt par App Store et Meta Ads,
en réutilisant les outils et accès d’AppScout. Travail sur la branche locale
`feat/app-store-meta-research`, sans publication distante.

## Comportement vérifié automatiquement

- Les deux anciennes sources ne sont plus proposées, recommandées ni enregistrées
  dans le registre des collecteurs. Le serveur refuse leur lancement, ajout et
  relance ; les anciens rapports restent lisibles.
- Un projet sauvegardé avec une source retirée revient au choix des sources.
  Les remplacements ne sont jamais considérés comme déjà acceptés.
- Trois méthodes : fiches d’apps concurrentes, avis récents et offres Meta Ads.
  Le plan transmet le pays courant, affiche ce pays et borne ces recherches à
  50 résultats par agent. Les anciens plafonds des autres sources sont conservés.
- Les avis Apple conservent app ID, review ID et l’URL du flux effectivement lu.
  Les liens Meta viennent des destinations réelles, y compris celles des carrousels,
  et non du domaine abrégé affiché sur une publicité.
- Les citations publicitaires sont exclues des témoignages utilisateurs, jusque
  dans le rapport final. Les erreurs de collecte partielles restent visibles dans
  le rapport, même si le modèle ne les reprend pas dans sa synthèse.
- Meta reçoit un plafond de 0,50 USD par exécution, sans enrichissement e-commerce.
  Le client relit le même run terminé après dix secondes pour confirmer le coût ;
  si cela échoue, il conserve les résultats avec une estimation signalée.
- Le délai borne aussi une requête HTTP ou une lecture JSON suspendue. L’annulation
  distante est limitée à une seconde. Le test reproduit un blocage aux étapes
  démarrage, statut et récupération des données, sans aucun appel externe.

## Résultats des contrôles

- `npm test` : **835 tests réussis**, 72 fichiers réussis, 2 fichiers exclus
  contenant 6 cas réels facultatifs. Aucun échec.
- `npx tsc --noEmit --pretty false` : réussi.
- ESLint sur tous les fichiers TypeScript modifiés/ajoutés : réussi.
- `npm run build` : réussi, 14 routes compilées.
- `git diff --check` : réussi.

La revue indépendante a validé les parties catalogue, plan, sélection, migration,
citations et avertissements. Elle a identifié deux écarts corrigés : avertissements
partiels invisibles et délai Apify incomplet. Les dernières modifications du client
ont été relues et testées par l’agent principal ; la revue indépendante finale n’a
pas pu se terminer, car les agents de revue ont atteint leur quota.

## Appels réels

Le test facultatif est `src/lib/research/market-sources.live.test.ts`, activé par
`ICEBERG_LIVE_MARKET_SOURCES=1`. Il appelle directement Apple, Apify et OpenAI.
Le handler de conversation est exécuté en mémoire ; aucun serveur local ni
navigateur n’est interrogé par cette méthode.

Le premier passage a récupéré trois fiches françaises, cinq avis américains et
cinq publicités, puis généré un vrai plan limité à App Store/Meta Ads avec le pays
FR. L’examen des publicités a montré qu’une recherche « Headspace » pouvait renvoyer
le mot « headspace » dans des recettes. Ce passage validait le transport, pas
l’appartenance des annonces à l’app de méditation. Le test suivant utilise donc
`headspace.com` et vérifie une destination réelle sur ce domaine.

La recherche exacte a encore renvoyé une suggestion sans rapport avec le domaine.
Le collecteur exclut désormais les recommandations sans correspondance visible
avec la requête (en ignorant `inputUrl`, qui répète toujours la requête). Une
absence de résultat est signalée ; elle ne signifie pas absence de concurrence.

Un autre appel réel, « Duolingo » aux US, a reçu cinq annonces : **trois annonces
Duolingo conservées et deux suggestions hors sujet exclues**, pour **0,025 USD**
confirmés après finalisation. Les destinations sont
`play.google.com/store/apps/details?id=com.duolingo`, vérifiées sur la
[fiche officielle Google Play](https://play.google.com/store/apps/details?id=com.duolingo).
Le test de destination, initialement limité au site web et à iOS, a été corrigé
pour accepter cet identifiant Android exact. Il a été relancé sur la réponse
réellement collectée, sans facturer une collecte supplémentaire.

Le premier test de rapport a dépassé ses 240 secondes : il exécutait trois
analyses successives alors que le produit les exécute en parallèle. Les appels
modèle répétaient également les longs blocs bruts et descriptions déjà présents
dans les extraits. Le test reprend désormais le parallélisme réel du produit ;
le code transmet des extraits bornés avec les données normalisées et les liens,
sans dupliquer ces blocs.

**Vérification finale réussie**, le 27 septembre de 12 h 59 min 58 s à
13 h 01 min 44 s (Paris) : contrôle des destinations Meta sur la collecte réelle
sauvegardée, puis trois nouvelles analyses et une nouvelle synthèse via OpenAI.
Deux tests réussis en 105,81 secondes ; les trois cas Apple/plan déjà vérifiés ne
sont pas relancés dans cette commande. Le rapport compte **11 éléments**
(3 fiches, 5 avis et 3 publicités), 3 analyses et 4 pistes, avec les liens sources
et la section des limites de collecte. Aucune citation utilisateur n’est issue
des publicités ou des descriptions d’éditeurs.
Les deux citations du rapport ont aussi été rapprochées des avis effectivement
collectés, après normalisation des espaces, de la casse et des apostrophes.

Titre obtenu : « Pistes simples : fiabiliser l’expérience plutôt que copier les
catalogues ». Le rapport distingue les avis de Calm, les offres des apps de
méditation et le positionnement publicitaire de Duolingo ; il n’extrapole pas
ces petits échantillons à la saturation ou à la rentabilité du marché.

Le service qui écoute sur le port 3000 a également été vérifié : son dossier
de travail est bien `/Users/bacarymbaye/Documents/iceberg`. Ce contrôle du
processus ne vaut pas test de l’écran.

Preuves brutes privées : `qa-reports/market-sources-live-initial.json` et
`qa-reports/market-sources-live.json`, ainsi que les captures intermédiaires
`market-sources-live-before-fix.json`, `market-sources-live-headspace-exact.json`
et `market-sources-live-duolingo.json` (ignorées par Git). Les identifiants d’accès
restent dans `.env.local`, ignoré par Git ; AppScout n’a pas été modifié.

## Limites explicites

- Le contrôle administrateur du navigateur refuse l’accès à localhost, car sa
  vérification de sécurité est indisponible. Aucun contournement utilisé. Le parcours
  visuel complet n’est **pas validé**, malgré les tests de composants et de fournisseurs.
- Recherche publique bornée : un résultat vide ou peu nombreux ne démontre pas
  une faible concurrence. Les avis ne couvrent qu’au plus trois apps et une page
  récente par app. Les publicités ne prouvent ni ventes ni rentabilité.
- Les changements sont locaux : **aucun push ni déploiement Railway**.

Référence de facturation : [Apify — Get run](https://docs.apify.com/api/v2/actor-run-get),
qui signale le délai de finalisation des coûts après la première réponse terminale.
