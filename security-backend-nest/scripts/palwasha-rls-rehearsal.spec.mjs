import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

// Fail closed: this exercise creates a disposable test DB and cluster-local fixture roles.
const source = new URL(process.env.DATABASE_URL || 'postgresql://invalid@invalid/invalid');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.GITHUB_ACTIONS, 'true', 'Run only in the isolated GitHub Actions Postgres service');
assert.equal(source.protocol, 'postgresql:');
assert.equal(source.hostname, 'localhost');
assert.equal(source.port, '5432');
assert.equal(source.username, 's4');
assert.equal(source.pathname, '/s4_release_gate');
assert.equal(source.search, '');
assert.equal(source.hash, '');
const fixtureName = 's4_palwasha_rls_fixture';
const fixtureUrl = new URL(source);
fixtureUrl.pathname = '/' + fixtureName;
const root = new URL('../../ops/security/palwasha-rls/', import.meta.url);
const inventory = JSON.parse(await fs.readFile(new URL('inventory.json', root), 'utf8'));
const rlsSql = await fs.readFile(new URL('rls-candidate.sql', root), 'utf8');
const sequenceSql = await fs.readFile(new URL('sequence-candidate.sql', root), 'utf8');
const quote = s => '"' + s.replaceAll('"', '""') + '"';
const admin = new pg.Client({ connectionString: source.href });
const roles = ['postgres','anon','authenticated','service_role'];
const createdRoles = [];
let fixture, createdFixture = false;
try {
  await admin.connect();
  const existing = await admin.query('SELECT rolname FROM pg_roles WHERE rolname=ANY($1::text[])',[roles]);
  assert.equal(existing.rowCount,0,'Fixture role already exists; refusing to alter pre-existing roles');
  const db = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[fixtureName]);
  assert.equal(db.rowCount,0,'Fixture database already exists; refusing to touch it');
  for (const role of roles) {
    await admin.query('CREATE ROLE ' + quote(role) + ' NOLOGIN ' + (['postgres','service_role'].includes(role)?'BYPASSRLS':'NOBYPASSRLS'));
    createdRoles.push(role);
  }
  await admin.query('CREATE DATABASE ' + quote(fixtureName) + ' TEMPLATE template0');
  createdFixture=true;
  fixture = new pg.Client({ connectionString: fixtureUrl.href });
  await fixture.connect();
  await fixture.query('GRANT USAGE, CREATE ON SCHEMA public TO postgres; GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role; SET ROLE postgres');
  await fixture.query('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, UPDATE, USAGE ON SEQUENCES TO anon, authenticated, service_role');
  for (const table of inventory.tables) {
    await fixture.query('CREATE TABLE public.'+quote(table)+' (id integer PRIMARY KEY, marker text NOT NULL)');
    await fixture.query('INSERT INTO public.'+quote(table)+" VALUES (1,'SYNTHETIC')");
  }
  for (const sequence of inventory.sequences) await fixture.query('CREATE SEQUENCE public.'+quote(sequence));
  await fixture.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role');
  const rlsCount=async()=>Number((await fixture.query("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity")).rows[0].count);
  assert.equal(await rlsCount(),0);
  await fixture.query('GRANT SELECT ON public.guard_profiles TO authenticated');
  await assert.rejects(fixture.query(rlsSql), /Non-bypass role/);
  await fixture.query('ROLLBACK; REVOKE SELECT ON public.guard_profiles FROM authenticated');
  assert.equal(await rlsCount(),0);
  await fixture.query(rlsSql);
  assert.equal(await rlsCount(),inventory.tables.length);
  await fixture.query('SET ROLE service_role');
  assert.equal((await fixture.query('SELECT count(*) FROM public.guard_profiles')).rows[0].count,'1');
  assert.equal((await fixture.query("UPDATE public.guard_profiles SET marker='SYNTHETIC_TEST' WHERE id=1")).rowCount,1);
  await fixture.query('SET ROLE postgres; GRANT SELECT,INSERT ON public.guard_profiles TO anon; SET ROLE anon');
  assert.equal((await fixture.query('SELECT count(*) FROM public.guard_profiles')).rows[0].count,'0');
  await assert.rejects(fixture.query("INSERT INTO public.guard_profiles VALUES (2,'SYNTHETIC')"), /row-level security/i);
  await fixture.query('SET ROLE postgres; REVOKE SELECT,INSERT ON public.guard_profiles FROM anon');
  await fixture.query(sequenceSql);
  const seqCounts=await fixture.query("SELECT count(*) FILTER(WHERE has_sequence_privilege('anon',c.oid,'SELECT,USAGE,UPDATE') OR has_sequence_privilege('authenticated',c.oid,'SELECT,USAGE,UPDATE')) AS public_access, count(*) FILTER(WHERE has_sequence_privilege('service_role',c.oid,'USAGE')) AS server_access FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='S'");
  assert.equal(seqCounts.rows[0].public_access,'0');
  assert.equal(Number(seqCounts.rows[0].server_access),inventory.sequences.length);
  await fixture.query('CREATE SEQUENCE public.synthetic_future_sequence');
  assert.equal((await fixture.query("SELECT has_sequence_privilege('anon','public.synthetic_future_sequence','SELECT,USAGE,UPDATE') AS anon, has_sequence_privilege('authenticated','public.synthetic_future_sequence','SELECT,USAGE,UPDATE') AS authenticated")).rows[0].anon,false);
  assert.equal((await fixture.query("SELECT has_sequence_privilege('authenticated','public.synthetic_future_sequence','SELECT,USAGE,UPDATE') AS accessible")).rows[0].accessible,false);
  assert.equal((await fixture.query("SELECT count(*) FROM public.guard_profiles WHERE marker='SYNTHETIC_TEST'")).rows[0].count,'1');
  console.log('RLS and sequence ACL rehearsal PASS: '+inventory.tables.length+' synthetic tables and '+inventory.sequences.length+' synthetic sequences; public deny, backend access retained, drift preflight and future sequence defaults checked.');
} finally {
  if (fixture) { try { await fixture.end(); } catch {} }
  try {
    if (createdFixture) await admin.query('DROP DATABASE '+quote(fixtureName));
    for (const role of createdRoles.reverse()) await admin.query('DROP ROLE '+quote(role));
  } finally { await admin.end(); }
}
