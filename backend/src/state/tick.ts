/**
 * Simulation tick orchestrator.
 *
 * Each tick:
 *   1. Read current world state.
 *   2. Advance drone physics along their missions.
 *   3. Run the coordination agent (plan → decide → act → log).
 *   4. Persist + broadcast results.
 *
 * Any exception inside a tick is logged and the tick is skipped (P2 fix #13).
 * The loop itself never dies.
 */
import type { Drone, Mission, ServerMessage } from '@kisandrone/shared';
import { TICK_MS } from '@kisandrone/shared';
import { runAgentTick } from '../agent/coordinator.js';
import { advanceDrone } from '../agent/physics.js';
import type { Broadcaster } from './broadcaster.js';
import { getState, applyTickResult } from './store.js';

let conflictTriggerPending = false;

/**
 * Request that the next tick nudge two drones onto a converging course.
 * Called when a client sends `trigger_test_conflict`.
 */
export function requestTestConflict(): void {
  conflictTriggerPending = true;
}

export function startTickLoop(broadcaster: Broadcaster): NodeJS.Timeout {
  const broadcast = (msgs: ServerMessage[]) => broadcaster.broadcast(msgs);

  return setInterval(() => {
    try {
      tickOnce(broadcast);
    } catch (e) {
      console.error('[tick] tick failed, skipping — loop continues', e);
    }
  }, TICK_MS);
}

function tickOnce(broadcast: (msgs: ServerMessage[]) => void): void {
  const s = getState();
  const now = Date.now();

  let drones = [...s.drones.values()];
  let missions = [...s.missions.values()];

  // 0. If a test conflict was requested, nudge two drones toward each other
  //    by overriding their next waypoint toward a shared midpoint.
  if (conflictTriggerPending) {
    conflictTriggerPending = false;
    [drones, missions] = applyTestConflict(drones, missions);
  }

  // 1. Advance physics for every active or returning drone.
  const missionMap = new Map(missions.map((m) => [m.id, m]));
  const newDrones: Drone[] = [];
  const newMissions: Mission[] = [...missions];

  for (const drone of drones) {
    if (drone.status === 'active' || drone.status === 'returning') {
      const mission = drone.missionId ? missionMap.get(drone.missionId) : undefined;
      const result = advanceDrone(drone, mission);
      newDrones.push(result.drone);
      if (result.mission) {
        const idx = newMissions.findIndex((m) => m.id === result.mission!.id);
        if (idx >= 0) newMissions[idx] = result.mission;
        else newMissions.push(result.mission);
      }
    } else {
      newDrones.push(drone);
    }
  }

  // 2. Run the coordination agent.
  const result = runAgentTick(newDrones, newMissions, [...s.zones.values()], now);

  // 3. Persist + broadcast.
  applyTickResult(result, broadcast);
}

/**
 * Force two active drones onto a converging path by overriding their next
 * waypoint to a shared midpoint — purely so the demo can show the agent
 * resolving a conflict on command.
 */
function applyTestConflict(drones: Drone[], missions: Mission[]): [Drone[], Mission[]] {
  const active = drones.filter((d) => d.status === 'active');
  if (active.length < 2) {
    console.warn('[test-conflict] need ≥2 active drones, have', active.length);
    return [drones, missions];
  }
  const [a, b] = active;
  const mid = {
    lat: (a.position.lat + b.position.lat) / 2,
    lng: (a.position.lng + b.position.lng) / 2,
  };
  const newDrones = drones.map((d) => {
    if (d.id !== a.id && d.id !== b.id) return d;
    return { ...d, nextWaypointIndex: 0 };
  });
  const newMissions = missions.map((m) => {
    if (m.id !== a.missionId && m.id !== b.missionId) return m;
    return {
      ...m,
      waypoints: [
        { ...mid, label: 'Test conflict convergence point', insertedByAgent: true },
        ...m.waypoints,
      ],
    };
  });
  console.log(`[test-conflict] nudged ${a.id} and ${b.id} toward midpoint`);
  return [newDrones, newMissions];
}
