const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { root, skip, client, prismaCli, freshDatabase } = require('../helpers/database.cjs');

test('the migrations build an empty database with everything schema.prisma asks for', { skip }, async () => {
  const database = await freshDatabase();
  try {
    prismaCli(['migrate', 'deploy'], database.url);
    // The old tracking tables stay as a rollback copy (SPEC-003), so the difference may drop, never add or alter.
    const missing = prismaCli(['migrate', 'diff', '--from-url', database.url,
      '--to-schema-datamodel', 'prisma/schema.prisma', '--script'], database.url);
    assert.doesNotMatch(missing, /\bCREATE\b|\bADD\b|ALTER COLUMN/);
  } finally {
    await database.drop();
  }
});

test('the sign-in migration keeps the users and tracking rows of a database that already has them', { skip }, async () => {
  const database = await freshDatabase();
  const first = fs.mkdtempSync(path.join(os.tmpdir(), 'tracking-first-migration-'));
  const db = client(database.url);
  try {
    fs.cpSync(path.join(root, 'prisma', 'schema.prisma'), path.join(first, 'schema.prisma'));
    for (const part of ['0_init', 'migration_lock.toml']) {
      fs.cpSync(path.join(root, 'prisma', 'migrations', part), path.join(first, 'migrations', part), { recursive: true });
    }
    prismaCli(['migrate', 'deploy', '--schema', path.join(first, 'schema.prisma')], database.url);
    await db.$executeRawUnsafe(`INSERT INTO "User" (id, email, name, "updatedAt") VALUES ('u1', 'old@example.com', 'Old', now())`);
    await db.$executeRawUnsafe(`INSERT INTO "TrackingItem" (id, title, category, "updatedAt") VALUES ('i1', 'Made-up', 'BOOK', now())`);
    await db.$executeRawUnsafe(`INSERT INTO "UserTracking" (id, "userId", "itemId", "updatedAt") VALUES ('t1', 'u1', 'i1', now())`);

    prismaCli(['migrate', 'deploy'], database.url);

    const user = await db.user.findUnique({ where: { id: 'u1' } });
    assert.deepEqual([user.email, user.name, user.emailVerified], ['old@example.com', 'Old', null]);
    const rows = await db.$queryRawUnsafe(`SELECT "userId", "itemId" FROM "UserTracking"`);
    assert.deepEqual(rows, [{ userId: 'u1', itemId: 'i1' }]);
  } finally {
    await db.$disconnect();
    fs.rmSync(first, { recursive: true, force: true });
    await database.drop();
  }
});

test('the database itself keeps sign-in rows unique and removes them with their user', { skip }, async () => {
  const database = await freshDatabase();
  const db = client(database.url);
  try {
    prismaCli(['migrate', 'deploy'], database.url);
    // A provider may share no address: two such users are fine, the same address twice is not.
    await db.user.create({ data: { id: 'a', email: null } });
    await db.user.create({ data: { id: 'b', email: null } });
    await db.user.create({ data: { id: 'c', email: 'c@example.com' } });
    await assert.rejects(db.user.create({ data: { email: 'c@example.com' } }), { code: 'P2002' });

    const account = { type: 'oauth', provider: 'github', providerAccountId: '1001' };
    await db.account.create({ data: { ...account, userId: 'a' } });
    await assert.rejects(db.account.create({ data: { ...account, userId: 'b' } }), { code: 'P2002' });
    const expires = new Date(Date.now() + 60_000);
    await db.session.create({ data: { sessionToken: 'row-a', userId: 'a', expires } });
    await assert.rejects(db.session.create({ data: { sessionToken: 'row-x', userId: 'nobody', expires } }), { code: 'P2003' });

    await db.user.delete({ where: { id: 'a' } });
    assert.equal(await db.account.count(), 0);
    assert.equal(await db.session.count(), 0);
  } finally {
    await db.$disconnect();
    await database.drop();
  }
});
