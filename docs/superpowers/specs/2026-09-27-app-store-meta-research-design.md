# Recherche App Store et Meta Ads

Demande de Bacary, 27 septembre 2026 : retirer Hacker News et Product Hunt,
utiliser App Store et Meta Ads en reprenant les outils et accès d’AppScout.

## Intégration retenue

Réutiliser les accès directs déjà présents dans AppScout (`appkittie-clone`) :
iTunes Search et flux d’avis Apple, plus `apify/facebook-ads-scraper` pour Meta.
La copie d’AppScout sert de référence en lecture seule. Ses travaux en cours et
sa base ne sont pas modifiés. Les secrets nécessaires restent dans `.env.local`.

Les alternatives seraient interroger la base AppScout (dépendance supplémentaire,
données parfois anciennes) ou ajouter un autre fournisseur (inutile ici).
L’accès direct réutilise les outils disponibles et collecte au lancement du plan.

## Comportement

- Retirer les deux anciennes sources du choix utilisateur, des recommandations,
  du catalogue et de toute nouvelle exécution. Les anciens rapports restent lisibles.
- App Store : une méthode de comparaison des fiches (description, prix, notes,
  nombre d’avis, lien exact), et une méthode d’avis récents de quelques apps
  pertinentes (texte original, note, date, lien et identité de l’app).
- Meta Ads : recherches par mots-clés dans la bibliothèque publicitaire, avec
  texte, annonceur, dates, statut, lien de bibliothèque et destinations exactes.
  Les publicités témoignent d’un positionnement commercial, pas de ventes ou de
  rentabilité prouvées ; aucune métrique absente n’est inventée.
- Le plan fournit un pays ISO explicite à chaque méthode App Store/Meta, issu du
  brief courant (US par défaut si aucun marché indiqué), et une requête courte
  adaptée au moteur de recherche. Une correction vers la France doit donner FR.
- Garder le choix des sources puis le lancement explicite du plan. Aucun nouvel
  appel de collecte pendant le cadrage. Une ancienne sélection contenant une
  source retirée revient au choix des sources, sans ajouter les nouvelles automatiquement.
- Reprendre le style existant, ses composants, couleurs et icônes. Les libellés
  restent compréhensibles : « App Store » et « Meta Ads ».

## Bornes et erreurs

App Store : maximum 50 résultats normalisés par agent ; avis depuis au plus
trois apps, une page chacune. Une erreur d’avis partielle est signalée. Annulation
et délais bornés. Les URL demandées sont construites sur les domaines Apple connus.
Meta : au plus 50 publicités par agent, une URL de recherche construite sur
facebook.com/ads/library, plafond Apify de 0,50 USD par exécution. Le nombre
configuré est respecté ; pas d’enrichissement e-commerce. Les erreurs et résultats
vides restent visibles. Les secours web éventuels restent limités aux plateformes
choisies et exigent toujours l’option déjà existante.

Les essais réels ont révélé des suggestions Meta sans rapport avec la requête.
Les domaines et expressions entre guillemets utilisent la recherche exacte
d’AppScout ; les annonces sans correspondance visible sont ensuite exclues,
sans utiliser l’URL de recherche comme preuve de pertinence. Ce filtre de mots
ne résout pas tous les homonymes : l’analyse vérifie aussi la pertinence au sujet.
Les destinations peuvent être le site de l’app, l’App Store ou Google Play.
Le coût Meta est relu sur le même run après finalisation, et reste une estimation
signalée si cette confirmation échoue. Les appels HTTP sont bornés et annulables.

## Vérification

Tests de régression avant correction : sources retirées interdites au plan et
à l’exécution, ancien projet récupérable, choix App Store/Meta transmis, pays
conservé, données normalisées fidèlement, limites/erreurs/annulation respectées.
Puis tests complets, types, compilation et contrôle de style.

Essais réels bornés : recherche App Store et avis, cinq publicités Meta maximum,
un plan généré par le vrai modèle avec les deux sources et le marché France.
Conserver les réponses/preuves sans secret. Réessayer le navigateur par son accès
normal ; s’il est refusé, ne pas contourner et déclarer cette limite explicitement.

## Références vérifiées

- AppScout : `src/lib/sources/itunes.ts`, `src/lib/sources/apify.ts`,
  `src/lib/meta-ads-match.ts` ; la vraie destination doit être préférée au domaine
  d’affichage pour identifier une app.
- [Apple — Search API](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/Searching.html).
- [Apify — paramètres Meta Ads](https://apify.com/apify/facebook-ads-scraper/input-schema).
- [Apify — tarif et données Meta Ads](https://apify.com/apify/facebook-ads-scraper) :
  estimation conservatrice de 0,0058 USD par publicité au tarif sans remise consulté.

Publication : changement local uniquement ; aucun push ni déploiement demandé.
