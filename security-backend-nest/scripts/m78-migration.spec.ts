/**
 * Migration 78 (AddDemonstrationDesignation1720900000025, the demonstration designation) certification, on a DISPOSABLE
 * local database populated at Migration 77.
 *
 *   M78-01  the identifier and order: 78 files, 1720900000025 follows 77 and is the last; a database at 77 applies exactly 78
 *   M78-02  exactly two new columns (companies."isDemo" boolean NOT NULL DEFAULT false, guard_profiles."demoCompanyId"
 *           integer NULL); no other table, column, constraint, index or enum changed, and no existing value changed: every
 *           existing company reads false and every existing Guard null (all genuine)
 *   M78-03  no semantic entity-to-migration drift at 78, and none at all about the two columns
 *   M78-04  down() removes exactly the two columns; the schema and every row are as they were at 77; up() again is the same
 *   M78-05  rollback compatibility: the previous release's migrations find nothing to run on a 78 database, and its company
 *           and Guard INSERTs and reads (which never name the columns) still work, the new rows defaulting to genuine
 *   M78-06  a fresh, empty database migrates 0 → 78 in one run, ends at 78 with no drift about the columns
 *
 * Needs M78_MIGRATION_DATABASE_URL pointing at a DISPOSABLE local database — it drops the schema.
 */
process.env.TZ = 'UTC';

import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { DataSource } from 'typeorm';
import { appEntities } from '../src/database/entities';

const url = process.env.M78_MIGRATION_DATABASE_URL;
if (!url) throw new Error('M78_MIGRATION_DATABASE_URL is required (disposable database)');
if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error('M78 database must be local');

const MIGRATION_77 = 'AddPlatformAdminMfa1720900000024';
const MIGRATION_78 = 'AddDemonstrationDesignation1720900000025';
const NEW_COLUMNS: Array<[string, string]> = [['companies', 'isDemo'], ['guard_profiles', 'demoCompanyId']];
const isNew = (table: string, column: string) => NEW_COLUMNS.some(([t, c]) => t === table && c === column);
const ABOUT_78 = /"isDemo"|"demoCompanyId"/;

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

  // ── a populated database at 77: users, two companies (one approved), two Guards, a relationship ──
  const at77 = source(1720900000024);
  await at77.initialize();
  await at77.query('DROP SCHEMA public CASCADE');
  await at77.query('CREATE SCHEMA public');
  await at77.runMigrations({ transaction: 'each' });
  const user = async (email: string, role: string) =>
    (await at77.query(`INSERT INTO users (email,"passwordHash",role,status,"isEmailVerified") VALUES ($1,'x',$2,'active',true) RETURNING id`, [email, role]))[0].id;
  const companyIds: number[] = [];
  for (const i of [1, 2]) {
    const owner = await user(`m78.owner${i}@example.invalid`, 'company');
    const [c] = await at77.query(`INSERT INTO companies ("userId",name,"companyNumber",address,"contactDetails","verificationStatus")
      VALUES ($1,$2,$3,'1 Way','ops','approved') RETURNING id`, [owner, `M78 Co ${i}`, `7800000${i}`]);
    companyIds.push(c.id);
  }
  const guardIds: number[] = [];
  for (const i of [1, 2]) {
    const u = await user(`m78.guard${i}@example.invalid`, 'guard');
    const [g] = await at77.query(`INSERT INTO guard_profiles ("userId","fullName","siaLicenseNumber",phone) VALUES ($1,$2,$3,'07000000000') RETURNING id`,
      [u, `M78 Guard ${i}`, `780000000000000${i}`]);
    guardIds.push(g.id);
  }
  await at77.query(`INSERT INTO company_guards ("companyId","guardId",status,"relationshipType") VALUES ($1,$2,'ACTIVE','EMPLOYEE')`, [companyIds[0], guardIds[0]]);
  await at77.destroy();

  const ds = source(1720900000025, appEntities);
  await ds.initialize();
  const q = (sql: string, params: unknown[] = []) => ds.query(sql, params);
  const ledger = async () => (await q('SELECT name FROM typeorm_migrations ORDER BY id')).map((r: any) => r.name as string);
  const schema = async () => ({
    tables: (await q(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)).map((r: any) => r.tablename),
    columns: await q(`SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
       FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, column_name`),
    constraints: await q(`SELECT conrelid::regclass::text AS tbl, conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
       WHERE connamespace = 'public'::regnamespace AND conrelid <> 0 AND contype <> 'n' ORDER BY 1, 2`),
    indexes: await q(`SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1, 2`),
    enums: await q(`SELECT t.typname, e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid ORDER BY 1, e.enumsortorder`),
  });
  const without78 = (s: Awaited<ReturnType<typeof schema>>) => ({ ...s, columns: s.columns.filter((c: any) => !isNew(c.table_name, c.column_name)) });
  /** Every row of every table, hashed, with the two new columns left out so 77 and 78 compare. */
  const hashAll = async () => {
    const tables = (await q(`SELECT tablename t FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'typeorm_migrations' ORDER BY 1`))
      .map((r: any) => r.t as string);
    const out: Record<string, string[]> = {};
    for (const t of tables) {
      out[t] = (await q(`SELECT md5((to_jsonb(x) - 'isDemo' - 'demoCompanyId')::text) h FROM "${t}" x ORDER BY 1`)).map((r: any) => r.h);
    }
    return out;
  };

  const schema77 = await schema();
  const rows77 = await hashAll();
  assert.equal(rows77.companies.length, 2, 'seeded');
  assert.ok(!schema77.columns.some((c: any) => isNew(c.table_name, c.column_name)), 'no new column at 77');

  try {
    await test('M78-01-IDENTIFIER-AND-ORDER', async () => {
      assert.equal(allFiles.length, 80, 'exactly 80 migration files');
      assert.equal(allFiles[76], '1720900000024-AddPlatformAdminMfa.ts', 'Migration 77 comes just before 78');
      assert.equal(allFiles[77], '1720900000025-AddDemonstrationDesignation.ts', 'Migration 78 = 1720900000025 (Migration 79 follows it)');
      assert.equal(allFiles[78], '1720900000026-AddGuardEmailCorrection.ts', 'Migration 79 = 1720900000026');
      assert.equal(allFiles[79], '1720900000030-AddCompanyVerificationRecords.ts', 'Migration 80 = 1720900000030 and is the last');
      assert.equal((await ledger()).at(-1), MIGRATION_77);
      const applied = await ds.runMigrations({ transaction: 'each' });
      assert.deepEqual(applied.map((m) => m.name), [MIGRATION_78], 'a 77 database applies exactly Migration 78');
      assert.equal((await ledger()).length, 78);
    });

    await test('M78-02-EXACTLY-TWO-COLUMNS-EVERYONE-GENUINE', async () => {
      const head = await schema();
      assert.deepEqual(without78(head), schema77, 'no other table, column, constraint, index or enum changed');
      const cols = head.columns.filter((c: any) => isNew(c.table_name, c.column_name))
        .map((c: any) => [c.table_name, c.column_name, c.udt_name, c.is_nullable, c.column_default]);
      assert.deepEqual(cols, [['companies', 'isDemo', 'bool', 'NO', 'false'], ['guard_profiles', 'demoCompanyId', 'int4', 'YES', null]]);
      assert.deepEqual(await hashAll(), rows77, 'no existing value changed');
      assert.deepEqual((await q(`SELECT DISTINCT "isDemo" FROM companies`)).map((r: any) => r.isDemo), [false], 'every company genuine');
      assert.deepEqual((await q(`SELECT DISTINCT "demoCompanyId" FROM guard_profiles`)).map((r: any) => r.demoCompanyId), [null], 'every Guard genuine');
    });

    await test('M78-03-NO-DRIFT', async () => {
      const drift = (await ds.driver.createSchemaBuilder().log()).upQueries.map((x) => x.query);
      // Migration 79 follows: its email-correction table and token column are not drift at 78.
      const m79 = /guard_email_corrections|"targetEmail"/;
      const m80 = /^CREATE TABLE "company_verification_records" |^ALTER TABLE "company_verification_records" /;
      const semantic = drift.filter((x) => !m79.test(x) && !m80.test(x) &&
        /CREATE TABLE|DROP TABLE|CREATE TYPE|DROP TYPE|ALTER TYPE|ALTER TABLE.*ALTER COLUMN|ALTER TABLE.*DROP COLUMN|ALTER TABLE.*ADD "/i.test(x));
      assert.deepEqual(semantic, [], `semantic drift (the release gate would fail):\n${semantic.join('\n')}`);
      const ours = drift.filter((x) => ABOUT_78.test(x));
      assert.deepEqual(ours, [], `entity and Migration 78 disagree:\n${ours.join('\n')}`);
      console.log(`      (diagnostic-only drift: ${drift.length} statement(s), none about Migration 78)`);
    });

    await test('M78-04-DOWN-AND-UP-AGAIN', async () => {
      await q(`UPDATE companies SET "isDemo" = true WHERE id = $1`, [companyIds[1]]);
      await q(`UPDATE guard_profiles SET "demoCompanyId" = $1 WHERE id = $2`, [companyIds[1], guardIds[1]]);
      await ds.undoLastMigration({ transaction: 'each' });
      assert.equal((await ledger()).at(-1), MIGRATION_77);
      assert.deepEqual(await schema(), schema77, 'exactly the schema at 77');
      assert.deepEqual(await hashAll(), rows77, 'every row as it was at 77');
      await ds.runMigrations({ transaction: 'each' });
      assert.equal((await ledger()).at(-1), MIGRATION_78);
      assert.deepEqual((await q(`SELECT DISTINCT "isDemo" FROM companies`)).map((r: any) => r.isDemo), [false], 'up() again: everyone genuine');
    });

    await test('M78-05-ROLLBACK-COMPATIBLE', async () => {
      await q(`UPDATE companies SET "isDemo" = true WHERE id = $1`, [companyIds[1]]);
      const previous = source(1720900000024);
      await previous.initialize();
      try {
        assert.equal((await previous.runMigrations({ transaction: 'each' })).length, 0, 'the previous release finds nothing to run');
        const [u] = await previous.query(`INSERT INTO users (email,"passwordHash",role,status) VALUES ('m78.prev@example.invalid','x','company','active') RETURNING id`);
        const [c] = await previous.query(`INSERT INTO companies ("userId",name,"companyNumber",address,"contactDetails") VALUES ($1,'Prev Co','78999999','1 Way','ops') RETURNING id`, [u.id]);
        const [gu] = await previous.query(`INSERT INTO users (email,"passwordHash",role,status) VALUES ('m78.prevg@example.invalid','x','guard','active') RETURNING id`);
        const [g] = await previous.query(`INSERT INTO guard_profiles ("userId","fullName","siaLicenseNumber",phone) VALUES ($1,'Prev Guard','7899999999999999','07000000000') RETURNING id`, [gu.id]);
        const [read] = await previous.query(`SELECT id, name, "verificationStatus" FROM companies WHERE id = $1`, [c.id]);
        assert.equal(read.name, 'Prev Co');
        const [created] = await q(`SELECT "isDemo" FROM companies WHERE id = $1`, [c.id]);
        const [createdGuard] = await q(`SELECT "demoCompanyId" FROM guard_profiles WHERE id = $1`, [g.id]);
        assert.equal(created.isDemo, false, 'a company the previous release creates is genuine');
        assert.equal(createdGuard.demoCompanyId, null, 'a Guard the previous release creates is genuine');
        assert.equal((await q(`SELECT "isDemo" FROM companies WHERE id = $1`, [companyIds[1]]))[0].isDemo, true, 'the designation survives a rollback');
      } finally {
        await previous.destroy();
      }
    });
  } finally {
    await ds.destroy();
  }

  await test('M78-06-FRESH-DATABASE', async () => {
    const fresh = source(1720900000025, appEntities);
    await fresh.initialize();
    try {
      await fresh.query('DROP SCHEMA public CASCADE');
      await fresh.query('CREATE SCHEMA public');
      const applied = await fresh.runMigrations({ transaction: 'each' });
      assert.equal(applied.length, 78, 'all 78 migrations apply to an empty database');
      assert.equal(applied.at(-1)?.name, MIGRATION_78);
      const drift = (await fresh.driver.createSchemaBuilder().log()).upQueries.map((x) => x.query).filter((x) => ABOUT_78.test(x));
      assert.deepEqual(drift, []);
    } finally {
      await fresh.destroy();
    }
  });

  console.log(JSON.stringify({ event: 'm78_migration_certified', passed, failed: failures.length }));
  if (failures.length) {
    console.log(`FAILED: ${failures.join(', ')}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
