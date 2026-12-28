const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const { casesAuthorized, caseConfig, CASE_LIMIT, CaseReadGate, humanCaseResolverAuthorized, projectCases, resolveCurrentCase } = require('../src/admin-overview/s4-cases-policy.ts');
const token = randomBytes(32).toString('base64url');
const key = randomBytes(32);
const env = { S4_CASES_READ_ENABLED:'true', S4_CASES_TOKEN_SHA256:createHash('sha256').update(token).digest('hex'), S4_CASES_REFERENCE_KEY:key.toString('base64url') };
const auth = 'S4Cases '+token, path = '/internal/s4-cases/queue';
const guard = {kind:'guard', internalId:'22', emailPending:true, emailAged:true, profileIncomplete:true, humanReviewPending:true, fullName:'SYNTHETIC PRIVATE', email:'private@example.invalid', evidence:'SYNTHETIC SECRET'};
const company = {kind:'company', internalId:'22', emailPending:false, emailAged:false, profileIncomplete:false, humanReviewPending:true, contact:'SYNTHETIC PRIVATE'};
test('disabled, wrong method, incorrect/missing scheme and key, query input, duplicate headers fail closed', () => {
  assert.equal(casesAuthorized('GET',auth,path,env),true);
  for (const method of ['HEAD','POST','PUT','PATCH','DELETE','OPTIONS']) assert.equal(casesAuthorized(method,auth,path,env),false);
  for (const a of [undefined, ['token'], 'Bearer '+token, 'S4Ops '+token, 'S4Cases '+randomBytes(32).toString('base64url')]) assert.equal(casesAuthorized('GET',a,path,env),false);
  for (const u of [undefined,path+'?',path+'?id=22']) assert.equal(casesAuthorized('GET',auth,u,env),false);
  for (const e of [{...env,S4_CASES_READ_ENABLED:'false'},{...env,S4_CASES_REFERENCE_KEY:'x'},{...env,S4_OPERATIONS_TOKEN_SHA256:env.S4_CASES_TOKEN_SHA256}]) assert.equal(caseConfig(e),null);
});
test('pseudonymous stable distinct case refs and explicit allowlist only',()=>{
  const result=projectCases([guard,company],key);
  assert.deepEqual(Object.keys(result).sort(),['cases','hasMore','observedAt','scope']);
  assert.deepEqual(Object.keys(result.cases[0]).sort(),['caseRef','flags','kind']);
  assert.notEqual(result.cases[0].caseRef,result.cases[1].caseRef);
  assert.equal(result.cases[0].caseRef,projectCases([guard],key).cases[0].caseRef);
  assert.notEqual(result.cases[0].caseRef,projectCases([guard],randomBytes(32)).cases[0].caseRef);
  assert(!JSON.stringify(result).includes('SYNTHETIC'));
  assert(!JSON.stringify(result).includes('private@example.invalid'));
  assert.deepEqual(resolveCurrentCase([guard,company],result.cases[0].caseRef,key),{kind:'guard',internalId:'22'});
  assert.equal(resolveCurrentCase([company],result.cases[0].caseRef,key),null);
  assert.equal(resolveCurrentCase([guard,company],'22',key),null);
});
test('reject malformed, incompatible, empty and duplicate rows; enforce limit',()=>{
  for (const r of [{...guard,internalId:'abc'},{...guard,kind:'other'},{...guard,emailPending:0},{...guard,emailPending:false},{...company,profileIncomplete:true}, {...company,humanReviewPending:false}]) assert.throws(()=>projectCases([r],key));
  assert.throws(()=>projectCases([guard,guard],key));
  const rows=Array.from({length:CASE_LIMIT+1},(_,i)=>({...guard,internalId:String(i+1)}));
  const r=projectCases(rows,key);
  assert.equal(r.hasMore,true);
  assert.equal(r.cases.length,CASE_LIMIT);
  assert.throws(()=>projectCases([...rows,guard],key));
});
test('only active MFA human Admin may resolve',()=>{
  const user={principalType:'user',role:'admin',status:'active',mfa:true};
  assert(humanCaseResolverAuthorized(user));
  for(const u of [null,{...user,mfa:false},{...user,role:'guard'},{...user,principalType:'client_portal'},{...user,status:'suspended'}]) assert(!humanCaseResolverAuthorized(u));
});
test('case read gate bounds concurrent reads and failed-call retries', async()=>{
  const gate=new CaseReadGate();
  let done; const first=gate.read(()=>new Promise(resolve=>{done=resolve;}));
  await assert.rejects(gate.read(async()=>[]));
  done([]); await first; await assert.rejects(gate.read(async()=>[]));
  const failure=new CaseReadGate(); await assert.rejects(failure.read(async()=>{throw new Error('private cause');}));
  await assert.rejects(failure.read(async()=>[]));
});
