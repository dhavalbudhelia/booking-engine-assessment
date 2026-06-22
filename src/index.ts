import express from 'express';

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

// POST /api/bookings — create a booking
// See README for the full spec.
app.post('/api/bookings', (_req, res) => {
  res.status(501).json({ message: 'Not implemented' });
});

// GET /api/bookings/:id — get a booking by id
app.get('/api/bookings/:id', (_req, res) => {
  res.status(501).json({ message: 'Not implemented' });
});

const port = Number(process.env.PORT) || 3000;

if (require.main === module) {
  app.listen(port, () => {
    console.log(`http://localhost:${port}`);
  });
}

export default app;
