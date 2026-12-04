# WaveGuard — défi P2P AXOPEN

WaveGuard est une veille citoyenne du littoral. Les signalements se partagent
directement entre navigateurs, sans passer par l’API du dépôt.

## Démonstration

- Dépôt : <https://github.com/malak1103/Nuit-de-l-info/tree/p2p>
- Site de projet (après activation de Pages et déploiement réussi) :
  <https://malak1103.github.io/Nuit-de-l-info/>
- Fil des signalements : <https://malak1103.github.io/Nuit-de-l-info/#reports>

Le workflow `.github/workflows/pages.yml` publie `public/` avec GitHub Pages.
Dans **Settings → Pages**, la source doit être **GitHub Actions**. La branche
`p2p` doit aussi être autorisée par l’environnement `github-pages` si celui-ci
restreint les branches déployables.

## Essayer le P2P

1. Ouvrir le site dans deux navigateurs ou profils distincts.
2. Dans le premier, choisir **Créer un cercle** et copier le code affiché.
3. Dans le second, choisir **Rejoindre un cercle** et entrer ce code.
4. Publier un signalement : il doit apparaître sur les deux appareils.

L’application peut aussi être servie localement depuis `public/`. Utiliser
HTTPS ou `localhost`, nécessaires aux API navigateur employées.

## Architecture et rôle des services

- **IndexedDB** conserve une copie locale des signalements sur chaque appareil.
- **PeerJS / WebRTC** transporte le fil initial et les nouveaux signalements
  directement entre navigateurs sur un canal de données.
- **PeerJS Cloud** sert à la signalisation : il aide les pairs à se trouver et
  à négocier la connexion. Il ne reçoit pas le contenu des signalements.
- **jsDelivr** fournit la bibliothèque PeerJS au chargement de la page.
- **GitHub Pages** sert les fichiers statiques. L’API Express du dépôt n’est
  pas utilisée par le parcours collaboratif P2P.

Le créateur du cercle est l’hôte et relaie les signalements entre les membres
connectés. Le relais est un navigateur participant, pas un serveur WaveGuard.
Les deux personnes doivent ouvrir la même version HTTPS du site ; l’hôte garde
sa page ouverte et partage le code affiché.

## Temps, code et coût

La logique collaborative du prototype est côté navigateur, dans
`public/app.js` : stockage local, création/rejointure de cercle, échange du
fil et publication de signalements. Il n’y a pas d’endpoint ni de schéma de
base à écrire pour ces échanges. À titre d’estimation, un POC client-serveur
équivalent demanderait environ **150 à 300 lignes de code serveur** (API,
persistance et diffusion temps réel) et **une demi-journée à deux journées**
de travail supplémentaire, selon l’outillage et la finition. C’est une
estimation de cadrage, pas une mesure chronométrée ni un benchmark.

L’hébergement WaveGuard visé est un site statique sur GitHub Pages, sans
serveur applicatif ni base hébergée : **0 € de serveur WaveGuard** pour cette
démonstration. La signalisation PeerJS Cloud et le CDN jsDelivr restent des
dépendances externes, dont la disponibilité et les conditions ne sont pas
contrôlées par le projet. Aucun relais TURN n’est configuré.

## Limites et contrôle des données

- Chaque membre garde sa propre copie locale. Effacer les données du
  navigateur efface cette copie ; il n’existe pas de sauvegarde centrale.
- L’hôte doit rester connecté pour accueillir des membres. Les connexions
  WebRTC direct peuvent échouer selon les pare-feux, VPN ou NAT des deux
  réseaux. Le serveur PeerJS sert à la signalisation ; le projet ne configure
  pas de relais TURN. Certains réseaux nécessitent un TURN pour permettre la
  connexion. Dans ce cas, l’interface affiche une erreur de connexion ; essaie
  un autre réseau pour la démonstration.
- Le code de cercle ne vérifie pas l’identité des membres. Une observation peut
  être fausse ; la modération est locale et la suppression d’une copie ne
  supprime pas celles déjà reçues par les autres.
- Le service de signalisation, le CDN et l’hôte sont des dépendances. Ces
  limites font que le réseau n’est pas entièrement autonome.
- Les observations citoyennes ne remplacent pas une analyse officielle de la
  qualité de l’eau.
