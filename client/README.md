# WaveGuard front-end

## Demarrer

Depuis `client` :

```bash
npm install
npm run dev
```

Le front-end appelle le backend a `http://localhost:3000/api` par defaut. Pour utiliser une autre adresse, definir `VITE_API_URL` (par exemple `http://localhost:3000/api`).

Les pages `Sign In` et `Sign Up` sont reliees aux routes `/auth/login` et `/auth/register`. La page `Forgot Password?` reprend le design fourni ; l'envoi d'e-mail de reinitialisation attend la configuration d'un service d'e-mail cote backend. Les boutons Google et Facebook sont presents comme dans la maquette, mais leur authentification OAuth n'est pas configuree.

Un compte avec le role `admin` arrive sur son tableau de bord apres connexion. Les pages utilisateurs et spots lisent et modifient les routes d'administration du backend. La section `Reports` reste inactive en attendant le module pollution de l'equipe. Les images ajoutees aux spots sont reduites dans le navigateur et enregistrees avec le spot.
