// The built app on a free port with a real PostgreSQL, and a stand-in identity service and tracking cell on
// another: cookie -> session row -> public route -> internal route -> signed request to identity -> cell.
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { createVerify, generateKeyPairSync, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { root, skip, client, prismaCli, freshDatabase } = require('../helpers/database.cjs');
const { makeCellFixture } = require('../helpers/cell-fixture.cjs');

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const nextCli = require.resolve('next/dist/bin/next');
// Made up for each run: the stand-in identity service hands it out and the stand-in cell expects it back.
const issued = randomUUID();
const cookies = { alice: randomUUID(), bob: randomUUID(), mallory: randomUUID() };

const cellData = { items: [], trackings: [], logs: [] };
const cell = makeCellFixture({ getDb: () => cellData });
let cellCalls = 0;

async function standIn(request, response) {
  const send = (status, body) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  let raw = '';
  for await (const chunk of request) raw += chunk;
  const url = new URL(request.url, 'http://stand-in');
  if (url.pathname === '/v1/token') {
    const [head, claims, signature] = (new URLSearchParams(raw).get('client_assertion') ?? '..').split('.');
    const signed = createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, Buffer.from(signature, 'base64url'));
    return signed ? send(200, { access_token: issued, expires_in: 600 }) : send(401, { error: 'invalid_client' });
  }
  cellCalls += 1;
  if (request.headers.authorization !== `Bearer ${issued}`) return send(401, { error: 'unauthorized' });
  const match = url.pathname.match(/^\/cell\/v1\/users\/([^/]+)\/tracking(?:\/([^/]+))?$/);
  if (!match) return send(404, { error: 'not_found' });
  const [, userId, itemId] = match.map((part) => part && decodeURIComponent(part));
  const body = raw ? JSON.parse(raw) : undefined;
  if (request.method === 'GET') {
    const list = await cell.list(userId);
    return send(list.status, { items: list.body, next_cursor: null });
  }
  const answer = request.method === 'POST' ? await cell.add(userId, body)
    : request.method === 'PUT' ? await cell.update(userId, itemId, body) : await cell.remove(userId, itemId);
  return send(answer.status, answer.body);
}

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

let database;
let db;
let services;
let app;
let origin;
let log = '';

before(async () => {
  if (skip) return;
  // `npm test` has already built the app for the browser tests; a run on its own builds it here.
  if (!fs.existsSync(path.join(root, '.next', 'BUILD_ID'))) {
    execFileSync(process.execPath, [nextCli, 'build'], { cwd: root, stdio: 'ignore' });
  }
  database = await freshDatabase();
  prismaCli(['migrate', 'deploy'], database.url);
  db = client(database.url);
  for (const id of ['alice', 'bob']) {
    await db.user.create({ data: { id, email: `${id}@example.com` } });
    await db.session.create({ data: { sessionToken: cookies[id], userId: id, expires: new Date(Date.now() + 3_600_000) } });
  }
  services = http.createServer((request, response) => {
    standIn(request, response).catch(() => response.destroy());
  });
  const servicesUrl = `http://127.0.0.1:${await listen(services)}`;
  const probe = http.createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  origin = `http://localhost:${port}`;
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
    DATABASE_URL: database.url,
    NEXTAUTH_URL: origin,
    INTERNAL_API_ORIGIN: `http://127.0.0.1:${port}`,
    TRACKING_IDENTITY_ISSUER: servicesUrl,
    TRACKING_API_URL: `${servicesUrl}/cell`,
  };
  for (const name of ['NEXTAUTH_SECRET', 'INTERNAL_API_SECRET']) env[name] = randomUUID();
  env.TRACKING_CLIENT_PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' });
  app = spawn(process.execPath, [nextCli, 'start', '-p', String(port)], { cwd: root, env });
  app.stdout.on('data', (chunk) => { log += chunk; });
  app.stderr.on('data', (chunk) => { log += chunk; });
  for (let i = 0; i < 120; i += 1) {
    const up = await fetch(`${origin}/api/health`).then((r) => r.ok, () => false);
    if (up) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`the app did not start:\n${log}`);
});

after(async () => {
  app?.kill();
  services?.close();
  services?.closeAllConnections();
  await db?.$disconnect();
  await database?.drop();
});

async function api(user, method = 'GET', body, query = '') {
  const response = await fetch(`${origin}/api/tracking${query}`, {
    method,
    headers: {
      ...(user ? { cookie: `next-auth.session-token=${cookies[user]}` } : {}),
      ...(body ? { origin, 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

test('without a session row nothing reaches the tracking cell', { skip }, async () => {
  const calls = cellCalls;
  assert.equal((await api(null)).status, 401);
  assert.equal((await api('mallory')).status, 401);
  assert.equal(cellCalls, calls);
});

test('a signed-in user adds, reads, completes and removes an item; another user can do none of it to theirs', { skip }, async () => {
  const added = await api('alice', 'POST', { title: 'Made-up novel', category: 'BOOK' });
  assert.equal(added.status, 201, `${JSON.stringify(added.body)}\n${log}`);
  assert.equal('meta' in added.body, false);
  const { itemId } = added.body;

  assert.deepEqual((await api('alice')).body.map((item) => item.title), ['Made-up novel']);
  assert.deepEqual((await api('bob')).body, []);
  assert.equal((await api('bob', 'GET', undefined, '?userId=alice')).status, 403);
  assert.equal((await api('bob', 'PUT', { itemId, status: 'DROPPED' })).status, 404);
  assert.equal((await api('bob', 'DELETE', { itemId })).status, 404);

  const done = await api('alice', 'PUT', { itemId, status: 'COMPLETED' });
  assert.equal(done.status, 200);
  assert.equal(done.body.status, 'COMPLETED');
  assert.equal((await api('alice')).body[0].userTrackings[0].status, 'COMPLETED');

  assert.equal((await api('alice', 'DELETE', { itemId })).status, 200);
  assert.deepEqual((await api('alice')).body, []);
});

test('deleting the session row signs the user out at once', { skip }, async () => {
  assert.equal((await api('bob')).status, 200);
  await db.session.delete({ where: { sessionToken: cookies.bob } });
  assert.equal((await api('bob')).status, 401);
});
