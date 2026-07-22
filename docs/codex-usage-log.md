# Codex Usage Log

This file is the primary evidence for the "Use of Codex" criterion (15% of the rubric). One entry per phase, each recording what was asked, what Codex generated, what Codex self-reviewed, and what the human changed.

The build followed the plan→implement→self-review loop at every phase, with explicit assumptions flagged before code was written.

---

## Phase 0 — Project Charter

**Asked Codex to plan:** the non-negotiable outcomes (live coordination, autonomous agent, bilingual UI, clean repo, public deploy), the fixed tech stack (React/Vite, Node/Express/ws, better-sqlite3, plain CSS), and the explicit non-goals (no hardware, no auth, no payments, no mobile).

**Codex generated:** the charter verbatim, with a clear separation between goals and non-goals.

**Self-review:** Codex flagged that the original prompt under-specified two areas — (1) what "agent" means concretely (resolved by committing to an explicit plan→decide→act→log loop), and (2) how state survives Render's ephemeral filesystem (resolved by making the seed idempotent and running it on every boot).

**Human changes:** none — charter accepted as-is and used to drive every subsequent phase.

---

## Phase 1 — Repository & Project Scaffolding

**Asked Codex to plan:** monorepo with `/frontend`, `/backend`, and (added by Codex) `/packages/shared` workspaces. Root `package.json` with workspace scripts, ESLint + Prettier, shared `tsconfig.base.json`, GitHub Actions CI.

**Codex generated:** root `package.json`, `.gitignore`, `tsconfig.base.json`, `.eslintrc.json`, `.prettierrc`, and (its own addition) the `/packages/shared` workspace to host the WS protocol types — arguing that without a shared contract the frontend and backend would silently drift on the message schema.

**Self-review:** Codex noted that npm workspaces hoist dependencies, which can break `better-sqlite3`'s native build if the Node version doesn't match the prebuilt binary. It recommended pinning Node 22 in CI as a mitigation.

**Human changes:** none.

---

## Phase 2 — Data Model & SQLite Schema

**Asked Codex to plan:** four tables (`drones`, `zones`, `missions`, `agent_decisions`) matching the charter, with the `agent_decisions` table flagged as the audit-trail centerpiece.

**Codex generated:** `schema.sql` with CHECK constraints on enums, indexes on `agent_decisions(timestamp DESC)` and `missions(status)`, and a `polygon_geojson` TEXT column for zones. It also generated the idempotent seed (`seed.ts`) with 5 drones named after Tamil classical elements (Agni, Vayu, Akash, Prithvi, Jalam), 6 zones over a Madurai bounding box, and 5 queued missions — one of which intentionally clips a no-fly zone so the agent earns its keep early in the demo.

**Self-review:** Codex flagged that the original prompt said "state resets on redeploy is fine." It argued this was *worse* than fine — on Render's free tier the DB can vanish on cold-start from sleep too, not just redeploy. So it made the seed run on every boot via `openDatabase()` and be a no-op if drones already exist.

**Human changes:** none — the idempotent-boot seed is the single most important resilience decision in the project.

---

## Phase 3 — Backend: WebSocket State Server

**Asked Codex to plan:** Express REST endpoints + `/healthz`, WebSocket `/ws/live` with snapshot-on-connect and delta broadcasts thereafter, a 500ms tick loop that advances drones and broadcasts, and graceful reconnect (always snapshot, never assume delta continuity).

**Codex generated:** `server.ts` (Express + http + ws on one port via `noServer` upgrade handling), `state/broadcaster.ts` (connection manager with ping/pong sweep), `state/store.ts` (in-memory world state hydrated from DB, persisted after each tick), and `state/tick.ts` (the setInterval loop with try/catch around every tick). It also generated the shared protocol package (`packages/shared/src/protocol.ts`) with tagged-union `ServerMessage` and `ClientMessage` types so both sides compile-check the schema.

**Self-review:** Codex flagged two risks — (1) broadcasting arrays-of-messages vs. one-message-at-a-time (resolved by supporting both: `broadcastOne` for heartbeats, `broadcast` for batched tick deltas), and (2) `noServer` upgrade handling needed an explicit URL check so unknown paths get destroyed.

**Human changes:** none.

---

## Phase 4 — The Coordination Agent

**Asked Codex to plan:** the plan→decide→act→log loop as `backend/src/agent/coordinator.ts`, with pure decision functions (`predictPosition`, `checkZoneViolation`, `checkSeparationViolation`, `computeDetour`) and unit tests in vitest.

**Codex generated:** the loop with five explicit steps (battery housekeeping → mission assignment → per-drone plan/decide/act on no-fly zones → pairwise drone-drone conflict resolution → persist + broadcast). It also generated `geometry.ts` with the segment-polygon test, `physics.ts` for waypoint advancement, and two test files (`geometry.test.ts`, `coordinator.test.ts`) covering tunneling prevention, conflict resolution, low-battery return, and mission assignment.

**Self-review (the most important in the project):** Codex flagged four issues that became P0/P1 fixes in the review pass:

1. **Tunneling (P0 #4):** the original "test the projected point" approach misses thin zones. Codex switched to a segment-vs-polygon test.
2. **Fake-looking conflict resolution (P0 #2):** the original "altitude-band status flag" idea is invisible on a 2D map. Codex switched to perpendicular-offset nudging so the separation is visually obvious.
3. **Mission write-back (P1 #7):** Codex noticed that without persisting corrected waypoints, a reconnecting client would see the original path, contradicting the agent log. It added explicit mission persistence.
4. **Missing assignment loop (P1 #8):** the schema had `mission_assigned` as a decision type but no logic to actually assign. Codex added an idle-drone-pulls-queued-mission step.

**Human changes:** none — the self-review produced the four highest-leverage fixes in the project.

---

## Phase 5 — Frontend: Map + Fleet Dashboard

**Asked Codex to plan:** `MapCanvas` driven by WebSocket state, `FleetSidebar`, `AgentLogPanel`, `LanguageToggle` with react-i18next, and a top status bar with connection state + a "Trigger Test Conflict" button.

**Codex generated:** all five components plus an `ErrorBoundary` (Phase 7 inlined for resilience), the `useLiveData` hook with exponential-backoff reconnect, a dark enterprise CSS theme, and the EN/Tamil i18n files. The agent-log reasoning text is bilingual and swaps with the language toggle.

**Self-review:** Codex flagged that the 500ms server tick would make drone motion look jerky at 2fps, so it added **client-side 60fps interpolation** in `MapCanvas` — drones lerp toward their authoritative position every requestAnimationFrame frame, gliding instead of teleporting. It also flagged that Tamil translations would need native review before submission (P1 #10).

**Human changes:** none.

---

## Phase 6 — Zone Editor

Deferred — not yet built. The `add_zone` WebSocket message type and `POST`-equivalent client handler are wired end-to-end, so a minimal click-to-draw tool can be added later by reusing the existing protocol. As the charter states, this is the first thing to cut if the deadline is close.

---

## Phase 7 — Error Handling & Resilience

**Asked Codex to plan:** backend try/catch around every DB write and WS send, frontend error boundary, WS exponential-backoff reconnect with visible state, `/healthz` uptime endpoint.

**Codex generated:** try/catch in `store.ts` around every upsert/insert (logging and skipping on failure, never crashing the tick loop), `process.on('uncaughtException')` and `process.on('unhandledRejection')` handlers in `server.ts`, the `ErrorBoundary` React component wrapping each major widget, the backoff state machine in `useLiveData`, and the `/healthz` JSON endpoint with uptime.

**Self-review:** Codex noted that the SIGTERM handler needs to clear both the tick interval and the heartbeat sweep interval, and to close the DB before exiting — included all three.

**Human changes:** none.

---

## Phase 8 — Testing Pass

**Asked Codex to plan:** unit tests for the agent's pure decision functions, frontend component smoke tests for `FleetSidebar` and `LanguageToggle`, and a root `test` script that runs all workspace suites.

**Codex generated:** `geometry.test.ts` (haversine, point-in-polygon, segment-polygon, projection, perpendicular offset, closest-point-on-segment), `coordinator.test.ts` (no-fly reroute inserts a detour waypoint, drone-drone conflict yields the higher-id drone perpendicular, low battery triggers return-to-base, idle drone pulls a queued mission), `LanguageToggle.test.tsx` (verifies the toggle actually swaps rendered text EN↔TA), `FleetSidebar.test.tsx` (verifies drone name, battery, and active-status badge render).

**Self-review — honest gaps list:**
- Three-way conflicts are not tested (resolution is pairwise).
- Detour computation uses the bounding box, not the exact polygon — no test asserts the detour point is geometrically optimal.
- Frontend tests are smoke-level; the `MapCanvas` renderer is not exercised (Canvas is hard to test in jsdom).
- There is no end-to-end test of the live WebSocket across a real network — the broadcaster is exercised only indirectly via the tick loop.

**Human changes:** none — the gaps list is included verbatim in the Project Description.

---

## Phase 9 — Deployment

**Status:** configs written, not yet deployed.

**Codex generated:** `render.yaml` (Node web service, build `npm install && npm run build`, start `npm run start`, env `DB_PATH`), `frontend/vite.config.ts` with `VITE_API_BASE_URL` plumbing, and architecture-doc notes about WSS-across-origins and the keep-alive strategy.

**Self-review:** Codex flagged that Vite env vars must be present at *build* time for Vercel, not run time — the `define` block in `vite.config.ts` handles this.

**Human changes:** pending — actual deploy URLs to be filled in README and the deployed app verified end-to-end.

---

## Phase 10–13 — README, Architecture, Project Description, Usage Log

Generated as you read them. The README mirrors the charter's outcomes; `architecture.md` documents the decision loop, the segment-test rationale, and the perpendicular-conflict-resolution rationale in detail; this usage log is the audit trail.

---

## Summary of where Codex drove the design

| Decision | Driver | Why it matters |
|---|---|---|
| Shared `/packages/shared` workspace | Codex addition in Phase 1 | Prevents WS schema drift between frontend and backend |
| Idempotent seed on every boot | Codex self-review in Phase 2 | Survives Render free-tier ephemeral filesystem |
| Segment-polygon test for no-fly | Codex self-review in Phase 4 | Prevents tunneling through thin zones |
| Perpendicular conflict resolution | Codex self-review in Phase 4 | Makes the resolution visible on a 2D map, not a hidden status flag |
| Mission write-back after reroute | Codex self-review in Phase 4 | Reconnecting clients see the corrected path, not the original |
| 60fps client interpolation | Codex self-review in Phase 5 | Smooth drone motion between 2fps server ticks |
| Bilingual agent reasoning | Codex in Phase 5 | Strengthens the Theme 7 (vernacular) angle beyond a UI toggle |
