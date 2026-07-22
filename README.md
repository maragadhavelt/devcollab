# KisanDrone 🚜🛰️

**Agricultural drone coordination platform for smallholder and mid-size farms in the Madurai region of Tamil Nadu, India.**

KisanDrone simulates and coordinates a fleet of five agricultural drones performing crop-monitoring and spraying sweeps over a live map, while autonomously avoiding no-fly zones, resolving airspace conflicts between drones, and reporting every decision it makes to a bilingual (English / Tamil) operator dashboard.

> Codex India Hackathon 2026 — Theme 6 (AI Agents for Bharat's Businesses) / Theme 7 (Vernacular & Local Discovery).

## Live demo

- **Frontend (Vercel):** _add deployed URL here after Phase 9_
- **Backend (Render):** _add deployed URL here after Phase 9_
- **Demo video:** _add link here_

No credentials required — the dashboard is a single shared operator view.

## What it does

- **Real-time multi-drone simulation** with server-authoritative state synced over WebSocket to any number of connected dashboards.
- **Autonomous coordination agent** that runs a `plan → decide → act → log` loop every 500ms, projects each drone's future position, and:
  - reroutes drones around **no-fly zones** using a segment-vs-polygon test (no tunneling through thin zones),
  - resolves **drone-drone conflicts** by nudging the lower-priority drone perpendicular to the conflict axis so separation stays visibly maintained,
  - commands **low-battery returns** to the home charging pad,
  - auto-assigns queued missions to idle drones,
  - **logs every decision** with bilingual reasoning text to an audit trail streamed live to the dashboard.
- **Bilingual UI** — every status, zone name, button, and agent-log reasoning string has a Tamil rendering.
- **Live agent-decision feed** — a prominent panel where a judge can literally read the agent "thinking."

## Architecture

```
┌──────────────┐   WebSocket /ws/live (snapshot + deltas)   ┌──────────────┐
│  React (Vite)│ ◀──────────────────────────────────────── │ Node + ws    │
│  (Vercel)    │ ────── trigger conflict / add zone ─────▶ │ (Render)     │
└──────────────┘                                           └──────┬───────┘
       ▲                                                           │
       │ 60fps client-side interpolation of server positions       │ tick (500ms)
       │                                                           ▼
       │                                              ┌────────────────────────┐
       │                                              │ Coordination Agent     │
       │                                              │ plan → decide → act →  │
       │                                              │ log                    │
       │                                              └───────────┬────────────┘
       │                                                          │ read/write
       │                                                          ▼
       │                                              ┌────────────────────────┐
       │                                              │ SQLite (better-sqlite3)│
       │                                              │ drones, zones,         │
       │                                              │ missions, agent_       │
       │                                              │ decisions              │
       │                                              └────────────────────────┘
```

See `docs/architecture.md` for the full data-flow and decision-loop details.

## How the coordination agent works

Every 500ms tick, after physics advances drones along their waypoints, the agent runs across all active drones:

1. **PLAN** — project each drone's position 4 seconds ahead along its current heading.
2. **DECIDE** — test the projected **segment** (not just the endpoint) against every active no-fly zone, and test pairwise separation against every other drone's projected position.
3. **ACT** — if a violation is predicted:
   - no-fly → insert a detour waypoint offset outward from the zone's bounding box.
   - drone-drone → the higher-id drone yields perpendicular (visible on the 2D map).
   - low battery → command return-to-base.
4. **LOG** — write a row to `agent_decisions` with bilingual reasoning text. Every act is persisted and broadcast.

The agent's pure decision functions (`predictPosition`, `checkZoneViolation`, `checkSeparationViolation`, `computeDetour`) are unit-tested in `backend/src/agent/*.test.ts`.

## Local development

Prerequisites: Node.js 20+ (tested on Node 22), npm 10+.

```bash
git clone <repo-url>
cd kisandrone
npm install            # installs all workspaces
npm run dev            # runs shared (watch), backend, and frontend concurrently
```

- Frontend: http://localhost:5173
- Backend: http://localhost:4000 (`/api/drones`, `/api/zones`, `/api/missions`, `/api/agent-log`, `/healthz`)
- WebSocket: ws://localhost:5173/ws/live (proxied to :4000)

The Vite dev server proxies `/api`, `/healthz`, and `/ws` to the backend.

## Testing

```bash
npm test               # runs all workspace test suites
```

Unit tests cover the agent's geometry primitives (haversine, point-in-polygon, segment-polygon, projection, perpendicular offset), its decision functions (zone violation, separation violation, detour computation), and its end-to-end tick behavior (no-fly reroute, conflict resolution, low-battery return, mission assignment). Frontend smoke tests verify the language toggle actually swaps rendered text.

**Honest gaps (Phase 8):** three-way conflicts are resolved pairwise, not jointly; the detour algorithm uses the zone's bounding box rather than the exact polygon; frontend tests are smoke-level and do not exercise the canvas renderer; there is no integration test for the live WebSocket across a real network. These limitations are also documented in the Project Description Google Doc.

## Deployment

- **Backend (Render):** `render.yaml` included. Set env var `DB_PATH` to a Render persistent disk mount if you want state to survive redeploy; otherwise the idempotent seed rebuilds a working demo state on every boot.
- **Frontend (Vercel):** set `VITE_API_BASE_URL` to the Render backend URL (e.g. `https://kisandrone.onrender.com`). Vercel serves HTTPS, so the client connects via WSS automatically.
- **Keep-alive:** the `/healthz` endpoint is intended to be pinged every 5–10 minutes by a free uptime monitor (UptimeRobot or cron-job.org) to keep the Render free tier warm.

## Repository layout

```
kisandrone/
├── packages/
│   └── shared/                # domain types + WS protocol (single source of truth)
├── backend/
│   ├── src/
│   │   ├── agent/             # coordinator.ts, physics.ts, geometry.ts + tests
│   │   ├── db/                # schema.sql, better-sqlite3 layer, idempotent seed
│   │   ├── state/             # store, broadcaster, tick loop
│   │   └── server.ts          # Express + ws entry point
│   └── render.yaml
├── frontend/
│   ├── src/
│   │   ├── components/        # MapCanvas, FleetSidebar, AgentLogPanel, etc.
│   │   ├── hooks/             # useLiveData (WS + reconnect logic)
│   │   ├── i18n/              # en.json, ta.json
│   │   └── App.tsx
│   └── vercel.json
├── docs/
│   ├── architecture.md
│   └── codex-usage-log.md
└── .github/workflows/ci.yml
```

## License

MIT — see `LICENSE`. Required for a clean public repo for the hackathon originality check.
