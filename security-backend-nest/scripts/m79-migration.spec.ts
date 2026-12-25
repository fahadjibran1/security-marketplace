/**
 * Migration 79 (AddGuardEmailCorrection1720900000026) certification, on a DISPOSABLE local database populated at 78.
 *
 * Needs M79_MIGRATION_DATABASE_URL pointing at a DISPOSABLE local database — it drops the schema.
 */
process.env.TZ = 'UTC';

import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { DataSource } from 'typeorm';
import { appEntities } from '../src/database/entities';

const url = process.env.M79_MIGRATION_DATABASE_URL;
if (!url) throw new Error('M79_MIGRATION_DATABASE_URL is required (disposable database)');
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('M79 database must be local');

const MIGRATION_78 = 'AddDemonstrationDesignation1720900000025';
const MIGRATION_79 = 'AddGuardEmailCorrection1720900000026';

let passed = 0;
const failures: string[] = [];
const test = async (id: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${id}`);
  } catch (error) {
    failures.push(id);
    console.log(`FAIL  ${id}\n      ${String((error as Error)?.stack ?? error).split('\n').slice(0, 6).join('\n      ')}`);
  }
};

async function main() {
  const path = require('node:path');
  const fs = require('node:fs');
  const migrationsDir = path.join(__dirname, '..', 'src', 'database', 'migrations');
  const allFiles: string[] = fs.readdirSync(migrationsDir).filter((f: string) => /\.ts$/.test(f)).sort();
  const upTo = (id: number) => allFiles.filter((f) => Number(f.split('-')[0]) <= id).map((f) => path.join(migrationsDir, f));
  const source = (id: number, entities: any[] = []) => new DataSource({
    type: 'postgres', url, entities, synchronize: false, dropSchema: false, migrations: upTo(id), migrationsTableName: 'typeorm_migrations', logging: false,
  });

  const at78 = source(1720900000025);
  await at78.initialize();
  await at78.query('DROP SCHEMA public CASCADE');
  await at78.query('CREATE SCHEMA public');
  await at78.runMigrations({ transaction: 'each' });
  await at78.destroy();

  const ds = source(1720900000026, appEntities);
  await ds.initialize();
  const q = (sql: string, params: unknown[] = []) => ds.query(sql, params);
  const ledger = async () => (await q('SELECT name FROM typeorm_migrations ORDER BY id')).map((r: any) => r.name as string);

  try {
    await test('M79-01-IDENTIFIER-AND-ORDER', async () => {
      assert.equal(allFiles.length, 80, 'exactly 80 migration files');
      assert.equal(allFiles[77], '1720900000025-AddDemonstrationDesignation.ts', 'Migration 78 comes just before 79');
      assert.equal(allFiles[78], '1720900000026-AddGuardEmailCorrection.ts', 'Migration 79 = 1720900000026');
      assert.equal(allFiles[79], '1720900000030-AddCompanyVerificationRecords.ts', 'Migration 80 = 1720900000030 and is the last');
      assert.equal((await ledger()).at(-1), MIGRATION_78);
      const applied = await ds.runMigrations({ transaction: 'each' });
      assert.deepEqual(applied.map((m) => m.name), [MIGRATION_79]);
      assert.equal((await ledger()).length, 79);
    });

    await test('M79-02-ADDITIVE-TABLE-AND-COLUMN', async () => {
      const columns = await q(`SELECT column_name FROM information_schema.columns WHERE table_name = 'user_verification_tokens' AND column_name = 'targetEmail'`);
      assert.equal(columns.length, 1);
      const tables = await q(`SELECT tablename FROM pg_tables WHERE tablename = 'guard_email_corrections'`);
      assert.equal(tables.length, 1);
    });

    await test('M79-03-NO-DRIFT', async () => {
      const drift = (await ds.driver.createSchemaBuilder().log()).upQueries.map((x) => x.query);
      // Migration 80 follows: its verification-records table is not drift at 79.
      const m80 = /company_verification_records/;
      const semantic = drift.filter((x) => !m80.test(x) &&
        /CREATE TABLE|DROP TABLE|CREATE TYPE|DROP TYPE|ALTER TYPE|ALTER TABLE.*ALTER COLUMN|ALTER TABLE.*DROP COLUMN|ALTER TABLE.*ADD "/i.test(x));
      assert.deepEqual(semantic, [], `semantic drift:\n${semantic.join('\n')}`);
    });

    await test('M79-04-DOWN-AND-UP-AGAIN', async () => {
      await ds.undoLastMigration({ transaction: 'each' });
      assert.equal((await ledger()).at(-1), MIGRATION_78);
      const tables = await q(`SELECT tablename FROM pg_tables WHERE tablename = 'guard_email_corrections'`);
      assert.equal(tables.length, 0);
      await ds.runMigrations({ transaction: 'each' });
      assert.equal((await ledger()).at(-1), MIGRATION_79);
    });
  } finally {
    await ds.destroy();
  }

  await test('M79-05-FRESH-DATABASE', async () => {
    const fresh = source(1720900000026, appEntities);
    await fresh.initialize();
    try {
      await fresh.query('DROP SCHEMA public CASCADE');
      await fresh.query('CREATE SCHEMA public');
      const applied = await fresh.runMigrations({ transaction: 'each' });
      assert.equal(applied.length, 79);
      assert.equal(applied.at(-1)?.name, MIGRATION_79);
    } finally {
      await fresh.destroy();
    }
  });

  console.log(JSON.stringify({ event: 'm79_migration_certified', passed, failed: failures.length }));
  if (failures.length) {
    console.log(`FAILED: ${failures.join(', ')}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
