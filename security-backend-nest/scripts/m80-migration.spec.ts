/**
 * Migration 80 (AddCompanyVerificationRecords1720900000030, S4-003 structured company verification evidence)
 * certification, on a DISPOSABLE local database populated at Migration 79.
 *
 *   M80-01  identifier and order: 80 files, 1720900000030 follows 79 and is the last; a 79 database applies exactly 80
 *   M80-02  one new table; companies.verificationStatus is not changed; approved/suspended rows without a record
 *           are marked legacyEvidenceReviewRequired; pending companies are not auto-flagged
 *   M80-03  no semantic entity-to-migration drift about the new table
 *   M80-04  down() drops the table and restores the 79 schema; up() again recreates the same backfill flags
 *   M80-05  a fresh database migrates 0 → 80
 *
 * Needs M80_MIGRATION_DATABASE_URL pointing at a DISPOSABLE local database — it drops the schema.
 */
process.env.TZ = 'UTC';

import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { DataSource } from 'typeorm';
import { appEntities } from '../src/database/entities';

const url = process.env.M80_MIGRATION_DATABASE_URL;
if (!url) throw new Error('M80_MIGRATION_DATABASE_URL is required (disposable database)');
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('M80 database must be local');

const MIGRATION_79 = 'AddGuardEmailCorrection1720900000026';
const MIGRATION_80 = 'AddCompanyVerificationRecords1720900000030';
const TABLE = 'company_verification_records';

let passed = 0;
const failures: string[] = [];
const test = async (id: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${id}`);
  } catch (error) {
    failures.push(id);
    console.log(`FAIL  ${id}\n      ${String((error as Error)?.stack ?? error).split('\n').slice(0, 8).join('\n      ')}`);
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

  const at79 = source(1720900000026);
  await at79.initialize();
  await at79.query('DROP SCHEMA public CASCADE');
  await at79.query('CREATE SCHEMA public');
  await at79.runMigrations({ transaction: 'each' });
  const user = async (email: string) =>
    (await at79.query(`INSERT INTO users (email,"passwordHash",role,status,"isEmailVerified") VALUES ($1,'x','company','active',true) RETURNING id`, [email]))[0].id;
  const insertCompany = async (label: string, status: string, decided: boolean) => {
    const owner = await user(`m80.${label}@example.invalid`);
    const [c] = await at79.query(
      `INSERT INTO companies ("userId",name,"companyNumber",address,"contactDetails","verificationStatus","verificationDecidedAt")
       VALUES ($1,$2,$3,'1 Way','ops',$4,$5) RETURNING id, "verificationStatus" s`,
      [owner, `M80 ${label} Ltd`, `8000000${label.length}`, status, decided ? new Date() : null],
    );
    return c;
  };
  const legacyApproved = await insertCompany('legacy', 'approved', false);
  const decidedApproved = await insertCompany('decided', 'approved', true);
  const pending = await insertCompany('pending', 'pending_verification', false);
  const suspended = await insertCompany('suspended', 'suspended', true);
  const beforeStatuses = (await at79.query(`SELECT id, "verificationStatus" s FROM companies ORDER BY id`)).map((r: any) => [r.id, r.s]);
  await at79.destroy();

  const ds = source(1720900000030, appEntities);
  await ds.initialize();
  const q = (sql: string, params: unknown[] = []) => ds.query(sql, params);
  const ledger = async () => (await q('SELECT name FROM typeorm_migrations ORDER BY id')).map((r: any) => r.name as string);

  try {
    await test('M80-01-IDENTIFIER-AND-ORDER', async () => {
      assert.equal(allFiles.length, 80, 'exactly 80 migration files');
      assert.equal(allFiles[78], '1720900000026-AddGuardEmailCorrection.ts', 'Migration 79 comes just before 80');
      assert.equal(allFiles[79], '1720900000030-AddCompanyVerificationRecords.ts', 'Migration 80 = 1720900000030 and is the last');
      assert.equal((await ledger()).at(-1), MIGRATION_79);
      const applied = await ds.runMigrations({ transaction: 'each' });
      assert.deepEqual(applied.map((m) => m.name), [MIGRATION_80]);
      assert.equal((await ledger()).length, 80);
    });

    await test('M80-02-ADDITIVE-NO-STATUS-MUTATION', async () => {
      const tables = (await q(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`)).map((r: any) => r.tablename);
      assert.ok(tables.includes(TABLE), 'the verification records table exists');
      const afterStatuses = (await q(`SELECT id, "verificationStatus" s FROM companies ORDER BY id`)).map((r: any) => [r.id, r.s]);
      assert.deepEqual(afterStatuses, beforeStatuses, 'live verificationStatus rows are unchanged');
      const rows = await q(`SELECT "companyId", "legacyEvidenceReviewRequired" f, "evidenceVerified" e FROM "${TABLE}" ORDER BY "companyId"`);
      const byId = Object.fromEntries(rows.map((r: any) => [r.companyId, r]));
      assert.equal(byId[legacyApproved.id].f, true);
      assert.equal(byId[decidedApproved.id].f, true, 'existing approved companies need evidence review');
      assert.equal(byId[suspended.id].f, true);
      assert.equal(byId[pending.id], undefined, 'pending companies are not given a backfill record');
      assert.equal(byId[legacyApproved.id].e, false);
    });

    await test('M80-03-NO-DRIFT', async () => {
      const drift = (await ds.driver.createSchemaBuilder().log()).upQueries.map((x) => x.query);
      const ours = drift.filter((x) => /company_verification_records/.test(x) &&
        /CREATE TABLE|DROP TABLE|ALTER TABLE.*ADD "|ALTER TABLE.*DROP COLUMN|ALTER TABLE.*ALTER COLUMN/i.test(x));
      assert.deepEqual(ours, [], `entity and Migration 80 disagree:\n${ours.join('\n')}`);
    });

    await test('M80-04-DOWN-AND-UP-AGAIN', async () => {
      await ds.undoLastMigration({ transaction: 'each' });
      assert.equal((await ledger()).at(-1), MIGRATION_79);
      assert.equal((await q(`SELECT to_regclass('public.${TABLE}') r`))[0].r, null);
      const restored = (await q(`SELECT id, "verificationStatus" s FROM companies ORDER BY id`)).map((r: any) => [r.id, r.s]);
      assert.deepEqual(restored, beforeStatuses, 'down() leaves company verification statuses unchanged');
      await ds.runMigrations({ transaction: 'each' });
      assert.equal((await ledger()).at(-1), MIGRATION_80);
      assert.equal(Number((await q(`SELECT count(*) n FROM "${TABLE}" WHERE "legacyEvidenceReviewRequired" = true`))[0].n), 3);
    });
  } finally {
    await ds.destroy();
  }

  await test('M80-05-FRESH-DATABASE', async () => {
    const fresh = source(1720900000030, appEntities);
    await fresh.initialize();
    try {
      await fresh.query('DROP SCHEMA public CASCADE');
      await fresh.query('CREATE SCHEMA public');
      const applied = await fresh.runMigrations({ transaction: 'each' });
      assert.equal(applied.length, 80);
      assert.equal(applied.at(-1)?.name, MIGRATION_80);
    } finally {
      await fresh.destroy();
    }
  });

  console.log(JSON.stringify({ event: 'm80_migration_certified', passed, failed: failures.length }));
  if (failures.length) {
    console.log(`FAILED: ${failures.join(', ')}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
