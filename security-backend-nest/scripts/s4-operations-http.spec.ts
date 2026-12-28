import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { createHash, randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { AdminOverviewService } from '../src/admin-overview/admin-overview.service';
import { S4OperationsController, S4OperationsReadGuard } from '../src/admin-overview/s4-operations.controller';

const fixtureBucket = {
  guards: { total: 3, emailVerified: 2, emailUnverified: 1, pendingApproval: 2, incompleteProfiles: 1, name: 'SYNTHETIC-PRIVATE' },
  companies: { total: 2, pendingVerification: 1, approved: 1, contact: 'SYNTHETIC-PRIVATE' },
  queues: { companyVerificationOutstanding: 1, screeningNeedsReview: 1, screeningAwaitingReview: 1, screeningUnderReview: 0, screeningRequiresAttention: 0, unverifiedAccountsOlderThan24h: 1, evidence: 'SYNTHETIC-PRIVATE' },
};
async function run() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to test in production');
  const oldEnabled = process.env.S4_OPERATIONS_READ_ENABLED;
  const oldDigest = process.env.S4_OPERATIONS_TOKEN_SHA256;
  const token = randomBytes(32).toString('base64url');
  const auth = 'S4Ops ' + token;
  let calls = 0;
  const moduleRef = await Test.createTestingModule({
    controllers: [S4OperationsController],
    providers: [S4OperationsReadGuard, { provide: AdminOverviewService, useValue: { getOverview: async () => {
      calls++;
      return { operational: fixtureBucket, demonstration: { ...fixtureBucket, guards: { ...fixtureBucket.guards, total: 1 } }, raw: 'SYNTHETIC-PRIVATE' };
    } } }],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  try {
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    const url = 'http://127.0.0.1:' + address.port + '/internal/s4-operations/overview';
    process.env.S4_OPERATIONS_TOKEN_SHA256 = createHash('sha256').update(token).digest('hex');
    delete process.env.S4_OPERATIONS_READ_ENABLED;
    const request = (method: string, authorization?: string, suffix = '') => fetch(url + suffix, { method, headers: authorization ? { Authorization: authorization } : {} });
    assert.equal((await request('GET', auth)).status, 404);
    process.env.S4_OPERATIONS_READ_ENABLED = 'true';
    assert.equal((await request('GET')).status, 404);
    assert.equal((await request('GET', 'Bearer ' + token)).status, 404);
    assert.equal((await request('GET', 'S4Ops ' + randomBytes(32).toString('base64url'))).status, 404);
    assert.equal((await request('GET', auth, '?scope=all')).status, 404);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']) assert.equal((await request(method, auth)).status, 404);
    // Express may answer OPTIONS automatically; no operation may run.
    assert([200, 204, 404, 405].includes((await request('OPTIONS', auth)).status));
    assert.equal(calls, 0);
    const response = await request('GET', auth);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    const content = await response.text();
    assert(!content.includes('SYNTHETIC-PRIVATE'));
    const result = JSON.parse(content);
    assert.equal(result.scope, 's4:operations:read');
    assert.equal(result.operational.guards.total, 3);
    assert.equal(result.demonstration.guards.total, 1);
    assert.equal((await request('GET', auth)).status, 200);
    assert.equal(calls, 1);
    delete process.env.S4_OPERATIONS_READ_ENABLED;
    assert.equal((await request('GET', auth)).status, 404);
    console.log('S4 restricted operations HTTP integration: PASS');
  } finally {
    await app.close();
    if (oldEnabled === undefined) delete process.env.S4_OPERATIONS_READ_ENABLED; else process.env.S4_OPERATIONS_READ_ENABLED = oldEnabled;
    if (oldDigest === undefined) delete process.env.S4_OPERATIONS_TOKEN_SHA256; else process.env.S4_OPERATIONS_TOKEN_SHA256 = oldDigest;
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
