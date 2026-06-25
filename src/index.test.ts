import request from 'supertest';
import app, { bookings } from './index';

// Calendar reference used across all tests (verified against Unix epoch):
//   2026-06-13 = Saturday
//   2026-06-14 = Sunday
//   2026-06-15 = Monday
//   2026-06-19 = Friday
//   2026-06-20 = Saturday
//   2026-06-21 = Sunday
//   2026-06-22 = Monday

beforeEach(() => {
  bookings.clear();
});

// ── health ────────────────────────────────────────────────────────────────────

describe('GET /health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

// ── pricing ───────────────────────────────────────────────────────────────────

describe('pricing', () => {
  async function total(from: string, to: string): Promise<number> {
    const res = await request(app).post('/api/bookings').send({
      clientId: 'c1',
      workerId: `w-${Math.random()}`, // unique per call to avoid conflict
      from,
      to,
    });
    expect(res.status).toBe(201);
    return res.body.total;
  }

  it('charges day rate when booking is entirely within 06:00–20:00 on a weekday', async () => {
    // Mon 08:00–11:00 = 3 hrs × $38.00 = $114.00
    expect(await total('2026-06-15T08:00:00+10:00', '2026-06-15T11:00:00+10:00')).toBe(114.00);
  });

  it('charges night rate when booking is entirely within the night window on a weekday', async () => {
    // Mon 21:00–23:00 = 2 hrs × $42.93 = $85.86
    expect(await total('2026-06-15T21:00:00+10:00', '2026-06-15T23:00:00+10:00')).toBe(85.86);
  });

  it('flips the whole weekday segment to night rate when booking partially touches 20:00–24:00', async () => {
    // Mon 18:00–22:00 = 4 hrs × $42.93 = $171.72
    expect(await total('2026-06-15T18:00:00+10:00', '2026-06-15T22:00:00+10:00')).toBe(171.72);
  });

  it('flips the whole weekday segment to night rate when booking partially touches 00:00–06:00', async () => {
    // Mon 04:00–08:00 = 4 hrs × $42.93 = $171.72
    expect(await total('2026-06-15T04:00:00+10:00', '2026-06-15T08:00:00+10:00')).toBe(171.72);
  });

  it('charges Saturday rate all day regardless of time', async () => {
    // Sat 09:00–12:00 = 3 hrs × $45.91 = $137.73
    expect(await total('2026-06-13T09:00:00+10:00', '2026-06-13T12:00:00+10:00')).toBe(137.73);
  });

  it('charges Sunday rate all day regardless of time', async () => {
    // Sun 09:00–12:00 = 3 hrs × $60.85 = $182.55
    expect(await total('2026-06-14T09:00:00+10:00', '2026-06-14T12:00:00+10:00')).toBe(182.55);
  });

  it('splits at midnight: Friday night into Saturday', async () => {
    // Fri 22:00–00:00 (2 hrs) → night flip  @ $42.93 = $85.86
    // Sat 00:00–02:00 (2 hrs) → Saturday    @ $45.91 = $91.82
    // Total = $177.68
    expect(await total('2026-06-19T22:00:00+10:00', '2026-06-20T02:00:00+10:00')).toBe(177.68);
  });

  it('splits at midnight: Saturday night into Sunday', async () => {
    // Sat 23:00–00:00 (1 hr)  → Saturday @ $45.91 = $45.91
    // Sun 00:00–02:00 (2 hrs) → Sunday   @ $60.85 = $121.70
    // Total = $167.61
    expect(await total('2026-06-20T23:00:00+10:00', '2026-06-21T02:00:00+10:00')).toBe(167.61);
  });

  it('splits at midnight: Sunday night into Monday', async () => {
    // Sun 23:00–00:00 (1 hr)  → Sunday       @ $60.85 = $60.85
    // Mon 00:00–02:00 (2 hrs) → weekday night @ $42.93 = $85.86
    // Total = $146.71
    expect(await total('2026-06-21T23:00:00+10:00', '2026-06-22T02:00:00+10:00')).toBe(146.71);
  });
});

// ── validation ────────────────────────────────────────────────────────────────

describe('validation', () => {
  const valid = {
    clientId: 'client-1',
    workerId: 'worker-1',
    from: '2026-06-15T08:00:00+10:00',
    to:   '2026-06-15T11:00:00+10:00',
  };

  async function post(body: object) {
    return request(app).post('/api/bookings').send(body);
  }

  it('rejects empty clientId',  async () => expect((await post({ ...valid, clientId: '' })).status).toBe(400));
  it('rejects empty workerId',  async () => expect((await post({ ...valid, workerId: '' })).status).toBe(400));

  it('rejects from with UTC Z offset (no explicit ± offset)', async () => {
    expect((await post({ ...valid, from: '2026-06-15T08:00:00Z' })).status).toBe(400);
  });

  it('rejects to with no offset', async () => {
    expect((await post({ ...valid, to: '2026-06-15T11:00:00' })).status).toBe(400);
  });

  it('rejects mismatched from/to offsets', async () => {
    expect((await post({ ...valid, to: '2026-06-15T11:00:00+11:00' })).status).toBe(400);
  });

  it('rejects from equal to to',  async () => expect((await post({ ...valid, to: valid.from })).status).toBe(400));
  it('rejects from after to',     async () => expect((await post({ ...valid, from: valid.to, to: valid.from })).status).toBe(400));

  it('rejects non-15-minute increment on from', async () => {
    expect((await post({ ...valid, from: '2026-06-15T08:07:00+10:00' })).status).toBe(400);
  });

  it('rejects non-15-minute increment on to', async () => {
    expect((await post({ ...valid, to: '2026-06-15T11:22:00+10:00' })).status).toBe(400);
  });

  it('rejects duration less than 1 hour', async () => {
    expect((await post({ ...valid, to: '2026-06-15T08:30:00+10:00' })).status).toBe(400);
  });

  it('rejects duration greater than 24 hours', async () => {
    expect((await post({ ...valid, to: '2026-06-16T08:15:00+10:00' })).status).toBe(400);
  });

  it('accepts exactly 1 hour',  async () => expect((await post({ ...valid, to: '2026-06-15T09:00:00+10:00' })).status).toBe(201));
  it('accepts exactly 24 hours', async () => expect((await post({ ...valid, to: '2026-06-16T08:00:00+10:00' })).status).toBe(201));
});

// ── worker conflict ───────────────────────────────────────────────────────────

describe('worker conflict', () => {
  const worker = 'worker-X';

  async function book(from: string, to: string, workerId = worker) {
    return request(app).post('/api/bookings').send({ clientId: 'client-1', workerId, from, to });
  }

  beforeEach(async () => {
    // Anchor booking: Mon 08:00–12:00
    await book('2026-06-15T08:00:00+10:00', '2026-06-15T12:00:00+10:00');
  });

  it('rejects a booking that starts inside an existing shift', async () => {
    const res = await book('2026-06-15T10:00:00+10:00', '2026-06-15T14:00:00+10:00');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/overlap/i);
  });

  it('rejects a booking that ends inside an existing shift', async () => {
    expect((await book('2026-06-15T06:00:00+10:00', '2026-06-15T10:00:00+10:00')).status).toBe(400);
  });

  it('rejects a booking that fully contains an existing shift', async () => {
    expect((await book('2026-06-15T07:00:00+10:00', '2026-06-15T13:00:00+10:00')).status).toBe(400);
  });

  it('rejects a booking that is fully contained within an existing shift', async () => {
    expect((await book('2026-06-15T09:00:00+10:00', '2026-06-15T11:00:00+10:00')).status).toBe(400);
  });

  it('allows a back-to-back booking starting exactly when the previous ends', async () => {
    expect((await book('2026-06-15T12:00:00+10:00', '2026-06-15T16:00:00+10:00')).status).toBe(201);
  });

  it('allows a booking ending exactly when the existing one starts', async () => {
    expect((await book('2026-06-15T06:00:00+10:00', '2026-06-15T08:00:00+10:00')).status).toBe(201);
  });

  it('allows a non-overlapping booking on a different day for the same worker', async () => {
    expect((await book('2026-06-16T08:00:00+10:00', '2026-06-16T12:00:00+10:00')).status).toBe(201);
  });

  it('allows overlapping times for a different worker', async () => {
    expect((await book('2026-06-15T10:00:00+10:00', '2026-06-15T14:00:00+10:00', 'worker-Y')).status).toBe(201);
  });

  it('allows the same client to book multiple overlapping workers simultaneously', async () => {
    const a = await book('2026-06-15T09:00:00+10:00', '2026-06-15T13:00:00+10:00', 'worker-A');
    const b = await book('2026-06-15T09:00:00+10:00', '2026-06-15T13:00:00+10:00', 'worker-B');
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
  });
});

// ── GET /api/bookings/:id ─────────────────────────────────────────────────────

describe('GET /api/bookings/:id', () => {
  it('returns the created booking by id', async () => {
    const create = await request(app).post('/api/bookings').send({
      clientId: 'client-abc',
      workerId: 'worker-123',
      from: '2026-06-17T08:00:00+10:00',
      to:   '2026-06-17T11:00:00+10:00',
    });
    expect(create.status).toBe(201);

    const res = await request(app).get(`/api/bookings/${create.body.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(create.body);
  });

  it('returns 404 for an unknown id', async () => {
    expect((await request(app).get('/api/bookings/does-not-exist')).status).toBe(404);
  });
});

// ── response shape ────────────────────────────────────────────────────────────

describe('response shape', () => {
  it('returns all required fields with correct types on creation', async () => {
    const res = await request(app).post('/api/bookings').send({
      clientId: 'client-abc',
      workerId: 'worker-123',
      from: '2026-06-17T08:00:00+10:00',
      to:   '2026-06-17T11:00:00+10:00',
    });
    expect(res.status).toBe(201);
    expect(typeof res.body.id).toBe('string');
    expect(res.body).toMatchObject({
      clientId: 'client-abc',
      workerId: 'worker-123',
      from: '2026-06-17T08:00:00+10:00',
      to:   '2026-06-17T11:00:00+10:00',
      total: 114.00,
    });
  });
});
