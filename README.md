# WaveGuard

WaveGuard réunit la veille du littoral, les signalements de pollution, les
comptes surfeurs et administrateurs, la météo des spots, et le partage P2P.
Le navigateur et le terminal sont servis par le même serveur Express.

## Parcours

- `/` : interface navigateur React pour la connexion et les espaces utilisateur.
- `/dashboard/` : tableau de bord des signalements de pollution.
- `/spots`, `/pollution`, `/stats` : pages web pour les navigateurs et écrans
  texte sur 80 colonnes pour `curl`.
- `POST /pollution` : ajoute un signalement consultable sur le web et dans le
  parcours terminal.
- `/api/...` : API d’authentification, profils, sessions, spots, météo,
  signalements et pollution.
- `/ws` : mises à jour temps réel authentifiées; `/ws/signaling` : signalisation
  des cercles P2P.

Les signalements du parcours `/pollution` et du tableau de bord
`/dashboard/` partagent la base SQLite du serveur. L’interface de compte utilise
les routes `/api` sur la même origine.

## Lancer en local

Prérequis : Node.js 24 ou plus récent.

```powershell
npm ci
npm --prefix client ci
npm --prefix server ci
npm run build
npm start
```

Ouvre ensuite <http://localhost:3000>. Pour tester le parcours terminal :

```sh
curl -sL http://localhost:3000/
curl -sL http://localhost:3000/spots
curl -sL http://localhost:3000/pollution
curl -sL http://localhost:3000/stats
curl -sL -d 'spotId=cote-sauvage&type=dechet&description=Sac observe sur la plage' http://localhost:3000/pollution
```

Le dernier signalement apparaît ensuite dans `/pollution` et `/dashboard/`.

## Déployer sur Render

Crée un seul **Web Service** depuis le dépôt, sur la branche `main` :

- Root Directory : laisser vide (racine du dépôt)
- Build Command : `npm ci && npm --prefix client ci && npm --prefix server ci && npm run build`
- Start Command : `npm start`
- `NODE_VERSION` : `24.22.1`
- `FRONTEND_URL` : URL publique du Web Service Render

Ajoute les secrets OAuth Google/Facebook et Resend depuis `server/.env.example`
si ces fonctions doivent être activées. Pour conserver les données SQLite après
les redémarrages et redéploiements, attache un disque persistant et configure
`DATABASE_PATH` vers un fichier dans son point de montage, par exemple
`/var/data/waveguard.sqlite`.

Après déploiement, Firefox doit recevoir une page HTML sur `/`, tandis que
`curl -sL https://votre-site/` reçoit du texte brut. Les parcours `/spots`,
`/pollution` et `/stats` répondent aux deux clients avec le même contenu.

## Configuration et limites

- L’API du frontend est relative (`/api`), donc frontend et backend restent sur
  la même origine en production.
- Les clés OAuth et Resend ne sont pas incluses dans le dépôt. Définis-les dans
  l’environnement Render et configure les URL de rappel chez chaque fournisseur.
- Les observations citoyennes ne remplacent pas une analyse officielle de la
  qualité de l’eau.
- Le partage P2P dépend de la disponibilité de PeerJS Cloud et des connexions
  WebRTC des appareils.

## Promouvoir un compte administrateur

Inscris d’abord le compte sur le site. Pour lui attribuer le rôle admin, exécute
la commande dans l’environnement backend qui utilise la base de production :

```sh
npm run admin:promote -- adresse@example.com
```

Sur Render, utilise le Shell du Web Service et le même `DATABASE_PATH` que le
serveur. Déconnecte-toi puis reconnecte-toi après la promotion. Ne lance pas
cette commande depuis une base locale si tu veux modifier le compte en ligne.
