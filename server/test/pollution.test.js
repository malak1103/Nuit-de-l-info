import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";

process.env.DATABASE_PATH = ":memory:";
const { default: app } = await import("../src/app.js");
const pollution = await import("../src/modules/pollution/pollution.service.js");
const { executeTerminalCommand } = await import("../src/modules/terminal/terminal.service.js");

test("SQLite : les signalements persistent après fermeture et réouverture", () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "waveguard-db-test-"));
  const databasePath = join(temporaryDirectory, "persistence.sqlite");
  const serverDirectory = fileURLToPath(new URL("..", import.meta.url));
  const script = `
    import * as service from './src/modules/pollution/pollution.service.js';
    if (process.env.DB_TEST_MODE === 'write') {
      const report = service.createPollutionReport({ spotId: 'persist-test', type: 'dechet', description: 'Durable' });
      console.log(report.id);
    } else {
      console.log(JSON.stringify(service.listPollutionReports({ spotId: 'persist-test' })));
    }
  `;

  try {
    const run = mode => execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      cwd: serverDirectory,
      encoding: "utf8",
      env: { ...process.env, DATABASE_PATH: databasePath, DB_TEST_MODE: mode }
    }).trim();
    const createdId = run("write");
    const persistedReports = JSON.parse(run("read"));
    assert.equal(persistedReports.length, 1);
    assert.equal(persistedReports[0].id, createdId);
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test("signalements : création, filtre par spot, statut et validation", () => {
  pollution.clearPollutionReports();
  const first = pollution.createPollutionReport({ spotId: "plage-a", type: "dechet", description: "Bouteille" });
  pollution.createPollutionReport({ spotId: "plage-b", type: "chimique", description: "Irisations" });

  assert.equal(first.status, "nouveau");
  assert.equal(pollution.listPollutionReports({ spotId: "plage-a" }).length, 1);
  assert.equal(pollution.updatePollutionStatus(first.id, "en_cours").status, "en_cours");
  assert.throws(() => pollution.updatePollutionStatus(first.id, "fantaisie"), { status: 400 });
  assert.throws(() => pollution.createPollutionReport({}), { status: 400 });
  assert.equal(pollution.getPollutionReport("absent"), null);
  pollution.clearPollutionReports();
});

test("terminal : seules les commandes autorisées sont exécutées", () => {
  pollution.clearPollutionReports();
  const report = pollution.createPollutionReport({ spotId: "plage-a", type: "autre", description: "Mousse" });
  assert.equal(executeTerminalCommand({ command: "pollution.get", args: { id: report.id } }).id, report.id);
  assert.throws(() => executeTerminalCommand({ command: "process.exit", args: {} }), { status: 400 });
  pollution.clearPollutionReports();
});

test("API HTTP : création, consultation par spot et modification du statut", async t => {
  pollution.clearPollutionReports();
  const server = http.createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const createdResponse = await fetch(`${baseUrl}/api/pollution`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ spotId: "plage-http", type: "dechet", description: "Filet" })
  });
  assert.equal(createdResponse.status, 201);
  const { data: report } = await createdResponse.json();

  const detailResponse = await fetch(`${baseUrl}/api/pollution/${report.id}`);
  assert.equal(detailResponse.status, 200);
  assert.equal((await detailResponse.json()).data.id, report.id);

  const listResponse = await fetch(`${baseUrl}/api/pollution?spotId=plage-http`);
  assert.equal((await listResponse.json()).count, 1);

  const invalidStatusResponse = await fetch(`${baseUrl}/api/pollution/${report.id}/status`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "pas-un-statut" })
  });
  assert.equal(invalidStatusResponse.status, 400);

  const statusResponse = await fetch(`${baseUrl}/api/pollution/${report.id}/status`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "traite" })
  });
  assert.equal((await statusResponse.json()).data.status, "traite");

  const missingResponse = await fetch(`${baseUrl}/api/pollution/inconnu`);
  assert.equal(missingResponse.status, 404);

  const helpResponse = await fetch(`${baseUrl}/api/terminal/help`);
  assert.equal(helpResponse.status, 200);
  assert.match(await helpResponse.text(), /pollution\.list/);

  const cliResponse = await fetch(`${baseUrl}/api/terminal/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ command: "pollution.list", args: { spotId: "plage-http" } })
  });
  assert.equal((await cliResponse.json()).data.length, 1);

  const terminalGetResponse = await fetch(`${baseUrl}/api/terminal/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ command: "pollution.get", args: { id: report.id } })
  });
  assert.equal((await terminalGetResponse.json()).data.id, report.id);

  const terminalStatusResponse = await fetch(`${baseUrl}/api/terminal/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ command: "pollution.status", args: { id: report.id, status: "en_cours" } })
  });
  assert.equal((await terminalStatusResponse.json()).data.status, "en_cours");

  const forbiddenCommandResponse = await fetch(`${baseUrl}/api/terminal/commands`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ command: "shell.exec", args: { command: "whoami" } })
  });
  assert.equal(forbiddenCommandResponse.status, 400);
  pollution.clearPollutionReports();
});

test("API HTTP : un JSON mal formé renvoie une erreur JSON compréhensible", async t => {
  const server = http.createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/pollution`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{\\\"spotId\\\":}"
  });
  assert.equal(response.status, 400);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await response.json(), {
    success: false,
    message: "Corps JSON invalide. Vérifiez les guillemets et les virgules."
  });
});

test("Défi Niort Tech : pages HTML et terminal partagent les mêmes données", async t => {
  pollution.clearPollutionReports();
  const server = http.createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const terminalHeaders = { "user-agent": "curl/8.7.1", accept: "*/*" };
  const rootResponse = await fetch(baseUrl, { headers: terminalHeaders });
  assert.equal(rootResponse.status, 200);
  assert.match(rootResponse.headers.get("content-type"), /text\/plain; charset=utf-8/);
  const rootText = await rootResponse.text();
  assert.doesNotMatch(rootText, /<html|<!doctype/i);
  assert.match(rootText, /WAVEGUARD/);
  assert.match(rootText, /curl -sL/);
  assert.ok(rootText.replace(/\u001b\[[0-9;]*m/g, "").split("\n").every(line => line.length <= 80));

  const browserHeaders = { "user-agent": "Mozilla/5.0", accept: "text/html,application/xhtml+xml" };
  const browserRoot = await fetch(baseUrl, { headers: browserHeaders });
  assert.match(browserRoot.headers.get("content-type"), /text\/html/);
  assert.match(await browserRoot.text(), /<!doctype html>/i);

  for (const path of ["/spots", "/pollution", "/stats"]) {
    const terminalPage = await fetch(`${baseUrl}${path}`, { headers: terminalHeaders });
    assert.equal(terminalPage.status, 200, `${path} accessible en terminal`);
    assert.match(terminalPage.headers.get("content-type"), /text\/plain; charset=utf-8/);
    const terminalText = (await terminalPage.text()).replace(/\u001b\[[0-9;]*m/g, "");
    assert.ok(terminalText.split("\n").every(line => line.length <= 80), `${path} respecte les 80 colonnes`);
    const browserPage = await fetch(`${baseUrl}${path}`, { headers: browserHeaders });
    assert.match(browserPage.headers.get("content-type"), /text\/html/);
  }

  const createdResponse = await fetch(`${baseUrl}/pollution`, {
    method: "POST",
    headers: {
      ...terminalHeaders,
      "content-type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({ spotId: "north-point", type: "dechet", description: "Sac observe depuis curl" })
  });
  assert.equal(createdResponse.status, 201);
  assert.match(createdResponse.headers.get("content-type"), /text\/plain/);
  assert.match(await createdResponse.text(), /Signalement enregistre/);

  const spotPage = await fetch(`${baseUrl}/pollution?spotId=north-point`, { headers: terminalHeaders });
  assert.match(await spotPage.text(), /Sac observe depuis curl/);
  const spotsPage = await fetch(`${baseUrl}/spots`, { headers: terminalHeaders });
  assert.match(await spotsPage.text(), /north-point/);

  const terminalReports = await fetch(`${baseUrl}/pollution`, { headers: terminalHeaders });
  assert.match(await terminalReports.text(), /Sac observe depuis curl/);
  const browserReports = await fetch(`${baseUrl}/pollution`, { headers: browserHeaders });
  assert.match(await browserReports.text(), /Sac observe depuis curl/);

  const browserPost = await fetch(`${baseUrl}/pollution`, {
    method: "POST",
    headers: { ...browserHeaders, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ spotId: "north-point", type: "autre", description: "Observation depuis le navigateur" }),
    redirect: "manual"
  });
  assert.equal(browserPost.status, 303);
  assert.equal(browserPost.headers.get("location"), "/pollution?created=1");
  const browserAfterPost = await fetch(`${baseUrl}/pollution?created=1`, { headers: browserHeaders });
  const browserAfterPostHtml = await browserAfterPost.text();
  assert.match(browserAfterPostHtml, /Signalement enregistre/);
  assert.match(browserAfterPostHtml, /Observation depuis le navigateur/);
  pollution.clearPollutionReports();
});

test("WebSocket : rejoint un salon et relaie le signal au pair", async t => {
  const server = http.createServer(app);
  const wss = (await import("../src/modules/realtime/signaling.js")).attachSignaling(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `ws://127.0.0.1:${server.address().port}/ws/signaling`;
  const first = new WebSocket(url);
  const second = new WebSocket(url);
  t.after(async () => {
    first.close();
    second.close();
    await new Promise(resolve => wss.close(resolve));
    await new Promise(resolve => server.close(resolve));
  });
  await Promise.all([once(first, "open"), once(second, "open")]);

  const invalidJoin = once(first, "message");
  first.send(JSON.stringify({ type: "join", room: " " }));
  assert.deepEqual(JSON.parse((await invalidJoin)[0].toString()), {
    type: "error",
    message: "Nom de salon invalide."
  });

  first.send(JSON.stringify({ type: "join", room: "spot-a" }));
  second.send(JSON.stringify({ type: "join", room: "spot-a" }));
  await Promise.all([once(first, "message"), once(second, "message")]);

  for (const [type, payload] of [
    ["offer", { sdp: "offer-test" }],
    ["answer", { sdp: "answer-test" }],
    ["ice-candidate", { candidate: "candidate-test" }]
  ]) {
    const received = once(second, "message");
    first.send(JSON.stringify({ type, room: "spot-a", payload }));
    const [raw] = await received;
    assert.deepEqual(JSON.parse(raw.toString()), { type, room: "spot-a", payload });
  }

  const invalidType = once(first, "message");
  first.send(JSON.stringify({ type: "shell", room: "spot-a" }));
  assert.deepEqual(JSON.parse((await invalidType)[0].toString()), {
    type: "error",
    message: "Type de signal inconnu."
  });

  const wrongRoom = once(first, "message");
  first.send(JSON.stringify({ type: "offer", room: "autre-spot", payload: {} }));
  assert.deepEqual(JSON.parse((await wrongRoom)[0].toString()), {
    type: "error",
    message: "Rejoignez d'abord le salon cible."
  });
});
