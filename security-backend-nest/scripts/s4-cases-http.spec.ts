import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { createHash, randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { S4CasesService } from '../src/admin-overview/s4-cases.service';
import { S4CasesController, S4CasesReadGuard } from '../src/admin-overview/s4-cases.controller';

async function run() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to test in production');
  const token = randomBytes(32).toString('base64url');
  const auth = 'S4Cases ' + token;
  const old = { enabled:process.env.S4_CASES_READ_ENABLED, digest:process.env.S4_CASES_TOKEN_SHA256, key:process.env.S4_CASES_REFERENCE_KEY };
  let calls=0;
  const moduleRef=await Test.createTestingModule({
    controllers:[S4CasesController],
    providers:[S4CasesReadGuard,{provide:S4CasesService,useValue:{getCurrent:async()=>{
      calls++;
      return [{kind:'guard',internalId:'123456789',emailPending:true,emailAged:true,profileIncomplete:false,humanReviewPending:true,email:'SYNTHETIC-PRIVATE',evidence:'SYNTHETIC-PRIVATE'}];
    }}}],
  }).compile();
  const app=moduleRef.createNestApplication({logger:false});
  try {
    await app.listen(0,'127.0.0.1');
    const url='http://127.0.0.1:'+app.getHttpServer().address().port+'/internal/s4-cases/queue';
    process.env.S4_CASES_TOKEN_SHA256=createHash('sha256').update(token,'ascii').digest('hex');
    process.env.S4_CASES_REFERENCE_KEY=randomBytes(32).toString('base64url');
    delete process.env.S4_CASES_READ_ENABLED;
    const request=(method:string, authorization?:string, suffix='')=>fetch(url+suffix,{method,headers:authorization?{Authorization:authorization}:{}});
    assert.equal((await request('GET',auth)).status,404);
    process.env.S4_CASES_READ_ENABLED='true';
    for(const invalid of [undefined,'Bearer '+token,'S4Ops '+token,'S4Cases '+randomBytes(32).toString('base64url')]) assert.equal((await request('GET',invalid)).status,404);
    assert.equal((await request('GET',auth,'?id=10')).status,404);
    for(const method of ['POST','PUT','PATCH','DELETE','HEAD']) assert.equal((await request(method,auth)).status,404);
    assert.equal(calls,0);
    const res=await request('GET',auth);
    assert.equal(res.status,200);
    assert.match(res.headers.get('cache-control')||'',/no-store/);
    const payload=await res.text();
    assert(!payload.includes('SYNTHETIC-PRIVATE')&&!payload.includes('123456789'));
    const result=JSON.parse(payload);
    assert.equal(result.scope,'s4:cases:read');
    assert.equal(result.cases.length,1);
    assert.match(result.cases[0].caseRef,/^S4C-[a-f0-9]{32}$/);
    assert.equal((await request('GET',auth)).status,503);
    assert.equal(calls,1);
    delete process.env.S4_CASES_READ_ENABLED;
    assert.equal((await request('GET',auth)).status,404);
    console.log('Restricted case HTTP integration: PASS');
  } finally {
    await app.close();
    for (const [name,value] of Object.entries({S4_CASES_READ_ENABLED:old.enabled,S4_CASES_TOKEN_SHA256:old.digest,S4_CASES_REFERENCE_KEY:old.key})) {
      if(value===undefined) delete process.env[name]; else process.env[name]=value;
    }
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
