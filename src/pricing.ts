const RATE = {
  day: 38.00,
  night: 42.93,
  saturday: 45.91,
  sunday: 60.85,
} as const;

function parseOffsetMinutes(iso: string): number {
  const m = iso.match(/([+-])(\d{2}):(\d{2})$/);
  if (!m) throw new Error(`No UTC offset in: ${iso}`);
  const sign = m[1] === '+' ? 1 : -1;
  return sign * (Number(m[2]) * 60 + Number(m[3]));
}

// Shift a UTC timestamp into "local-as-UTC" space so getUTC* methods
// return local clock values without involving any TZ database.
function utcToLocal(utcMs: number, offsetMinutes: number): number {
  return utcMs + offsetMinutes * 60_000;
}

function localMidnight(localMs: number): number {
  const d = new Date(localMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

interface Segment {
  startLocal: number;
  endLocal: number;
  dayOfWeek: number; // 0=Sun … 6=Sat, based on the calendar day in local time
}

function buildSegments(fromLocal: number, toLocal: number): Segment[] {
  const segments: Segment[] = [];
  let cursor = fromLocal;

  while (cursor < toLocal) {
    const dayStart = localMidnight(cursor);
    const dayEnd = dayStart + 86_400_000;
    const segEnd = Math.min(dayEnd, toLocal);

    segments.push({
      startLocal: cursor,
      endLocal: segEnd,
      dayOfWeek: new Date(dayStart).getUTCDay(),
    });

    cursor = dayEnd;
  }

  return segments;
}

function segmentCost(seg: Segment): number {
  const durationHours = (seg.endLocal - seg.startLocal) / 3_600_000;

  if (seg.dayOfWeek === 0) return durationHours * RATE.sunday;
  if (seg.dayOfWeek === 6) return durationHours * RATE.saturday;

  // Weekday: if the segment touches the night window (00:00–06:00 or 20:00–24:00),
  // the entire segment flips to the night rate.
  const sd = new Date(seg.startLocal);
  const ed = new Date(seg.endLocal);
  const startMin = sd.getUTCHours() * 60 + sd.getUTCMinutes();
  // A segEnd that is exactly midnight reads as 00:00 — treat it as 1440 (end of day).
  const endMin =
    ed.getUTCHours() === 0 && ed.getUTCMinutes() === 0 && ed.getUTCSeconds() === 0
      ? 1440
      : ed.getUTCHours() * 60 + ed.getUTCMinutes();

  const touchesNight = startMin < 360 || endMin > 1200;
  return durationHours * (touchesNight ? RATE.night : RATE.day);
}

export function calculateTotal(fromIso: string, toIso: string): number {
  const offsetMinutes = parseOffsetMinutes(fromIso);
  const fromLocal = utcToLocal(new Date(fromIso).getTime(), offsetMinutes);
  const toLocal = utcToLocal(new Date(toIso).getTime(), offsetMinutes);

  const raw = buildSegments(fromLocal, toLocal).reduce(
    (sum, seg) => sum + segmentCost(seg),
    0,
  );

  return Math.ceil(raw * 100) / 100;
}
