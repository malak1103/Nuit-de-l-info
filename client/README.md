# WaveGuard front-end

## Demarrer

Depuis `client` :

```bash
npm install
npm run dev
```

En developpement, Vite transmet `/api` et `/ws` au backend sur `http://localhost:3000`. Le navigateur utilise ainsi la meme origine et n'a pas besoin d'une adresse `localhost` integree au code. En production, configurez le serveur web pour transmettre `/api` au backend et `/ws` a son WebSocket. Si le backend est heberge sur une autre adresse publique, definissez `VITE_API_URL` (par exemple `https://api.example.com/api`) avant la compilation.

Les pages `Sign In` et `Sign Up` appellent `/auth/login` et `/auth/register`. Les boutons Google et Facebook ouvrent OAuth si leurs identifiants sont configures dans `server/.env`. Le formulaire `Forgot Password?` envoie un lien à usage unique valable 30 minutes ; en développement, le lien apparaît dans la console du serveur. En production, configurez Resend avec `RESEND_API_KEY` et `EMAIL_FROM`.

Un compte avec le role `admin` arrive sur son tableau de bord apres connexion. Les administrateurs peuvent consulter les signalements envoyés depuis l'accueil utilisateur et faire évoluer leur statut. Les utilisateurs voient leurs cinq signalements les plus récents. Les images ajoutees aux spots sont reduites dans le navigateur et enregistrees avec le spot.
