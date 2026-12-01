# Récapitulatif hebdomadaire : mise en route (à faire par toi, ~10 min)

Tout est prêt et **désactivé** : tant que l'adresse du Worker n'est pas renseignée dans `ks-recap.js`,
le bloc « Récapitulatif » reste invisible dans Réglages et rien n'est envoyé.

1. Cloudflare > **D1** : créer la base `ks-recap`, puis dans sa console coller le contenu de `schema.sql`.
2. Cloudflare > **Workers** : créer le Worker `ks-recap`, coller `index.js`, lier la base D1 (binding `DB`).
3. Variables et secrets du Worker :
   - `RESEND_API_KEY` (secret) : ta clé Resend (tu la saisis toi-même, je ne la vois jamais) ;
   - `RECAP_SECRET` (secret) : une longue phrase au hasard ;
   - `PUBLIC_URL` : l'adresse publique du Worker (ex. `https://ks-recap.<compte>.workers.dev`) ;
   - `RESEND_FROM` (facultatif) : `Korean Stories <contact@koreanstories.fr>` (déjà la valeur par défaut).
4. Déclencheur (Cron) : `0 7 * * 1` (chaque lundi, 07:00 UTC).
5. Me dire l'adresse du Worker : je la mets dans `ks-recap.js` (`KS_RECAP_URL`), j'ajoute la phrase ci-dessous
   à la politique de confidentialité, je publie, et l'interrupteur apparaît dans Réglages.

## Phrase à ajouter à la politique de confidentialité (déjà rédigée)
« Récapitulatif hebdomadaire (facultatif) : si tu l'actives dans Réglages, ton adresse e-mail, ton prénom et quatre chiffres de la
semaine (activités, minutes, XP, série) sont transmis à notre prestataire d'envoi, Resend, pour t'envoyer un e-mail chaque lundi.
Base légale : ton consentement, retirable à tout moment (lien de désinscription dans chaque e-mail ou interrupteur dans Réglages,
ce qui supprime ces données). »

## Ce qui est envoyé, et seulement avec consentement
adresse e-mail, prénom, nombre d'activités terminées / minutes / XP / série sur 7 jours. Pas d'historique détaillé.
