import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';
import { operationsAuthorized, projectOperationsOverview, OperationsReadGate } from '../src/admin-overview/s4-operations-policy.ts';
const token = randomBytes(32).toString('base64url');
const env = {S4_OPERATIONS_READ_ENABLED:'true', S4_OPERATIONS_TOKEN_SHA256:createHash('sha256').update(token).digest('hex')};
const auth = `S4Ops ${token}`;
const bucket = { guards:{total:24,emailVerified:12,emailUnverified:12,pendingApproval:24,incompleteProfiles:4, name:'SYNTHETIC-PRIVATE'}, companies:{total:5,pendingVerification:0,approved:5,email:'SYNTHETIC-PRIVATE'}, queues:{companyVerificationOutstanding:0,screeningNeedsReview:2,screeningAwaitingReview:1,screeningUnderReview:1,screeningRequiresAttention:3,unverifiedAccountsOlderThan24h:1, evidence:'SYNTHETIC-PRIVATE'}, identity:'SYNTHETIC-PRIVATE'};
const input = {operational:bucket,demonstration:bucket,raw:'SYNTHETIC-PRIVATE'};
test('only the dedicated GET capability and exact enabled flag are accepted',()=>{
  assert.equal(operationsAuthorized('GET',auth,env),true);
  for(const method of ['POST','PUT','PATCH','DELETE','HEAD','OPTIONS']) assert.equal(operationsAuthorized(method,auth,env),false);
  for(const bad of [{}, {...env,S4_OPERATIONS_READ_ENABLED:'false'}, {...env,S4_OPERATIONS_TOKEN_SHA256:'bad'}]) assert.equal(operationsAuthorized('GET',auth,bad),false);
  for(const bad of [undefined, 'Bearer '+token, 'S4Ops '+randomBytes(32).toString('base64url'), auth+', '+auth, [auth], auth+' ']) assert.equal(operationsAuthorized('GET',bad,env),false);
});
test('projected response allows aggregate fields only',()=>{
  const result=projectOperationsOverview(input);
  assert.equal(result.operational.guards.total,24);
  assert.equal(result.operational.queues.screeningNeedsReview,2);
  assert.equal(JSON.stringify(result).includes('SYNTHETIC-PRIVATE'),false);
  assert.deepEqual(Object.keys(result),['scope','observedAt','operational','demonstration']);
});
test('missing, negative, string, fractional and invalid counts fail closed',()=>{
  for(const bad of [undefined,-1,'24',0.5,NaN,Infinity]) assert.throws(()=>projectOperationsOverview({...input,operational:{...bucket,guards:{...bucket.guards,total:bad}}}));
});
test('single flight, safe cache and cooldown',async()=>{
  let now=1_800_000_000_000, loads=0;
  const gate=new OperationsReadGate(()=>now);
  const load=async()=>{loads++;return input};
  const [a,b]=await Promise.all([gate.read(load),gate.read(load)]);assert.equal(loads,1);assert.deepEqual(a,b);
  a.operational.guards.total=999;assert.equal((await gate.read(load)).operational.guards.total,24);assert.equal(loads,1);
  now+=30_001;await gate.read(load);assert.equal(loads,2);
});
test('failed reads do not expose stale data or retry in cooldown',async()=>{
  let now=1_800_000_000_000, loads=0;const gate=new OperationsReadGate(()=>now);
  await assert.rejects(gate.read(async()=>{loads++;throw new Error('synthetic failure')}));
  await assert.rejects(gate.read(async()=>{loads++; return input}));assert.equal(loads,1);
  now+=30_001;assert.equal((await gate.read(async()=>input)).operational.guards.total,24);
});
