const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

// Invoke Express app in-process without binding a TCP socket (sandbox-safe)
function callApp(method, url, { cookie, body } = {}) {
  return new Promise((resolve, reject) => {
    const rawBody = body ? JSON.stringify(body) : '';
    const req = new PassThrough();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
      ...(rawBody ? { 'content-length': String(Buffer.byteLength(rawBody)) } : {}),
    };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.connection = req.socket;

    let statusCode = 200;
    const headers = {};
    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.setHeader = (k, v) => { headers[k.toLowerCase()] = v; };
    res.getHeader = (k) => headers[k.toLowerCase()];
    res.removeHeader = (k) => { delete headers[k.toLowerCase()]; };
    res.writeHead = (code, hdrs = {}) => {
      statusCode = code;
      res.statusCode = code;
      Object.entries(hdrs).forEach(([k, v]) => { headers[k.toLowerCase()] = v; });
    };
    res.write = (chunk) => { chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); return true; };
    res.end = (chunk) => {
      if (chunk) res.write(chunk);
      const text = Buffer.concat(chunks).toString('utf8');
      let parsed = {};
      try { parsed = JSON.parse(text); } catch { parsed = { text }; }
      resolve({ status: res.statusCode || statusCode, body: parsed, headers });
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: 404, body: {} });
    });

    if (rawBody) req.push(rawBody);
    req.push(null);
  });
}

// Mock db before requiring app/services
const mockQuery = jest.fn();
const mockWithTransaction = jest.fn();
jest.mock('../src/config/db', () => ({
  pool: { query: mockQuery, end: jest.fn() },
  query: mockQuery,
  withTransaction: mockWithTransaction,
}));

const app = require('../src/app');
const { signToken } = require('../src/middleware/auth');
const { awardActivityCredits } = require('../src/services/creditService');
const { evaluateActivityEligibility } = require('../src/services/earnService');

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const ACTIVITY_ID = '33333333-3333-4333-8333-333333333333';
const SUBMISSION_ID = '44444444-4444-4444-8444-444444444444';

const studentUser = {
  user_id: STUDENT_ID,
  full_name: 'Amina Rahman',
  university_email: 'amina.rahman@northbridge.edu',
  department: 'Computer Science',
  university: 'Northbridge University',
  role: 'student',
  account_status: 'active',
  is_verified: true,
  credit_balance: 120,
  completed_exchanges: 2,
  last_active_at: new Date().toISOString(),
  token_version: 1,
  member_since: new Date().toISOString(),
  notify_email: true,
  notify_in_app: true,
  show_department: true,
};

const adminUser = {
  ...studentUser,
  user_id: ADMIN_ID,
  full_name: 'Campus Admin',
  university_email: 'admin@northbridge.edu',
  role: 'admin',
};

describe('Earn Credits Unit & API Security Tests (Mocked DB)', () => {
  let studentToken, adminToken;

  beforeAll(() => {
    studentToken = signToken(studentUser);
    adminToken = signToken(adminUser);
  });

  beforeEach(() => {
    mockQuery.mockReset();
    mockWithTransaction.mockReset();
  });

  test('creditService.awardActivityCredits prevents duplicate reward for same submission', async () => {
    const client = {
      query: jest.fn().mockResolvedValueOnce({ rows: [{ txn_id: 'existing-txn' }] }),
    };
    await expect(
      awardActivityCredits(client, {
        studentId: STUDENT_ID,
        submissionId: SUBMISSION_ID,
        activityTitle: 'Python Course',
        amount: 25,
        adminId: ADMIN_ID,
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'DUPLICATE_REWARD' });
  });

  test('creditService.awardActivityCredits updates balance and inserts Earned ledger row', async () => {
    const client = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [] }) // no duplicate
        .mockResolvedValueOnce({ rows: [{ credit_balance: 120 }] }) // SELECT FOR UPDATE
        .mockResolvedValueOnce({ rows: [] }) // UPDATE users
        .mockResolvedValueOnce({ rows: [{ txn_id: 'txn-1', type: 'Earned', amount: 25, balance_after: 145 }] }),
    };
    const txn = await awardActivityCredits(client, {
      studentId: STUDENT_ID,
      submissionId: SUBMISSION_ID,
      activityTitle: 'Python Course',
      amount: 25,
      adminId: ADMIN_ID,
    });
    expect(txn.type).toBe('Earned');
    expect(txn.amount).toBe(25);
    expect(txn.balance_after).toBe(145);
    expect(client.query.mock.calls[3][1][4]).toBe('Earned 25 credits – Python Course');
  });

  test('earnService.evaluateActivityEligibility blocks completed one-time activity', async () => {
    const pool = {
      query: jest.fn().mockResolvedValueOnce({
        rows: [{ submission_id: SUBMISSION_ID, status: 'approved', reviewed_at: new Date().toISOString() }],
      }),
    };
    const act = { activity_id: ACTIVITY_ID, status: 'published', participation_type: 'one_time', max_completions: 1, cooldown_hours: 0 };
    const elig = await evaluateActivityEligibility(pool, act, STUDENT_ID);
    expect(elig.eligible).toBe(false);
    expect(elig.studentStatus).toBe('completed');
    expect(elig.remainingAttempts).toBe(0);
  });

  test('earnService.evaluateActivityEligibility enforces cooldown_hours on repeatable activity', async () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    const pool = {
      query: jest.fn().mockResolvedValueOnce({
        rows: [{ submission_id: SUBMISSION_ID, status: 'approved', reviewed_at: twoHoursAgo }],
      }),
    };
    const act = {
      activity_id: ACTIVITY_ID,
      status: 'published',
      participation_type: 'repeatable',
      max_completions: 5,
      cooldown_hours: 24,
    };
    const elig = await evaluateActivityEligibility(pool, act, STUDENT_ID);
    expect(elig.eligible).toBe(false);
    expect(elig.reason).toMatch(/Cooldown active/i);
    expect(elig.remainingAttempts).toBe(4);
  });

  test('earnService.evaluateActivityEligibility enforces expired deadline', async () => {
    const pool = { query: jest.fn().mockResolvedValueOnce({ rows: [] }) };
    const act = {
      activity_id: ACTIVITY_ID,
      status: 'published',
      participation_type: 'one_time',
      deadline_at: new Date(Date.now() - 60000).toISOString(),
    };
    const elig = await evaluateActivityEligibility(pool, act, STUDENT_ID);
    expect(elig.eligible).toBe(false);
    expect(elig.reason).toMatch(/deadline/i);
  });

  test('Student receives 403 Forbidden on admin earn endpoints', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [studentUser] }) // requireAuth SELECT user
      .mockResolvedValueOnce({ rows: [] }); // requireAuth UPDATE last_active_at
    const res = await callApp('POST', '/api/admin/earn/activities', {
      cookie: `skillswap_token=${studentToken}`,
      body: { title: 'Test', category: 'Workshops', description: 'Should fail', creditReward: 10 },
    });
    expect(res.status).toBe(403);
  });

  test('Admin cannot approve their own submission (403)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [adminUser] })
      .mockResolvedValueOnce({ rows: [] });
    mockWithTransaction.mockImplementation(async (cb) => {
      const client = {
        query: jest.fn().mockResolvedValueOnce({
          rows: [{ submission_id: SUBMISSION_ID, activity_id: ACTIVITY_ID, student_id: ADMIN_ID, status: 'pending_review' }],
        }),
      };
      return cb(client);
    });
    const res = await callApp('POST', `/api/admin/earn/submissions/${SUBMISSION_ID}/approve`, {
      cookie: `skillswap_token=${adminToken}`,
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/own submissions/i);
  });

  test('Admin reject requires rejection reason of at least 5 characters', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [adminUser] })
      .mockResolvedValueOnce({ rows: [] });
    const res = await callApp('POST', `/api/admin/earn/submissions/${SUBMISSION_ID}/reject`, {
      cookie: `skillswap_token=${adminToken}`,
      body: { rejectionReason: 'no' },
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/min 5 chars/i);
  });
});
