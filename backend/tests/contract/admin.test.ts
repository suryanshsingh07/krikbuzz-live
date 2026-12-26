import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { hasDatabaseConfig } from '../../src/db/client.js';
import { signToken } from '../../src/middleware/auth.js';
import { updateRoleSchema } from '../../src/modules/admin/admin.schema.js';

describe('Admin API contract (role enforcement & superadmin protection)', () => {
  const app = createApp();

  it('updateRoleSchema never allows setting role to superadmin', () => {
    expect(updateRoleSchema.safeParse({ role: 'admin' }).success).toBe(true);
    expect(updateRoleSchema.safeParse({ role: 'fan' }).success).toBe(true);
    expect(updateRoleSchema.safeParse({ role: 'superadmin' }).success).toBe(false);
  });

  it('GET /api/admin/metrics returns 401 without token', async () => {
    const res = await request(app).get('/api/admin/metrics');
    expect(res.status).toBe(401);
  });

  it('enforces fan (403) and admin-vs-superadmin (403) boundaries', async () => {
    if (hasDatabaseConfig()) {
      const bad = await request(app)
        .get('/api/admin/audit')
        .set('Authorization', 'Bearer invalid-token');
      expect(bad.status).toBe(401);
      return;
    }

    const fanToken = signToken({
      id: '55555555-5555-5555-5555-555555555555',
      email: 'fan@example.com',
      name: 'Fan',
      role: 'fan',
    });
    const adminToken = signToken({
      id: '66666666-6666-6666-6666-666666666666',
      email: 'admin@example.com',
      name: 'Admin',
      role: 'admin',
    });

    const fanRes = await request(app)
      .get('/api/admin/metrics')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(fanRes.status).toBe(403);

    const adminAudit = await request(app)
      .get('/api/admin/audit')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAudit.status).toBe(403);

    const adminRole = await request(app)
      .patch('/api/admin/users/55555555-5555-5555-5555-555555555555/role')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'admin' });
    expect(adminRole.status).toBe(403);
  });
});
