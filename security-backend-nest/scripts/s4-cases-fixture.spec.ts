import { strict as assert } from 'node:assert';
import { DataSource } from 'typeorm';
import { S4CasesService } from '../src/admin-overview/s4-cases.service';
import { projectCases } from '../src/admin-overview/s4-cases-policy';
import { randomBytes } from 'node:crypto';

async function run() {
  if(process.env.GITHUB_ACTIONS!=='true') { console.log('SKIPPED: case projection fixture requires isolated CI'); return; }
  assert.equal(process.env.NODE_ENV,'test');
  const url=new URL(process.env.DATABASE_URL||'postgresql://invalid@invalid/invalid');
  assert.equal(url.protocol,'postgresql:'); assert.equal(url.hostname,'localhost'); assert.equal(url.port,'5432');
  assert.equal(url.username,'s4'); assert.equal(url.pathname,'/s4_release_gate'); assert(!url.search&&!url.hash);
  const root=new DataSource({type:'postgres',url:url.href,synchronize:false});
  const name='s4_case_projection_fixture';
  let created=false; let fixture:DataSource|undefined;
  try {
    await root.initialize();
    assert.equal((await root.query('SELECT 1 FROM pg_database WHERE datname=$1',[name])).length,0);
    await root.query('CREATE DATABASE s4_case_projection_fixture TEMPLATE template0'); created=true;
    url.pathname='/'+name;
    fixture=new DataSource({type:'postgres',url:url.href,synchronize:false});
    await fixture.initialize();
    await fixture.query(`
      CREATE TABLE users (id int PRIMARY KEY, role text NOT NULL, status text NOT NULL, "isEmailVerified" boolean NOT NULL, "emailVerificationRequired" boolean NOT NULL, "createdAt" timestamptz NOT NULL, "deletionRequestedAt" timestamptz, "deletionCompletedAt" timestamptz);
      CREATE TABLE guard_profiles (id int PRIMARY KEY, "userId" int NOT NULL, "demoCompanyId" int, "approvalStatus" text NOT NULL, "fullName" text, phone text, "siaLicenseNumber" text, "siaExpiryDate" date, "rightToWorkStatus" text, "rightToWorkExpiryDate" date);
      CREATE TABLE companies (id int PRIMARY KEY, "userId" int NOT NULL, "isDemo" boolean NOT NULL, "verificationStatus" text NOT NULL, status text NOT NULL);
      INSERT INTO users VALUES
      (1,'guard','pending',false,true,NOW()-INTERVAL '3 days',NULL,NULL),
      (2,'guard','active',true,true,NOW()-INTERVAL '1 day',NULL,NULL),
      (3,'guard','active',false,true,NOW()-INTERVAL '3 days',NULL,NULL),
      (4,'guard','active',false,true,NOW()-INTERVAL '3 days',NOW(),NULL),
      (5,'guard','suspended',false,true,NOW()-INTERVAL '3 days',NULL,NULL),
      (6,'company_admin','pending',false,true,NOW()-INTERVAL '2 days',NULL,NULL),
      (7,'company_admin','active',false,true,NOW()-INTERVAL '3 days',NULL,NULL),
      (8,'guard','active',false,true,NOW()-INTERVAL '3 days',NULL,NOW()),
      (9,'guard','active',true,true,NOW()-INTERVAL '1 day',NULL,NULL);
      INSERT INTO guard_profiles VALUES
      (1,1,NULL,'pending','SYNTHETIC PRIVATE',NULL,NULL,NULL,NULL,NULL),
      (2,2,NULL,'approved','SYNTHETIC PRIVATE','fake','fake',CURRENT_DATE,'no_expiry',NULL),
      (3,3,100,'pending',NULL,NULL,NULL,NULL,NULL,NULL),
      (4,4,NULL,'pending',NULL,NULL,NULL,NULL,NULL,NULL),
      (5,5,NULL,'pending',NULL,NULL,NULL,NULL,NULL,NULL),
      (8,8,NULL,'pending',NULL,NULL,NULL,NULL,NULL,NULL),
      (9,9,NULL,'approved',NULL,NULL,NULL,NULL,NULL,NULL);
      INSERT INTO companies VALUES (1,6,false,'pending_verification','onboarding'),(2,7,true,'pending_verification','onboarding');
    `);
    const rows=await new S4CasesService(fixture).getCurrent();
    assert.deepEqual(rows.map((r:any)=>[r.kind,r.internalId]),[['guard','1'],['company','1'],['guard','9']]);
    assert.deepEqual(Object.keys(rows[0]).sort(),['kind','internalId','emailPending','emailAged','profileIncomplete','humanReviewPending'].sort());
    const result=projectCases(rows,randomBytes(32));
    assert.equal(result.cases.length,3);
    assert(result.cases[0].flags.includes('emailAged'));
    assert(!JSON.stringify(result).includes('SYNTHETIC PRIVATE'));
    assert((await fixture.query('SELECT count(*)::int AS n FROM guard_profiles'))[0].n===7);
    // Verify that the transaction mode actually prevents writes on the synthetic database.
    await assert.rejects(fixture.transaction(async m=>{await m.query('SET TRANSACTION READ ONLY');await m.query('UPDATE guard_profiles SET phone=NULL');}),/read-only transaction/i);
    console.log('Restricted case query fixture: PASS (demo/deletion/suspension exclusions, pending and active, no raw fields, read-only transaction)');
  } finally {
    if(fixture?.isInitialized) await fixture.destroy();
    if(root.isInitialized){if(created) await root.query('DROP DATABASE s4_case_projection_fixture');await root.destroy();}
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
