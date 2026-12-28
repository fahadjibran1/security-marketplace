import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import pg from 'pg';
import { spawnSync } from 'node:child_process';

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
// The disposable Postgres service has the matching client binaries. Do not use
// the runner's newer pg_dump (its output may be incompatible with Postgres 16).
const docker= (args, options={})=>spawnSync('docker',args,{timeout:60000,stdio:'pipe',maxBuffer:20*1024*1024,...options});
const containers=docker(['ps','--filter','ancestor=postgres:16','--filter','status=running','--no-trunc','--format','{{.ID}}'],{encoding:'utf8'});
assert.equal(containers.status,0,'Cannot identify disposable CI Postgres container');
const ids=containers.stdout.trim().split(/\r?\n/).filter(Boolean);
assert.equal(ids.length,1,'Expected exactly one disposable Postgres 16 service');
assert.match(ids[0],/^[a-f0-9]{64}$/);
const container=ids[0];
const image=docker(['inspect','--format','{{.Config.Image}}',container],{encoding:'utf8'});
assert.equal(image.status,0);
assert.equal(image.stdout.trim(),'postgres:16');
const port=docker(['port',container,'5432/tcp'],{encoding:'utf8'});
assert.equal(port.status,0);
assert.match(port.stdout,/(?:^|\n)(?:0\.0\.0\.0|127\.0\.0\.1):5432(?:\r?\n|$)/);
for (const executable of ['pg_dump','pg_restore']) {
  const version=docker(['exec',container,executable,'--version'],{encoding:'utf8'});
  assert.equal(version.status,0);
  assert.match(version.stdout,/PostgreSQL\) 16\./);
}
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
let fixture, createdFixture = false, restored, createdRestore = false;
const restoreName = 's4_palwasha_restore_fixture';
try {
  await admin.connect();
  const serverVersion = await admin.query('SHOW server_version_num');
  assert.equal(Math.floor(Number(serverVersion.rows[0].server_version_num)/10000),16);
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
  // Rehearse a logical restore of synthetic fixtures only; never use provider data.
  const existingRestore = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[restoreName]);
  assert.equal(existingRestore.rowCount,0,'Restore fixture already exists; refusing to touch it');
  await admin.query('CREATE DATABASE '+quote(restoreName)+' TEMPLATE template0');
  createdRestore=true;
  const cliEnv={...process.env, PGPASSWORD:decodeURIComponent(source.password)};
  const connectionArgs=['--host=127.0.0.1','--port=5432','--username=s4','--no-password'];
  const dump=docker(['exec','-e','PGPASSWORD',container,'pg_dump',...connectionArgs,'--format=custom','--dbname='+fixtureName],{env:cliEnv});
  assert.equal(dump.status,0,'Synthetic pg_dump failed');
  assert(dump.stdout.length>0,'Synthetic dump is empty');
  const restore=docker(['exec','-i','-e','PGPASSWORD',container,'pg_restore',...connectionArgs,'--exit-on-error','--dbname='+restoreName],{env:cliEnv,input:dump.stdout});
  assert.equal(restore.status,0,'Synthetic pg_restore failed');
  const restoreUrl=new URL(source); restoreUrl.pathname='/'+restoreName;
  restored=new pg.Client({connectionString:restoreUrl.href}); await restored.connect();
  const restoredRls=await restored.query("SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity");
  assert.equal(restoredRls.rows[0].n,inventory.tables.length);
  const restoredSeq=await restored.query("SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='S' AND (has_sequence_privilege('anon',c.oid,'SELECT,USAGE,UPDATE') OR has_sequence_privilege('authenticated',c.oid,'SELECT,USAGE,UPDATE'))");
  assert.equal(restoredSeq.rows[0].n,0);
  assert.equal((await restored.query("SELECT count(*) FROM public.guard_profiles WHERE marker='SYNTHETIC_TEST'")).rows[0].count,'1');
  await restored.query('SET ROLE anon');
  await assert.rejects(restored.query('SELECT * FROM public.guard_profiles'),/permission denied/i);
  await restored.query('RESET ROLE; SET ROLE service_role');
  assert.equal((await restored.query('SELECT count(*) FROM public.guard_profiles')).rows[0].count,'1');
  await restored.query('RESET ROLE');
  console.log('Synthetic backup and restore rehearsal PASS: fixture data, RLS, sequence deny and service access preserved. No production data used.');
  console.log('RLS and sequence ACL rehearsal PASS: '+inventory.tables.length+' synthetic tables and '+inventory.sequences.length+' synthetic sequences; public deny, backend access retained, drift preflight and future sequence defaults checked.');
} finally {
  if (restored) { try { await restored.end(); } catch {} }
  if (fixture) { try { await fixture.end(); } catch {} }
  try {
    if (createdRestore) await admin.query('DROP DATABASE '+quote(restoreName));
    if (createdFixture) await admin.query('DROP DATABASE '+quote(fixtureName));
    for (const role of createdRoles.reverse()) await admin.query('DROP ROLE '+quote(role));
  } finally { await admin.end(); }
}

