# Accès à l’administration WaveGuard

Ce guide explique comment donner le rôle administrateur à un compte et ouvrir l’interface d’administration.

## Conditions préalables

- Le backend WaveGuard doit être démarré et relié à sa base SQLite.
- Le compte à promouvoir doit déjà être inscrit dans **cette même base** et être actif.
- Il n’existe pas de compte admin par défaut ni de bouton public pour devenir admin. L’inscription crée un compte `user`.

## En local

1. Inscris le compte normalement depuis l’application avec l’adresse e-mail qui deviendra administratrice.
2. Ouvre un terminal dans le dossier `server` et arrête le backend s’il tourne déjà.
3. Lance la commande en remplaçant l’adresse par celle du compte créé :

   ```bash
   npm run admin:promote -- adresse@example.com
   ```

4. Vérifie le message de confirmation, puis redémarre le backend (`npm run dev`).
5. Dans l’application, déconnecte-toi puis reconnecte-toi avec ce compte. La connexion doit ouvrir le tableau de bord admin. Le lien direct est `/#admin/dashboard` après connexion.

La commande doit être lancée depuis `server`. Par défaut, elle modifie `server/data/surfsafe.sqlite`. Si `WAVEGUARD_DATABASE_FILE` est configurée, elle modifie le fichier indiqué par cette variable.

## Sur le site déployé

Le compte doit d’abord être inscrit sur le site en ligne. Ensuite, il faut exécuter la commande de promotion **dans l’environnement du backend déployé**, avec le même fichier SQLite que celui utilisé par le service en ligne. Lancer la commande sur ton ordinateur ne change que ta base locale et ne donnera pas le rôle admin au compte hébergé.

Si le backend utilise Render, ouvre le service backend et son Shell (si disponible), puis exécute depuis le dossier du service :

```bash
npm run admin:promote -- adresse@example.com
```

Configure `WAVEGUARD_DATABASE_FILE` pour pointer vers le fichier stocké sur le disque persistant du service. Sans stockage persistant, les données — y compris le rôle admin — risquent de disparaître au redémarrage ou au redéploiement. Ne téléverse pas le fichier SQLite dans GitHub.

Après la promotion, déconnecte-toi du site puis reconnecte-toi. Le backend émet alors un jeton associé au rôle admin, et l’interface admin devient accessible.

## Si l’accès est refusé

- Vérifie l’adresse e-mail utilisée et que le compte existe dans la base du backend en ligne.
- Vérifie que le message `Role administrateur attribue...` a été affiché par la commande.
- Assure-toi que la commande a utilisé la base de production, pas la base locale.
- Déconnecte-toi puis reconnecte-toi pour renouveler le jeton et les informations du compte.
- Vérifie que le backend en ligne démarre correctement et garde la même base de données entre les redémarrages.

La commande d’administration est définie dans `server/src/scripts/promoteAdmin.js` et son alias npm dans `server/package.json` (`admin:promote`).
