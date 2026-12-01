# Compteurs anonymes du parcours (à déployer par Stella)

Pourquoi : savoir où les élèves s'arrêtent (quelle leçon, quelle étape), sans suivre personne.

Ce que le site envoie, et seulement si la personne a accepté la « mesure d'audience » du bandeau cookies :
un type (`view`, `step`, `done`, `q`), la clé de la leçon (ex. `etapes:6.1`) et un numéro d'étape.
Rien d'autre : pas d'identifiant, pas de cookie, pas d'adresse IP conservée.

## Activer (5 minutes, dans ton compte Cloudflare)
1. Crée une base D1 nommée `ks-metrics`, puis exécute `schema.sql` dans sa console (ou `npx wrangler d1 execute ks-metrics --remote --file=schema.sql`). Colle son identifiant dans `wrangler.toml`.
2. `npx wrangler secret put REPORT_TOKEN` (choisis un mot de passe long : il protège la lecture des résultats).
3. `npx wrangler deploy` (ou colle `index.js` dans l'éditeur du dashboard et lie la base D1 sous le nom `DB`) : tu obtiens une adresse `https://ks-metrics.xxxx.workers.dev`.
4. Dans `ks-metrics.js`, remplace `var ENDPOINT = '';` par `var ENDPOINT = 'https://ks-metrics.xxxx.workers.dev/m';` et publie.
5. Lire les résultats : `https://ks-metrics.xxxx.workers.dev/report?token=TON_MOT_DE_PASSE`.

Tant que l'étape 4 n'est pas faite, le site n'envoie rien.
Le comptage est approximatif (deux visites au même instant peuvent compter pour une) : c'est suffisant pour repérer les endroits où l'on abandonne.

6. Quand c'est activé : demande-moi d'ajouter une phrase à la politique de confidentialité (ligne « Mesure d'audience ») pour dire que les étapes des leçons sont comptées sans identifiant.


## État au 2026-12-01
Déployé dans le compte Cloudflare : Worker `ks-metrics` (adresse https://ks-metrics.delicate-voice-1d19.workers.dev), base D1 `ks-metrics` liée sous le nom `DB`. L'envoi est activé dans `ks-metrics.js`.
**Il reste à faire par Stella :** choisir le mot de passe de lecture (Worker → Settings → Variables and secrets → ajouter le secret `REPORT_TOKEN`). Tant qu'il n'existe pas, l'adresse /report reste fermée.
