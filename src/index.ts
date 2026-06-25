import express from 'express';
import { randomUUID } from 'crypto';
import { calculateTotal } from './pricing';

export type Booking = {
  id: string;
  clientId: string;
  workerId: string;
  from: string;
  to: string;
  total: number;
};

/** In-memory store — replace with your own persistence if you want. */
export const bookings = new Map<string, Booking>();

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// ── helpers ──────────────────────────────────────────────────────────────────

function extractOffset(iso: string): string | null {
  const m = iso.match(/([+-]\d{2}:\d{2})$/);
  return m ? m[1] : null;
}

function isValidIsoWithOffset(val: string): boolean {
  if (!extractOffset(val)) return false;
  return !isNaN(new Date(val).getTime());
}

function minuteOfHour(iso: string): number {
  const m = iso.match(/T\d{2}:(\d{2})/);
  return m ? parseInt(m[1], 10) : -1;
}

const VALID_MINUTES = new Set([0, 15, 30, 45]);

function bad(res: express.Response, msg: string) {
  res.status(400).json({ error: msg });
}

// ── POST /api/bookings ────────────────────────────────────────────────────────

app.post('/api/bookings', (req, res) => {
  const { clientId, workerId, from, to } = req.body ?? {};

  // presence
  if (typeof clientId !== 'string' || !clientId.trim()) return bad(res, 'clientId must be a non-empty string');
  if (typeof workerId !== 'string' || !workerId.trim()) return bad(res, 'workerId must be a non-empty string');
  if (typeof from    !== 'string' || !from.trim())     return bad(res, 'from must be a non-empty string');
  if (typeof to      !== 'string' || !to.trim())       return bad(res, 'to must be a non-empty string');

  // format
  if (!isValidIsoWithOffset(from)) return bad(res, 'from must be a valid ISO 8601 datetime with a timezone offset (e.g. +10:00)');
  if (!isValidIsoWithOffset(to))   return bad(res, 'to must be a valid ISO 8601 datetime with a timezone offset (e.g. +10:00)');

  // same offset — business rules are evaluated in local time
  if (extractOffset(from) !== extractOffset(to)) return bad(res, 'from and to must use the same timezone offset');

  const fromMs = new Date(from).getTime();
  const toMs   = new Date(to).getTime();

  // chronology
  if (fromMs >= toMs) return bad(res, 'from must be strictly before to');

  // 15-minute increments
  if (!VALID_MINUTES.has(minuteOfHour(from))) return bad(res, 'from minutes must be :00, :15, :30, or :45');
  if (!VALID_MINUTES.has(minuteOfHour(to)))   return bad(res, 'to minutes must be :00, :15, :30, or :45');

  // duration bounds
  const durationMs = toMs - fromMs;
  if (durationMs < 3_600_000)  return bad(res, 'Booking must be at least 1 hour long');
  if (durationMs > 86_400_000) return bad(res, 'Booking must not exceed 24 hours');

  // worker conflict — [from, to) vs [existFrom, existTo): overlap when from < existTo && to > existFrom
  // back-to-back (touching) is NOT a conflict
  for (const existing of bookings.values()) {
    if (existing.workerId !== workerId) continue;
    const existFromMs = new Date(existing.from).getTime();
    const existToMs   = new Date(existing.to).getTime();
    if (fromMs < existToMs && toMs > existFromMs) {
      return bad(res, `Worker ${workerId} already has a booking that overlaps this time slot`);
    }
  }

  const booking: Booking = {
    id: randomUUID(),
    clientId,
    workerId,
    from,
    to,
    total: calculateTotal(from, to),
  };

  bookings.set(booking.id, booking);
  res.status(201).json(booking);
});

// ── GET /api/bookings/:id ─────────────────────────────────────────────────────

app.get('/api/bookings/:id', (req, res) => {
  const booking = bookings.get(req.params.id);
  if (!booking) {
    res.status(404).json({ error: `Booking ${req.params.id} not found` });
    return;
  }
  res.json(booking);
});

// ── server ────────────────────────────────────────────────────────────────────

const port = Number(process.env.PORT) || 3000;

if (require.main === module) {
  app.listen(port, () => {
    console.log(`http://localhost:${port}`);
  });
}

export default app;
