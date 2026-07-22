/**
 * In-memory world state. The DB is the source of truth for persistence; the
 * store is the source of truth for the live tick loop. We hydrate from DB on
 * boot, mutate in memory each tick, and persist back after each tick.
 *
 * Keeping this in memory means the tick loop never blocks on disk reads.
 */
import type { AgentDecision, Drone, Mission, Zone } from '@kisandrone/shared';
import { MAX_RECENT_DECISIONS } from '@kisandrone/shared';
import * as db from '../db/index.js';

export interface WorldState {
  drones: Map<string, Drone>;
  missions: Map<string, Mission>;
  zones: Map<string, Zone>;
  /** Most-recent-first ring buffer of decisions. */
  recentDecisions: AgentDecision[];
}

let state: WorldState | null = null;

export function hydrateFromDb(): WorldState {
  const drones = new Map<string, Drone>();
  const missions = new Map<string, Mission>();
  const zones = new Map<string, Zone>();
  for (const d of db.getAllDrones()) drones.set(d.id, d);
  for (const m of db.getAllMissions()) missions.set(m.id, m);
  for (const z of db.getAllZones()) zones.set(z.id, z);
  state = {
    drones,
    missions,
    zones,
    recentDecisions: db.getRecentDecisions(MAX_RECENT_DECISIONS),
  };
  return state;
}

export function getState(): WorldState {
  if (!state) throw new Error('World state not hydrated');
  return state;
}

export function snapshot(): {
  drones: Drone[];
  zones: Zone[];
  missions: Mission[];
  recentDecisions: AgentDecision[];
} {
  const s = getState();
  return {
    drones: [...s.drones.values()],
    zones: [...s.zones.values()],
    missions: [...s.missions.values()],
    recentDecisions: s.recentDecisions.slice(0, MAX_RECENT_DECISIONS),
  };
}

/** Apply a full agent-run result, persist to DB, and return what changed. */
export function applyTickResult(
  result: {
    drones: Drone[];
    missions: Mission[];
    decisions: AgentDecision[];
  },
  broadcast: (msgs: import('@kisandrone/shared').ServerMessage[]) => void,
): void {
  const s = getState();
  const messages: import('@kisandrone/shared').ServerMessage[] = [];

  // Update + broadcast drones.
  for (const d of result.drones) {
    s.drones.set(d.id, d);
    try {
      db.upsertDrone(d);
    } catch (e) {
      // Never crash the tick loop on a DB write failure (P2 fix #13).
      console.error('[store] drone upsert failed', e);
    }
    messages.push({ type: 'drone_update', drone: d });
  }

  // Update + broadcast missions. Only emit updates for missions whose state
  // actually changed (status, waypoints, droneId).
  for (const m of result.missions) {
    const prev = s.missions.get(m.id);
    const changed =
      !prev ||
      prev.status !== m.status ||
      prev.droneId !== m.droneId ||
      prev.waypoints.length !== m.waypoints.length ||
      prev.completedAt !== m.completedAt;
    s.missions.set(m.id, m);
    try {
      db.upsertMission(m);
    } catch (e) {
      console.error('[store] mission upsert failed', e);
    }
    if (changed) {
      messages.push({ type: 'mission_update', mission: m });
    }
  }

  // Persist + broadcast decisions.
  for (const decision of result.decisions) {
    try {
      db.insertDecision(decision);
    } catch (e) {
      console.error('[store] decision insert failed', e);
    }
    s.recentDecisions.unshift(decision);
    if (s.recentDecisions.length > MAX_RECENT_DECISIONS) {
      s.recentDecisions.length = MAX_RECENT_DECISIONS;
    }
    messages.push({ type: 'agent_decision', decision });
  }

  if (messages.length > 0) {
    broadcast(messages);
  }
}

/** Add a runtime-drawn zone and broadcast it. */
export function addZone(zone: Zone): void {
  const s = getState();
  s.zones.set(zone.id, zone);
  try {
    db.insertZone(zone);
  } catch (e) {
    console.error('[store] zone insert failed', e);
  }
}

export function getZones(): Zone[] {
  return [...getState().zones.values()];
}
