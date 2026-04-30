# PRD: Iceberg — Brief fonctionnel complet

## Problem

Je perds du temps à builder des apps sans savoir si le problème est réel. Mes 3 derniers side-projects ont été des solutions à des problèmes que j'avais supposés, pas validés. Résultat : des semaines de dev pour 0 traction.

Il me manque un process structuré entre "j'ai une idée" et "je commence à coder". Aujourd'hui je fais : Google + 30 min de Reddit + intuition → je build. Je veux : idée → preuve → spec → build.

## Persona

**Bacary, 1 utilisateur unique.** Vibe coder, non-dev, qui build avec des outils IA. Temps disponible par idée : 1-2h max avant de décider go/no-go. Veut tuer les mauvaises idées vite et ne garder que celles qui ont des preuves de demande réelle.

## Vision produit

Iceberg = mon **filtre à idées personnel**. C'est l'outil entre "tiens, ça pourrait être cool" et "voici exactement ce que je build demain".

Chaque idée passe par 3 phases obligatoires, dans l'ordre :

### Phase 1 — Discover (clarifier le problème)

**But :** transformer une intuition vague en problème précis.

- Je décris mon idée en 1-2 phrases informelles.
- Un coach IA me pose des questions une par une pour creuser : qui a ce problème ? à quelle fréquence ? qu'est-ce qu'ils font aujourd'hui ? pourquoi les solutions actuelles ne marchent pas ?
- Je réponds librement, je peux dire "skip" si je ne sais pas.
- **Output :** un problème formulé clairement (qui + quoi + pourquoi les alternatives échouent).

### Phase 2 — Validate (prouver avec des données)

**But :** vérifier que de vraies personnes se plaignent de ce problème.

- L'outil lance des agents de recherche automatiques sur plusieurs sources : Reddit, Twitter/X, YouTube, ProductHunt, Hacker News, web.
- Chaque agent cherche des discussions réelles, des plaintes, des avis, des quotes d'utilisateurs.
- **Output :** un rapport de recherche avec :
  - Les 3-5 problèmes les plus mentionnés, classés par intensité (échelle /10).
  - Des quotes réelles d'utilisateurs (verbatims).
  - Le nombre de mentions par problème.
  - Des pistes de solutions déjà tentées ou demandées.

**Décision :** si l'intensité du top problème est faible (<5/10) ou si personne ne s'en plaint → je kill l'idée. Pas de regret, j'ai gagné du temps.

### Phase 3 — Solution (designer le produit)

**But :** passer d'un problème validé à une spec actionnable.

Je choisis le problème qui m'intéresse dans le rapport, et un coach IA me guide à travers 5 niveaux de décision :

1. **Stratégie** — B2C ou B2B ? Quel business model ? Proposition de valeur unique.
2. **Expérience utilisateur** — Format (app, web, extension, bot). Quel effort demandé à l'utilisateur ? Quel hook de rétention ?
3. **Mécaniques core** — Le flow principal en 3-5 étapes. Quelles données on collecte ? Quel output on produit ?
4. **Résultats et confiance** — Comment on affiche la valeur ? Quelles preuves sociales ? Quel signal de confiance ?
5. **Mesure** — KPI principal. Critère de succès à 30 jours. Plan d'itération.

À chaque niveau, le coach propose une hypothèse basée sur ma recherche. Je confirme, corrige, ou skip.

**Output final (au choix) :**

- **Build Brief** = un résumé complet et exportable (Markdown / PDF) : personas, features MVP prioritisées (P0/P1/P2), flows utilisateur, stack recommandée. Prêt à donner à un outil de code IA pour commencer à builder.
- **Scoping Mode** = un backlog structuré : user stories au format "As a X, I want Y, so that Z" avec critères d'acceptance Given/When/Then. 5-15 stories, priorisées, estimées (XS/S/M/L/XL). Exportable en Markdown.

## Success Metrics

- **Temps idée → décision go/no-go :** <1h (vs plusieurs jours d'intuition aujourd'hui) @ usage immédiat
- **Taux de kill :** ≥50% des idées tuées en phase Validate (preuve que le filtre fonctionne, pas que je m'auto-convaincs) @ D+30 après 5+ idées passées
- **Output actionnable :** chaque idée survivante a un Build Brief ou un Backlog exporté que je peux coller dans Cursor/Claude pour commencer à coder le jour même @ chaque usage

## Principes de design

- **Single-player.** Pas de compte, pas de login, pas de collaboration. C'est un outil à moi, sur ma machine.
- **Conversationnel.** L'interaction principale est un chat. Pas de formulaires à remplir, pas de wizards à 10 étapes.
- **Guidé mais pas rigide.** Les phases sont séquentielles mais le coach s'adapte. Si je dis "skip" ou "je sais pas", il avance.
- **Evidence-based.** Chaque décision de la phase Solution est ancrée dans un verbatim ou un data point de la phase Validate. Pas de recommandations en l'air.
- **L'output est le produit.** Le Brief / Backlog exportable est la vraie valeur. Le chat n'est que le moyen.

## Out of scope

- Multi-utilisateur, comptes, authentification, base de données backend.
- Monétisation, pricing, abonnements, paywall.
- Intégration directe Jira / Linear / Notion (l'export Markdown suffit, le user copie-colle).
- Wireframes, maquettes, génération d'UI.
- Analyse concurrentielle automatisée (le rapport montre les solutions existantes mentionnées par les users, mais ne fait pas de benchmark structuré).
- Landing page, marketing, SEO.

## Open questions

- Faut-il garder un historique des idées tuées (pour ne pas retester la même intuition 3 mois plus tard) ?
- Le mode "quick" (3 agents, ~30s) vs "deep" (8 agents, ~2 min) de la recherche : est-ce que le quick suffit pour la plupart des cas, ou est-ce que le deep devrait être le défaut ?
- Est-ce qu'un score global "worth pursuing" (synthèse auto des 5 critères) serait utile, ou est-ce que la lecture du rapport suffit pour décider go/no-go ?
