# WaveGuard front-end

## Demarrer

Depuis `client` :

```bash
npm install
npm run dev
```

En developpement, Vite transmet `/api` et `/ws` au backend sur `http://localhost:3000`. Le navigateur utilise ainsi la meme origine et n'a pas besoin d'une adresse `localhost` integree au code. En production, configurez le serveur web pour transmettre `/api` au backend et `/ws` a son WebSocket. Si le backend est heberge sur une autre adresse publique, definissez `VITE_API_URL` (par exemple `https://api.example.com/api`) avant la compilation.

Les pages `Sign In` et `Sign Up` sont reliees aux routes `/auth/login` et `/auth/register`. La page `Forgot Password?` reprend le design fourni ; l'envoi d'e-mail de reinitialisation attend la configuration d'un service d'e-mail cote backend. Les boutons Google et Facebook sont presents comme dans la maquette, mais leur authentification OAuth n'est pas configuree.

Un compte avec le role `admin` arrive sur son tableau de bord apres connexion. Les pages utilisateurs et spots lisent et modifient les routes d'administration du backend. La section `Reports` reste inactive en attendant le module pollution de l'equipe. Les images ajoutees aux spots sont reduites dans le navigateur et enregistrees avec le spot.
