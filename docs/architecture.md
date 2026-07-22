# KisanDrone — Architecture

## Overview

KisanDrone is a real-time, server-authoritative drone-coordination simulator. The browser is a thin renderer; all drone state, physics, and decisions live on the backend and are broadcast to clients over WebSocket. This architectural choice (vs. a client-only canvas animation) is what makes the system a genuine "coordination platform" — multiple operators could connect simultaneously and see the same world state.

## Components

### 1. Shared package (`packages/shared`)

The single source of truth for the WebSocket protocol and domain model. Both workspaces import it, so a renamed field or a changed message shape is a compile error, not a silent runtime drift.

- `domain.ts` — `Drone`, `Zone`, `Mission`, `AgentDecision`, `Waypoint`, etc.
- `protocol.ts` — tagged-union `ServerMessage` and `ClientMessage` types.
- `config.ts` — shared constants (`SAFETY_RADIUS_M`, `DRONE_SPEED_MPS`, `TICK_MS`, `MADURAI_BOUNDS`, etc.) so the frontend draws halos and the backend enforces separation at the same radius.

### 2. Backend (`backend`)

Node.js + Express + native `ws`, on a single HTTP port (required for one Render service).

**Database layer** (`src/db/`):
- `schema.sql` — `drones`, `zones`, `missions`, `agent_decisions` tables. `agent_decisions` is the audit trail — the single most important table in the schema, written to on every agent action.
- `index.ts` — better-sqlite3 wrapper with row→domain mappers and idempotent upserts.
- `seed.ts` — idempotent; runs on every boot. If the DB is empty (which it will be on Render's ephemeral free-tier filesystem after a cold start), it rebuilds 5 drones, 6 zones, 5 queued missions. This makes the demo resilient to disk wipes.

**Agent** (`src/agent/`):
- `geometry.ts` — pure functions: `haversineMeters`, `projectPoint`, `bearingDeg`, `pointInPolygon`, `segmentIntersectsPolygon`, `perpendicularOffset`, `closestPointOnSegment`. All unit-tested.
- `physics.ts` — advances a drone along its mission waypoints by `DRONE_SPEED_MPS * TICK_MS` per tick; snaps to the waypoint when close, then advances the index.
- `coordinator.ts` — the plan → decide → act → log loop (see "Decision loop" below).

**State** (`src/state/`):
- `store.ts` — in-memory world state hydrated from DB on boot, mutated each tick, persisted back to DB after each tick.
- `broadcaster.ts` — tracks connected WebSocket clients, sends a fresh full snapshot on every connect, broadcasts deltas per tick.
- `tick.ts` — the 500ms `setInterval` loop: read state → advance physics → run agent → persist + broadcast.

### 3. Frontend (`frontend`)

React + Vite + plain CSS, dark enterprise theme.

- `useLiveData` hook — single WebSocket connection with exponential-backoff reconnect (1s → 2s → 4s → … capped at 10s). Every reconnect resets to the server's fresh snapshot.
- `MapCanvas` — Canvas renderer driven by server state with **client-side 60fps interpolation**: drones glide smoothly between 2fps server updates instead of teleporting.
- `FleetSidebar`, `AgentLogPanel`, `LanguageToggle`, `StatusBar` — see README.

## Decision loop

Every 500ms tick, in `runAgentTick()`:

```
STEP A: Battery + status housekeeping
        - drain battery by status (active > returning > idle)
        - if returning drone reached home pad, fast-charge to 100%
        - once charged, release mission and go idle

STEP B: Mission assignment
        - for each idle drone with battery above threshold:
          assign the next queued mission, mark active, log `mission_assigned`
        - idle drones below threshold → command return-to-base

STEP C: Per active drone — PLAN / DECIDE / ACT on no-fly zones and battery
        - PLAN:    project position 4s ahead along current heading
        - DECIDE:  does the projected SEGMENT cross any no-fly zone polygon?
        - ACT:     if yes, compute detour (offset from zone's bounding box),
                   insert it into the mission's waypoint list, mark as
                   insertedByAgent so the canvas draws it as a reroute marker
        - DECIDE:  is battery below threshold? → return-to-base

STEP D: Pairwise drone-drone conflict resolution
        - for each pair of active drones:
          - project both 4s ahead; if separation < SAFETY_RADIUS_M:
            higher-id drone yields perpendicular to the conflict axis,
            an agent-inserted waypoint is added to its mission
        - log `conflict_resolved`

STEP E: Persist + broadcast
        - drones and missions upserted to DB
        - decisions inserted to agent_decisions (capped ring buffer of 50)
        - deltas broadcast to all connected WebSocket clients
```

## Why a segment test, not a point test?

A naive implementation projects the drone's future position N seconds ahead and tests whether that single point is inside a no-fly polygon. The failure mode: at a 500ms tick, a fast drone aimed at a *thin* zone can pass entirely through it between ticks — the projected point lands on the far side, never inside, and the agent never sees the violation.

KisanDrone tests the **segment** from the drone's current position to its projected future position against the zone polygon (segment-intersects-polygon). This catches through-tunneling and partial-edge crossings. See `segmentIntersectsPolygon()` in `backend/src/agent/geometry.ts`.

## Why perpendicular conflict resolution, not altitude bands?

In a 2D simulation, "the yielding drone climbs to a different altitude band" can only be represented as a status flag — the drone visually still overlaps the other drone on the map. That looks fake on a demo video, especially during the 50 most important seconds (the conflict-resolution beat at 0:50–1:40 of the demo script).

Instead, KisanDrone nudges the yielding drone **perpendicular to the conflict axis** by `SAFETY_RADIUS_M * 1.4`, so the separation is visibly maintained on the 2D map. The inserted waypoint is marked `insertedByAgent` and drawn as a distinct reroute marker.

## Resilience

- **Backend:** every DB write and WebSocket send is wrapped in try/catch; a crashed tick logs and is skipped, never crashes the loop. `process.on('uncaughtException')` and `process.on('unhandledRejection')` handlers log and continue.
- **Frontend:** an `ErrorBoundary` wraps each major widget (FleetSidebar, MapCanvas, AgentLogPanel) so a rendering bug in one doesn't blank the dashboard.
- **WebSocket client:** exponential backoff reconnect with a visible "Reconnecting…" state in the status bar — no silent freezes.
- **Database:** idempotent seed on every boot — wiped DBs self-heal within one tick.

## Known limitations

- **2D simulation** — no real flight physics, wind, or terrain.
- **Pairwise conflict resolution** — three-way conflicts are resolved pairwise, not jointly; two drones yielding in opposite directions could create a new conflict next tick (caught and re-resolved next tick).
- **Bounding-box detours** — the no-fly detour uses the zone's bounding box, not the exact polygon shape.
- **Single shared operator view** — no auth, no multi-tenant.
- **Render free-tier** — no persistent disk; SQLite state resets on redeploy unless a paid disk is attached. The idempotent seed makes this self-healing, but historical decisions are not preserved across redeploys.

## Keep-alive strategy (Render free tier)

Render free web services sleep after 15 minutes of inactivity and cold-start in 30–60s. To keep the demo's "first load within 10 seconds" SLA achievable:

1. Configure a free uptime monitor (UptimeRobot or cron-job.org) to ping `https://<backend>.onrender.com/healthz` every 5 minutes.
2. Run a second independent monitor from a different provider as redundancy.
3. Document this dependency in the Project Description so a slow first load is attributed to cold start, not to a broken app.
