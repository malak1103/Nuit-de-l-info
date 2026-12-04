# WaveGuard

**La veille citoyenne du littoral, de navigateur à navigateur.** WaveGuard
permet aux surfeurs d’enregistrer localement une observation de pollution et
de la partager en direct avec leur cercle via des canaux WebRTC P2P.

## Interface d’administration React

Prérequis : Node.js 22 ou plus récent.

```sh
npm install
npm run dev
```

Ouvrir <http://localhost:3000>. Vite sert le frontend React ; le même script
lance aussi l’API Express sur le port 4000 et transmet les requêtes `/api`.
Si le port 3000 est déjà pris, Vite choisit automatiquement le suivant et
affiche son adresse dans le terminal.

Pour construire et servir l’application en production :

```sh
npm run build
npm start
```

Express sert alors les fichiers construits dans `dist/` et l’API sur le même
port (3000 par défaut, personnalisable avec `PORT`).

L’interface d’administration reprend la maquette fournie et affiche ses libellés
en anglais.

Le tableau de bord charge les signalements depuis `GET /api/pollution`, les
actualise automatiquement, et permet d’en créer avec `POST /api/pollution`.
Les boutons d’action changent leur statut via
`PATCH /api/pollution/:id/status`. Les observations et statuts sont conservés
dans SQLite (`server/data/`). L’action **Delete** utilise
`DELETE /api/pollution/:id`.

## Utiliser le cercle P2P

L’ancienne interface statique reste disponible dans `public/` et garde le
prototype de cercle P2P :

1. Sur un navigateur, choisir **Créer un cercle** et transmettre le code affiché
   aux autres membres.
2. Sur les autres navigateurs, choisir **Rejoindre un cercle** et saisir ce
   code.
3. Créer une observation : elle apparaît sur les appareils connectés et est
   gardée localement pour les prochaines visites.

Cette interface utilise PeerJS (chargé depuis jsDelivr) pour établir une
connexion WebRTC. PeerJS Cloud fournit la **signalisation** qui permet aux
pairs de se trouver et d’échanger les paramètres de connexion. Une fois le
canal ouvert, les signalements et la synchronisation sont envoyés sur les
canaux de données WebRTC entre navigateurs, pas à l’API du dépôt. La
signalisation ne reçoit pas le contenu des observations. Aucun serveur
d’application, compte, base distante, relais TURN configuré par WaveGuard ou
clé de paiement n’est nécessaire pour cette interface.

Le navigateur qui crée le cercle en est l’hôte et reste le point de rencontre
des membres : les invités se connectent à lui et il diffuse les observations
aux autres membres. L’hôte doit rester en ligne. WebRTC peut ne pas établir de
connexion selon les pare-feux ou réseaux ; aucun relais TURN n’est fourni par
le projet. Le service public de signalisation PeerJS et le CDN sont des
dépendances externes.

Les observations du cercle P2P sont enregistrées dans IndexedDB sur chaque
appareil. Il n’y a pas de sauvegarde centrale : supprimer les données du
navigateur les efface de cet appareil. Les pairs ne sont ni authentifiés ni
vérifiés ; le code du cercle est un secret de partage, pas une preuve
d’identité. Les membres peuvent publier des observations fausses. La
modération et la suppression de données restent locales à chaque membre. Les
signalements sont des observations citoyennes, pas des analyses sanitaires
officielles.

## Dépôt

- `src/` — interface React du tableau de bord.
- `server/` — API Express, routes de signalements et stockage SQLite.
- `public/` — interface statique antérieure et ressources du cercle P2P.
- `dev-server.mjs` — démarrage coordonné de Vite et de l’API en développement.

## Livrables Nuit de l’Info — défi AXOPEN

### Application et démonstration

WaveGuard est une veille citoyenne du littoral. La page de démonstration est
`public/index.html` : on peut y créer un signalement, ouvrir un cercle, partager
son code avec un autre navigateur et recevoir les signalements du cercle. Le
code peut être essayé avec deux navigateurs ou deux profils séparés.

- Dépôt : <https://github.com/malak1103/Nuit-de-l-info>
- Version statique du projet : <https://malak1103.github.io/Nuit-de-l-info/>
- Accès direct au fil : <https://malak1103.github.io/Nuit-de-l-info/#reports>

Le workflow GitHub Pages publie le contenu de `public/` à chaque push, quelle
que soit la branche, ou peut être lancé manuellement depuis l’onglet **Actions**.
Dans les réglages du dépôt, choisir **Settings → Pages → Build and deployment →
Source: GitHub Actions**. Le lien du site de projet inclut le nom du dépôt ;
`https://malak1103.github.io/` est la racine du compte et n’est pas l’adresse
de ce projet.

### Architecture P2P

Pour ce défi, seule l’application statique `public/` est nécessaire. Chaque
navigateur stocke les signalements dans IndexedDB. PeerJS établit un canal de
données WebRTC : les signalements et la copie initiale du fil circulent dans
ce canal entre navigateurs. Le serveur public PeerJS Cloud sert à la
**signalisation uniquement** (découverte et négociation de connexion). Il ne
reçoit pas le contenu des observations. Le CDN jsDelivr distribue la
bibliothèque PeerJS au chargement.

Le pair qui crée le cercle en est l’hôte et diffuse les nouveaux signalements
aux membres connectés. Il doit rester en ligne. Il n’y a ni API ni base
distante dans ce parcours. L’API Express et SQLite décrites plus haut
appartiennent à une interface d’administration distincte ; elles ne sont pas
utilisées pour transmettre les observations P2P.

### Temps et code économisés

Dans ce prototype, le parcours collaboratif s’appuie sur quelques fonctions
JavaScript côté navigateur pour la persistance, le cercle, la synchronisation
et les formulaires (`public/app.js`). Aucun endpoint, schéma SQL, migration,
service de synchronisation, déploiement d’API ou hébergement applicatif n’est
nécessaire pour cette partie. À titre d’estimation de cadrage et non de mesure
comparative, un prototype client-serveur équivalent demanderait aussi à prévoir
une API de création/liste, la base et sa configuration, puis les échanges
temps réel (environ une demi-journée à deux journées selon l’outillage et le
niveau de finition). Ici la suppression de ces éléments permet de concentrer
le prototype sur le parcours navigateur. Cette estimation n’inclut ni
l’interface, ni la validation, ni la modération, qui restent nécessaires dans
les deux approches.

### Coût d’infrastructure

Pour la démonstration, l’application est un site statique publiable sur GitHub
Pages sans serveur applicatif WaveGuard ni base hébergée : le coût
d’infrastructure applicative visé est donc **0 €**. PeerJS Cloud et jsDelivr
sont des services externes utilisés pour la signalisation et la distribution
de la bibliothèque ; ils ont leurs propres conditions et disponibilités. Le
projet n’a pas configuré de relais TURN. Aucun coût de service externe n’est
présenté comme garanti ou maîtrisé par WaveGuard.

### Pouvoir des utilisateurs et limites

- Une copie locale IndexedDB reste sur chaque appareil et peut être exportée
  en JSON. Il n’y a pas de sauvegarde centrale : effacer les données du
  navigateur efface cette copie.
- Le code de cercle permet de rejoindre l’hôte, mais ne prouve pas l’identité
  des membres. Partagez-le uniquement avec les personnes de confiance.
- Les pairs peuvent publier des informations fausses. La suppression est
  locale à l’appareil ; elle ne retire pas les copies déjà reçues par les
  autres membres.
- L’hôte doit garder sa page ouverte pour accueillir le cercle. S’il part, les
  nouveaux membres ne peuvent plus le rejoindre. Les connexions WebRTC peuvent
  échouer selon le réseau ou le pare-feu, faute de relais TURN configuré.
- Le service de signalisation, le CDN et l’hôte forment des dépendances. Le
  prototype ne fournit ni identité vérifiée, ni modération partagée, ni garantie
  de conservation. Une observation citoyenne n’est pas une analyse officielle
  de la qualité de l’eau.

### Démonstration en deux navigateurs

1. Servir `public/` en HTTPS ou sur `localhost` (WebRTC et IndexedDB exigent un
   contexte sécurisé dans les navigateurs modernes).
2. Dans le premier navigateur, cliquer sur **Créer un cercle** et transmettre
   le code affiché.
3. Dans un second navigateur, cliquer sur **Rejoindre un cercle**, saisir le
   code, puis créer une observation pour vérifier sa réception.
