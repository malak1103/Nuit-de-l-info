# Backend WaveGuard

Ce backend fournit l'inscription et la connexion des surfeurs, la modification de leur profil et le suivi de leurs sessions de surf.

## Demarrer le serveur

Depuis le dossier `server` :

```bash
npm run dev
```

Le serveur ecoute sur `http://localhost:3000` par defaut. La variable `PORT` permet de choisir un autre port. Node.js 22.13 ou une version ulterieure est necessaire pour le module SQLite integre `node:sqlite`.

Les donnees sont conservees dans une base SQLite locale creee automatiquement dans `server/data/surfsafe.sqlite`. Les tables `users`, `auth_sessions`, `spots` et `surf_sessions` ont des contraintes et des relations entre elles. Une ancienne base JSON `server/data/surfsafe.json` est importee automatiquement si elle existe et si aucune base SQLite n'existe. La variable `WAVEGUARD_DATABASE_FILE` permet de choisir un autre fichier de base. Les mots de passe sont stockes sous forme de derive cryptographique salee. Les jetons de connexion ne sont stockes que sous forme de condensat.

Copiez `.env.example` vers `.env` dans `server/` pour configurer les intégrations. Le serveur charge ce fichier même si `npm --prefix server start` est lancé depuis la racine du dépôt. Ne commitez jamais `.env` ni les clés privées.

## Authentification

L'inscription et la connexion renvoient un `accessToken`. Pour les routes protegees, le client doit envoyer :

```http
Authorization: Bearer <accessToken>
```

Les jetons expirent apres sept jours. La deconnexion invalide le jeton utilise.

### Connexion Google et Facebook

Les routes `/api/auth/google` et `/api/auth/facebook` démarrent OAuth côté serveur. Les callbacks sont `/api/auth/google/callback` et `/api/auth/facebook/callback`. Créez une application OAuth chez le fournisseur, activez OpenID Connect + `email` pour Google ou `email` + `public_profile` pour Facebook, puis inscrivez exactement les URI de callback de `GOOGLE_REDIRECT_URI` et `FACEBOOK_REDIRECT_URI`. Renseignez les identifiants `*_CLIENT_ID` et secrets `*_CLIENT_SECRET` dans `server/.env`. L'écran de connexion désactive un fournisseur si ces valeurs manquent.

L'état OAuth est lié à un cookie HttpOnly à durée courte. Google utilise PKCE et son adresse e-mail doit être vérifiée. Le code de retour est à usage unique et expire après deux minutes. Une adresse déjà associée à un compte classique n'est pas rattachée automatiquement ; l'utilisateur doit se connecter avec son compte existant.

### Réinitialisation du mot de passe

`POST /api/auth/forgot-password` donne toujours la même réponse afin de ne pas révéler si une adresse est inscrite. En développement, un lien valable 30 minutes est imprimé dans la console. En production, configurez `RESEND_API_KEY`, `EMAIL_FROM` (adresse d'un domaine vérifié) et `FRONTEND_URL` en HTTPS. `POST /api/auth/reset-password` consomme le jeton une seule fois, change le mot de passe et invalide toutes les sessions existantes.

| Methode | Route | Acces | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | Cree un compte avec `name`, `email`, `password`, et optionnellement `dateOfBirth` (ISO `YYYY-MM-DD`) et `gender` (`female`, `male`, `nonbinary`, `prefer-not-to-say`) |
| POST | `/api/auth/login` | Public | Connecte avec `email`, `password` |
| POST | `/api/auth/logout` | Connecte | Invalide le jeton courant |
| GET | `/api/users/me` | Connecte | Consulte son profil |
| PATCH | `/api/users/me` | Connecte | Modifie `name`, `email`, `homeSpot` ou `surfLevel` |
| PATCH | `/api/users/me/password` | Connecte | Change le mot de passe avec `currentPassword` et `newPassword` |
| POST | `/api/auth/forgot-password` | Public | Demande un lien de réinitialisation sans révéler si l'e-mail existe |
| POST | `/api/auth/reset-password` | Public | Change le mot de passe avec `token` et `newPassword` |
| GET | `/api/auth/providers` | Public | Indique quels fournisseurs OAuth sont configurés |
| POST | `/api/auth/oauth/exchange` | Public | Échange un code OAuth temporaire contre une session WaveGuard |

Le niveau accepte les valeurs `debutant`, `intermediaire`, `avance` et `expert` (ou une chaine vide pour le retirer).

## Spots et conditions de surf

La consultation des spots est publique. La creation, la modification, l'archivage et la mise a jour des conditions sont reservees aux administrateurs. Chaque spot a un identifiant stable (`id`) que les sessions et les signalements peuvent reutiliser.

| Methode | Route | Acces | Description |
| --- | --- | --- | --- |
| GET | `/api/spots` | Public | Liste les spots actifs ; filtres optionnels `city` et `q` |
| GET | `/api/spots/:spotId` | Public | Consulte les details et conditions d'un spot |
| POST | `/api/spots` | Admin | Cree un spot avec `name`, `city`, optionnellement `description`, `latitude`, `longitude`, `category` et `imageUrl` |
| PATCH | `/api/spots/:spotId` | Admin | Modifie les informations, la categorie ou l'image du spot |
| PATCH | `/api/spots/:spotId/conditions` | Admin | Met a jour les conditions observees |
| DELETE | `/api/spots/:spotId` | Admin | Archive le spot sans casser les references des anciennes sessions |

Les conditions enregistrees peuvent inclure les vagues, le vent, les rafales, la maree, la temperature de la mer et le code meteo WMO. Les conditions manuelles restent possibles. Les images acceptees sont les URL HTTPS ou les images PNG, JPEG et WebP stockees en base64, limitees a 1,5 Mo. Les coordonnees sont optionnelles, mais necessaires a l'actualisation meteo automatique.

## Actualisation meteo et alertes

Au demarrage, puis toutes les 15 minutes par defaut, le backend recupere les conditions et previsions d'Open-Meteo pour les spots actifs qui ont des coordonnees. `WEATHER_REFRESH_INTERVAL_MS` peut regler l'intervalle (minimum 60000 ms). L'API regroupe les spots dans des requetes par lots. Les donnees sont conservees dans SQLite ; le site ne doit pas appeler Open-Meteo directement.

| Methode | Route | Acces | Description |
| --- | --- | --- | --- |
| GET | `/api/spots/:spotId/weather` | Public | Lit la derniere meteo en cache, avec `fetchedAt` et `stale` |
| POST | `/api/admin/weather/refresh` | Admin | Force une actualisation immediate |
| GET | `/api/notifications?unread=true` | Connecte | Lit les alertes meteo non lues du compte |
| PATCH | `/api/notifications/:notificationId/read` | Connecte | Marque une alerte comme lue |

## Signalements

Un utilisateur connecté peut envoyer un signalement de plage ; les descriptions sont conservées dans SQLite et restent visibles dans son espace. Les administrateurs voient tous les signalements dans `Admin > Reports` et peuvent les faire passer par `new`, `reviewing`, `resolved` ou `dismissed`. Les coordonnées ne sont pas collectées par ce formulaire.

| Methode | Route | Acces | Description |
| --- | --- | --- | --- |
| POST | `/api/reports` | Connecte | Crée un signalement avec `spot`, `category` et `description` |
| GET | `/api/reports` | Connecte | Liste les signalements de l'utilisateur |
| GET | `/api/reports/admin?status=all&q=...` | Admin | Liste/recherche les signalements |
| PATCH | `/api/reports/admin/:reportId` | Admin | Modifie le statut d'un signalement |

Les alertes de premiere version ciblent les codes WMO d'orage `95`, `96`, `97` et `99`, observes maintenant ou prevus dans les deux prochaines heures. Une alerte est creee une seule fois pour chaque session active sur le spot concerne. Elle est stockee dans SQLite ; si le site est ouvert et connecte au WebSocket, elle est aussi envoyee en direct.

Pour les mises a jour en direct, le client se connecte a `ws://localhost:3000/ws`, puis envoie `{"type":"authenticate","accessToken":"..."}`. Apres le message `authenticated`, il recoit `weather:update` et `surf-safety-alert`. Les alertes manquantes restent consultables avec la route `/api/notifications`.

Le modele Open-Meteo peut etre actualise moins souvent que notre cache ; une nouvelle verification toutes les 15 minutes ne garantit donc pas une nouvelle mesure a chaque passage. Les codes d'orage sont des previsions, pas une garantie de securite. Le frontend devra afficher l'heure de mise a jour et attribuer les donnees a Open-Meteo et aux fournisseurs de modeles sources.

## Sessions de surf

Toutes les routes ci-dessous sont protegees. Un surfeur ne peut consulter et modifier que ses propres sessions.

| Methode | Route | Description |
| --- | --- | --- |
| POST | `/api/sessions` | Demarre une session avec `spotId` du catalogue et optionnellement `startedAt` |
| GET | `/api/sessions` | Liste son historique, du plus recent au plus ancien |
| GET | `/api/sessions/:sessionId` | Consulte une session |
| POST | `/api/sessions/:sessionId/finish` | Termine la session a l'heure courante et calcule sa duree |
| PATCH | `/api/sessions/:sessionId` | Modifie `spotId`, `startedAt` ou `endedAt` |
| DELETE | `/api/sessions/:sessionId` | Supprime une session |

Les dates doivent etre des dates reconnues par JavaScript, de preference au format ISO 8601, par exemple `2026-12-03T09:30:00Z`. La duree est calculee en secondes (`durationSeconds`) et en minutes entieres (`durationMinutes`). Une valeur `null` indique une session encore en cours. Les champs historiques `spot` et `city` restent acceptes pour les sessions sans identifiant de spot ; les nouvelles sessions doivent choisir un `spotId` afin de partager la meme reference avec les signalements.

## Administration

Les comptes inscrits ont le role `user` par defaut. Pour promouvoir un compte en administrateur, arretez le serveur puis executez depuis `server` :

```bash
npm run admin:promote -- adresse@example.com
```

Redemarrez ensuite le serveur. Il n'existe pas de route publique pour attribuer le role admin.

| Methode | Route | Description |
| --- | --- | --- |
| GET | `/api/admin/users?status=all` | Liste les utilisateurs et leurs sessions (`status`: `all`, `active`, `suspended`) |
| PATCH | `/api/admin/users/:userId/status` | Active ou suspend un compte avec `{ "status": "active" }` ou `{ "status": "suspended" }` |
| DELETE | `/api/admin/users/:userId` | Supprime le compte et ses sessions de surf |
| GET | `/api/admin/dashboard?from=...&to=...` | Statistiques utilisateurs, spots et sessions, filtrables par dates ISO |

La suspension invalide les jetons de connexion et termine une session de surf en cours. La suppression est definitive pour le compte et ses sessions, signalements et associations OAuth. Le tableau de bord expose les sessions par spot, les conditions de surf et le nombre de signalements.

## Reponses et erreurs

Les reponses JSON indiquent `success`. Les erreurs de saisie renvoient `400`, une connexion invalide `401`, une adresse deja utilisee ou une session en conflit `409`, et une ressource absente `404`.
