import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';

describe('Ask API contract (validation)', () => {
  const app = createApp();

  it('POST /api/matches/demo/ask returns 400 for empty or oversized questions', async () => {
    const empty = await request(app).post('/api/matches/demo/ask').send({ question: ' ' });
    expect(empty.status).toBe(400);

    const tooLong = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'x'.repeat(241) });
    expect(tooLong.status).toBe(400);
  });
});
