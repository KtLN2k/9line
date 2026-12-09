# ADR-0002: Prevent double booking with D1 tick reservations

- Status: accepted (schema in Stage 1, implementation + tests in Stage 3)
- Date: 2026-12-09

## Context
Two customers can submit the same time at the same moment. "SELECT free? then INSERT" is a race.
D1 has no row locks or exclusion constraints, but `D1Database.batch()` runs statements as one SQLite
transaction and rolls back entirely on any error, and D1 serializes writes per database.

## Decision
- Table `booking_reservations(business_id, resource_id, tick, booking_id)` with `UNIQUE(resource_id, tick)`.
- `tick = floor(epoch_ms / 300000)` (5-minute grid in UTC). A booking occupies every tick in
  `[start − buffer_before, end + buffer_after)`.
- `resource_id` = staff id (later: room/chair resources use the same table).
- Create: one batch → `INSERT bookings`, `INSERT booking_reservations` × n, `INSERT booking_events`. Any UNIQUE
  violation → whole batch rolls back → API returns 409 `SLOT_TAKEN`.
- Cancel: batch → `DELETE booking_reservations WHERE booking_id = ?`, update status, insert event.
- Reschedule: batch → delete old ticks, insert new ticks, update booking, insert event. A conflict rolls back
  the delete too, so the original slot is never released before the new one is secured.
- Manual bookings and external busy blocks (Google free/busy, Stage 5) insert into the same table, so they
  participate in the same constraint.
- Availability reads are advisory; the batch is the authority.

## Constraints
- Service durations and buffers must be multiples of 5 minutes (validated). Slot interval (e.g. 15) is
  independent of the tick.
- A 3-hour service with buffers ≈ 40 rows; fine for D1 (100 bound params limit per statement → one statement per tick row, batched).
- "Any available staff" picks a staff member server-side and retries the batch with the next candidate on 409 (bounded).

## Alternatives considered
- **Durable Object per business** as a serialized lock: strong and flexible (arbitrary granularity) but adds a
  second consistency domain (DO state vs D1), more cost and code. Keep as fallback if tick rows become a bottleneck.
- **Interval overlap check inside a single SQL statement** (`INSERT … SELECT … WHERE NOT EXISTS`): correct
  only because D1 serializes writes; relies on an implementation detail rather than a constraint. Rejected.

## Test obligations (Stage 3)
Parallel identical requests (exactly one 201, rest 409); different durations overlapping partially; buffers;
crossing midnight; DST start/end in Asia/Jerusalem; time-off; cancel then rebook; reschedule onto self-overlap;
reschedule into a conflict (original kept); manual booking vs online; external busy block.
