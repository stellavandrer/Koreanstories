# Compteurs anonymes du parcours (à déployer par Stella)

Pourquoi : savoir où les élèves s'arrêtent (quelle leçon, quelle étape), sans suivre personne.

Ce que le site envoie, et seulement si la personne a accepté la « mesure d'audience » du bandeau cookies :
un type (`view`, `step`, `done`, `q`), la clé de la leçon (ex. `etapes:6.1`) et un numéro d'étape.
Rien d'autre : pas d'identifiant, pas de cookie, pas d'adresse IP conservée.

## Activer (5 minutes, dans ton compte Cloudflare)
1. Dans ce dossier : `npx wrangler kv namespace create METRICS`, puis colle l'`id` obtenu dans `wrangler.toml`.
2. `npx wrangler secret put REPORT_TOKEN` (choisis un mot de passe long : il protège la lecture des résultats).
3. `npx wrangler deploy` : tu obtiens une adresse `https://ks-metrics.xxxx.workers.dev`.
4. Dans `ks-metrics.js`, remplace `var ENDPOINT = '';` par `var ENDPOINT = 'https://ks-metrics.xxxx.workers.dev/m';` et publie.
5. Lire les résultats : `https://ks-metrics.xxxx.workers.dev/report?token=TON_MOT_DE_PASSE`.

Tant que l'étape 4 n'est pas faite, le site n'envoie rien.
Le comptage est approximatif (deux visites au même instant peuvent compter pour une) : c'est suffisant pour repérer les endroits où l'on abandonne.

6. Quand c'est activé : demande-moi d'ajouter une phrase à la politique de confidentialité (ligne « Mesure d'audience ») pour dire que les étapes des leçons sont comptées sans identifiant.
