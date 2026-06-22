# Booking Engine — Technical Assessment

Minimal starter for the HireUp backend assessment.

## Setup

```bash
git clone git@github.com:hireupau/booking-engine-assessment.git
cd booking-engine-assessment
npm install
npm run dev
```

Server runs at `http://localhost:3000`.

Implement your solution in `src/index.ts`. A `Booking` type and in-memory `bookings` map are provided — use them or swap in your own approach.

## Scripts

```bash
npm run dev    # start with hot reload
npm test       # run tests
```

---

## Overview

At HireUp, matching support workers with clients seamlessly is core to what we do. For this assessment, you will design and build a minimal backend service with an API that handles creating bookings, calculating accurate pricing, and preventing worker scheduling conflicts.

## Your environment & tools

We provide a pre-setup Node.js Express server.

- **Leverage AI:** You are fully encouraged to use whatever AI tools are integrated into your daily workflow (Cursor, GitHub Copilot, ChatGPT, Claude, etc.).
- **The goal:** We want to see your natural development loop. We are looking closely at your data modelling, architectural design, edge-case detection, and how effectively you steer and audit your AI tooling to deliver a robust, production-grade solution.

---

## Part 1: API specifications

Your service must expose the following endpoints.

### `POST /api/bookings`

Create a booking, validate business constraints, check for scheduling conflicts, calculate the total cost, and persist the booking.

**Request:**

```json
{
  "clientId": "client-abc",
  "workerId": "worker-123",
  "from": "2026-06-17T08:00:00+10:00",
  "to": "2026-06-17T11:00:00+10:00"
}
```

**Success — 201 Created:**

```json
{
  "id": "any-unique-string-id",
  "clientId": "client-abc",
  "workerId": "worker-123",
  "from": "2026-06-17T08:00:00+10:00",
  "to": "2026-06-17T11:00:00+10:00",
  "total": 114.00
}
```

**Failure — 400 Bad Request:** If any pricing, business constraints, or worker overlap rules are violated, return an explicit error message explaining why it failed.

### `GET /api/bookings/:id`

Retrieves a specific booking's details by its ID. Returns `404 Not Found` if it does not exist.

---

## Part 2: Business & pricing rules

### Hourly rates

Costs are calculated based on the day and time of the booking:

| Rate type | From time | To time | Rate ($) |
| --- | --- | --- | --- |
| **Day** | 06:00 | 20:00 | $38.00 |
| **Night** | 20:00 | 06:00 | $42.93 |
| **Saturday** | All day | All day | $45.91 |
| **Sunday** | All day | All day | $60.85 |

- **The night rule:** If any part of a weekday booking touches the night window (20:00–06:00), the entire booking flips to the night rate ($42.93/hr).
- **The weekend override:** Weekend rates apply across the whole day (midnight to midnight). There is no day/night distinction on Saturdays or Sundays.
- **Timezones:** All time-of-day business rules apply to the local timezone offset provided in the ISO 8601 string, not UTC. Treat the offset as fixed (ignore daylight saving transitions for this exercise).

### General booking constraints

- **Increments:** Bookings must be made in 15-minute increments (minutes must end in `:00`, `:15`, `:30`, or `:45`).
- **Duration:** Minimum booking is 1 hour. Maximum booking is 24 hours.
- **Chronology:** A booking cannot end before or at the exact time it starts.
- **Worker overlap:** Support workers can never have overlapping shifts. If a new booking overlaps with an existing one for that worker, it must be blocked. (Clients _can_ have overlapping bookings.)
