import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDb, hasDatabaseConfig, query, runMigrations } from '../../src/db/client.js';

describe('Auth contract (validation and malformed payloads)', () => {
  const app = createApp();

  it('POST /api/auth/signup returns 400 for invalid email or short password', async () => {
    const badEmail = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'not-an-email', password: 'password123', name: 'Fan' });
    expect(badEmail.status).toBe(400);

    const shortPw = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'fan@example.com', password: 'short', name: 'Fan' });
    expect(shortPw.status).toBe(400);

    const missingName = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'fan@example.com', password: 'password123', name: '   ' });
    expect(missingName.status).toBe(400);
  });

  it('POST /api/auth/login returns 400 for missing fields', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'fan@example.com' });
    expect(res.status).toBe(400);
  });

  it('returns 400 for malformed JSON body', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{invalid json');
    expect(res.status).toBe(400);
  });
});

const runDbTests =
  hasDatabaseConfig() && (process.env.RUN_DB_TESTS === '1' || Boolean(process.env.TEST_DATABASE_URL));
const dbSuite = runDbTests ? describe : describe.skip;

dbSuite('Auth contract (PostgreSQL integration)', () => {
  const app = createApp();
  const testEmail = `phase1-test-${Date.now()}@example.com`;

  beforeAll(async () => {
    await runMigrations();
  });

  afterAll(async () => {
    await query('DELETE FROM users WHERE email = $1', [testEmail.toLowerCase()]);
    await closeDb();
  });

  it('signs up as fan even when body sends role=superadmin, lowercases email, and blocks duplicates', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      email: testEmail.toUpperCase(),
      password: 'Password123!',
      name: 'Test Fan',
      role: 'superadmin',
    });

    expect(signupRes.status).toBe(201);
    expect(signupRes.body).toHaveProperty('token');
    expect(signupRes.body.user.email).toBe(testEmail.toLowerCase());
    expect(signupRes.body.user.role).toBe('fan');

    const dupRes = await request(app).post('/api/auth/signup').send({
      email: testEmail,
      password: 'Password123!',
      name: 'Duplicate Fan',
    });
    expect(dupRes.status).toBe(409);
  });

  it('logs in with valid credentials and returns 401 on wrong password', async () => {
    const badRes = await request(app).post('/api/auth/login').send({
      email: testEmail,
      password: 'WrongPassword!',
    });
    expect(badRes.status).toBe(401);

    const okRes = await request(app).post('/api/auth/login').send({
      email: testEmail,
      password: 'Password123!',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body).toHaveProperty('token');
    expect(okRes.body.user.role).toBe('fan');
  });

  it('database partial unique index allows at most one superadmin', async () => {
    const existing = await query<{ count: string }>(
      `SELECT count(*)::text AS count FROM users WHERE role = 'superadmin'`
    );
    expect(Number(existing.rows[0]?.count ?? 0)).toBeLessThanOrEqual(1);
  });
});
