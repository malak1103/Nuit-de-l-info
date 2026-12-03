# WaveGuard

WaveGuard records pollution observed during surf sessions. The same Express
application serves a browser interface and a terminal-friendly view selected
from the request headers. Both views use the same SQLite database.

## Run locally

Requires Node.js 22.13 or later (the deployment version is pinned to 24.22.1).

```powershell
cd server
npm install
npm run dev
```

Open `http://localhost:3000` in a browser. If port 3000 is already in use,
stop the other server or choose another port:

```powershell
$env:PORT = '3001'
npm run dev
```

## Challenge pages

- `/` - application home and terminal command index
- `/spots` - surf spots and observation counts
- `/pollution` - observations and a form to add one
- `/stats` - counts by status and pollution type

Browsers receive HTML. `curl` and clients that request plain text receive
UTF-8 terminal output formatted to 80 columns. A report submitted from either
view is visible in both and persists in `server/data/waveguard.sqlite`.

## Test

```powershell
npm test
```

## Three jury commands

Replace `https://votre-site.tld` with the deployed public address. The Express
server must be reachable over the Internet; static-only hosting cannot perform
the content negotiation or save reports.

```sh
curl -sL --max-time 10 https://votre-site.tld/
curl -sL --max-time 10 https://votre-site.tld/spots
curl -sL --max-time 10 -d 'spotId=cote-sauvage&type=dechet&description=sac' https://votre-site.tld/pollution
```
