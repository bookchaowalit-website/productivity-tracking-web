// A throwaway PostgreSQL database for one test. Only a server on this machine is ever used, so a test cannot
// touch a real database; without one the tests are skipped and say why (CI starts one and allows no skip).
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');

const root = path.resolve(__dirname, '..', '..');
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

function serverUrl() {
  if (!process.env.DATABASE_URL) return null;
  const url = new URL(process.env.DATABASE_URL);
  return LOOPBACK.has(url.hostname) ? url : null;
}

const skip = serverUrl() ? false : 'needs a disposable PostgreSQL on this machine in DATABASE_URL';

const client = (url) => new PrismaClient({ datasources: { db: { url } } });

function prismaCli(args, url) {
  return execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), ...args],
    { cwd: root, env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8', stdio: 'pipe' });
}

async function freshDatabase() {
  const server = serverUrl();
  const name = `tracking_test_${process.pid}_${Date.now()}`;
  const admin = client(server.href);
  await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  const url = new URL(server);
  url.pathname = `/${name}`;
  return {
    url: url.href,
    async drop() {
      await admin.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
      await admin.$disconnect();
    },
  };
}

module.exports = { root, skip, client, prismaCli, freshDatabase };
