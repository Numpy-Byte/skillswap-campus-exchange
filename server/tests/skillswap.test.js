const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/config/db');

describe('SkillSwap Full-Stack Integration Tests', () => {
  let studentCookie, adminCookie, ownerCookie, testListingId, testExchangeId;

  afterAll(async () => { await pool.end(); });

  test('Health check responds 200 OK', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  test('UC-01 AF1: Rejects non-university email domain', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Outsider Test', universityEmail: 'outsider@gmail.com', password: 'Password123', department: 'CS',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/verified university email/i);
  });

  test('UC-02: Student and Admin login succeed', async () => {
    const s = await request(app).post('/api/auth/login').send({ universityEmail: 'amina.rahman@northbridge.edu', password: 'Campus2026!' });
    expect(s.status).toBe(200);
    studentCookie = s.headers['set-cookie'];

    const o = await request(app).post('/api/auth/login').send({ universityEmail: 'daniel.kim@northbridge.edu', password: 'Campus2026!' });
    expect(o.status).toBe(200);
    ownerCookie = o.headers['set-cookie'];

    const a = await request(app).post('/api/auth/login').send({ universityEmail: 'admin@northbridge.edu', password: 'Campus2026!' });
    expect(a.status).toBe(200);
    adminCookie = a.headers['set-cookie'];
  });

  test('SEC-6: Student is strictly blocked (403) from Admin endpoints', async () => {
    const res = await request(app).get('/api/admin/overview').set('Cookie', studentCookie);
    expect(res.status).toBe(403);
  });

  test('Admin overview & credit ledger reconciliation pass SR-1', async () => {
    const res = await request(app).get('/api/admin/overview').set('Cookie', adminCookie);
    expect(res.status).toBe(200);
    expect(res.body.ledgerHealth.consistent).toBe(true);
  });

  test('UC-09 -> UC-07 -> UC-08 -> UC-12: Complete exchange & atomic credit lifecycle', async () => {
    const createRes = await request(app).post('/api/listings').set('Cookie', ownerCookie).send({
      type: 'asset', title: 'QA Multimeter', category: 'Electronics', availability: 'Weekdays',
      pickupLocation: 'Lab 101', creditValue: 10, description: 'Digital multimeter for automated integration test.',
    });
    expect(createRes.status).toBe(201);
    testListingId = createRes.body.listing.listing_id;

    const beforeProfile = await request(app).get('/api/profile').set('Cookie', studentCookie);
    const startBalance = beforeProfile.body.profile.creditBalance;

    const reqRes = await request(app).post('/api/exchanges').set('Cookie', studentCookie).send({
      listingId: testListingId, requestedDate: '2026-12-15', pickupTime: '10:00 AM', returnDate: '2026-12-17', message: 'Automated test request',
    });
    expect(reqRes.status).toBe(201);
    testExchangeId = reqRes.body.exchange.request_id;

    // Pending -> NO credits held (BR-3, BR-4)
    const afterPending = await request(app).get('/api/profile').set('Cookie', studentCookie);
    expect(afterPending.body.profile.creditBalance).toBe(startBalance);

    // Accepted -> Credits held atomically
    const accRes = await request(app).post(`/api/exchanges/${testExchangeId}/accept`).set('Cookie', ownerCookie);
    expect(accRes.status).toBe(200);
    const afterAccept = await request(app).get('/api/profile').set('Cookie', studentCookie);
    expect(afterAccept.body.profile.creditBalance).toBe(startBalance - 10);

    // Pickup -> Borrowed
    expect((await request(app).post(`/api/exchanges/${testExchangeId}/pickup`).set('Cookie', ownerCookie)).status).toBe(200);
    // Mark returned -> Returned
    expect((await request(app).post(`/api/exchanges/${testExchangeId}/mark-returned`).set('Cookie', studentCookie)).status).toBe(200);
    // Owner confirm return -> Complete + Release
    expect((await request(app).post(`/api/exchanges/${testExchangeId}/confirm-return`).set('Cookie', ownerCookie)).status).toBe(200);

    // Ledger still 100% reconciled
    const health = await request(app).get('/api/admin/overview').set('Cookie', adminCookie);
    expect(health.body.ledgerHealth.consistent).toBe(true);
  });

  test('Earn Credits: admin creates activity, student submits evidence, admin approves & ledger reconciles', async () => {
    const createAct = await request(app).post('/api/admin/earn/activities').set('Cookie', adminCookie).send({
      title: 'QA Python Workshop',
      category: 'Workshops',
      description: 'Attend the automated QA Python workshop and submit proof.',
      creditReward: 20,
      participationType: 'one_time',
      evidenceRequired: true,
      status: 'published',
    });
    expect(createAct.status).toBe(201);
    const activityId = createAct.body.activity.activity_id;

    // Student blocked from admin earn endpoints
    const forbidden = await request(app).get('/api/admin/earn/activities').set('Cookie', studentCookie);
    expect(forbidden.status).toBe(403);

    const beforeProfile = await request(app).get('/api/profile').set('Cookie', studentCookie);
    const startBal = beforeProfile.body.profile.creditBalance;

    // Student submits evidence -> pending_review, balance unchanged
    const subRes = await request(app).post(`/api/earn/activities/${activityId}/submit`).set('Cookie', studentCookie).send({
      evidenceText: 'Attended the full QA Python Workshop and completed the lab.',
    });
    expect(subRes.status).toBe(201);
    expect(subRes.body.submission.status).toBe('pending_review');
    const submissionId = subRes.body.submission.submission_id;

    const afterSubProfile = await request(app).get('/api/profile').set('Cookie', studentCookie);
    expect(afterSubProfile.body.profile.creditBalance).toBe(startBal);

    // Admin approves -> +20 credits awarded atomically
    const appRes = await request(app).post(`/api/admin/earn/submissions/${submissionId}/approve`).set('Cookie', adminCookie);
    expect(appRes.status).toBe(200);
    expect(appRes.body.submission.status).toBe('approved');
    expect(appRes.body.submission.credits_awarded).toBe(20);

    const afterApproveProfile = await request(app).get('/api/profile').set('Cookie', studentCookie);
    expect(afterApproveProfile.body.profile.creditBalance).toBe(startBal + 20);

    // Duplicate approval blocked (409)
    const dupApp = await request(app).post(`/api/admin/earn/submissions/${submissionId}/approve`).set('Cookie', adminCookie);
    expect(dupApp.status).toBe(409);

    // One-time activity cannot be claimed again
    const dupSub = await request(app).post(`/api/earn/activities/${activityId}/submit`).set('Cookie', studentCookie).send({
      evidenceText: 'Trying to claim the same one-time workshop again.',
    });
    expect(dupSub.status).toBe(409);

    // Appears in Profile -> Credit History
    const creditsRes = await request(app).get('/api/profile/credits').set('Cookie', studentCookie);
    expect(creditsRes.status).toBe(200);
    expect(creditsRes.body.transactions.some(t => t.type === 'Earned' && t.amount === 20 && t.description.includes('QA Python Workshop'))).toBe(true);

    // Ledger still 100% reconciled
    const health = await request(app).get('/api/admin/overview').set('Cookie', adminCookie);
    expect(health.body.ledgerHealth.consistent).toBe(true);
  });
});
