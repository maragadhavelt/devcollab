import { describe, expect, it } from 'vitest';
import type { Drone, Mission, Zone } from '@kisandrone/shared';
import { runAgentTick } from './coordinator.js';

const NO_FLY_ZONE: Zone = {
  id: 'zone-test-nf',
  name: 'Test No-Fly',
  nameTa: 'சோதனை பறக்க-முடியாத பகுதி',
  type: 'no_fly',
  active: true,
  polygon: {
    coordinates: [
      { lat: 10.0, lng: 10.0 },
      { lat: 10.0, lng: 10.02 },
      { lat: 10.02, lng: 10.02 },
      { lat: 10.02, lng: 10.0 },
      { lat: 10.0, lng: 10.0 },
    ],
  },
};

function mkDrone(overrides: Partial<Drone> = {}): Drone {
  return {
    id: 'drone-1',
    name: 'Test',
    nameTa: 'சோதனை',
    status: 'active',
    batteryPct: 80,
    position: { lat: 9.99, lng: 9.99 },
    heading: 45,
    missionId: 'm1',
    nextWaypointIndex: 0,
    lastUpdatedAt: Date.now(),
    ...overrides,
  };
}

function mkMission(overrides: Partial<Mission> = {}): Mission {
  return {
    id: 'm1',
    droneId: 'drone-1',
    waypoints: [
      { lat: 10.01, lng: 10.01 }, // crosses the no-fly zone
      { lat: 10.03, lng: 10.03 },
    ],
    status: 'in_progress',
    startedAt: Date.now(),
    completedAt: null,
    label: 'test',
    ...overrides,
  };
}

describe('runAgentTick — no-fly violation prevention', () => {
  it('inserts a detour waypoint when a drone is projected to enter a no-fly zone', () => {
    const drone = mkDrone({ position: { lat: 9.99, lng: 9.99 }, heading: 45 });
    const mission = mkMission();
    const result = runAgentTick([drone], [mission], [NO_FLY_ZONE], Date.now());

    const nfDecisions = result.decisions.filter(
      (d) => d.decisionType === 'no_fly_violation_prevented',
    );
    expect(nfDecisions.length).toBe(1);
    expect(nfDecisions[0].reasoningText).toContain('Test No-Fly');
    expect(nfDecisions[0].reasoningTextTa).toContain('சோதனை');

    // Mission should now have an inserted detour waypoint at the front.
    const updatedMission = result.missions.find((m) => m.id === 'm1')!;
    expect(updatedMission.waypoints.length).toBeGreaterThan(2);
    expect(updatedMission.waypoints[0].insertedByAgent).toBe(true);
  });
});

describe('runAgentTick — drone-drone conflict resolution (P0 fix #2)', () => {
  it('nudges the higher-id drone perpendicular when two drones converge', () => {
    const a = mkDrone({
      id: 'drone-1',
      name: 'Alpha',
      nameTa: 'ஆல்ஃபா',
      position: { lat: 10.0, lng: 9.99 },
      heading: 90, // due east
      missionId: 'm1',
      nextWaypointIndex: 0,
    });
    const b = mkDrone({
      id: 'drone-2',
      name: 'Beta',
      nameTa: 'பீட்டா',
      position: { lat: 10.0, lng: 10.01 },
      heading: 270, // due west — head-on
      missionId: 'm2',
      nextWaypointIndex: 0,
    });
    const m1 = mkMission({ id: 'm1', droneId: 'drone-1', waypoints: [{ lat: 10.0, lng: 10.05 }] });
    const m2 = mkMission({ id: 'm2', droneId: 'drone-2', waypoints: [{ lat: 10.0, lng: 9.95 }] });

    const result = runAgentTick([a, b], [m1, m2], [], Date.now());

    const conflictDecisions = result.decisions.filter(
      (d) => d.decisionType === 'conflict_resolved',
    );
    expect(conflictDecisions.length).toBe(1);

    // drone-2 has the higher id → it should be the one that yields.
    expect(conflictDecisions[0].droneId).toBe('drone-2');
    expect(conflictDecisions[0].reasoningText).toContain('Beta');
    expect(conflictDecisions[0].reasoningText).toContain('Alpha');
    expect(conflictDecisions[0].reasoningTextTa).toContain('பீட்டா');

    // The yielding drone's mission should have an inserted detour waypoint.
    const yieldingMission = result.missions.find((m) => m.id === 'm2')!;
    expect(yieldingMission.waypoints[0].insertedByAgent).toBe(true);
  });
});

describe('runAgentTick — low battery return', () => {
  it('commands a return-to-base when battery drops below threshold', () => {
    const drone = mkDrone({
      status: 'idle',
      batteryPct: 15,
      missionId: null,
      nextWaypointIndex: null,
    });
    const result = runAgentTick([drone], [], [], Date.now());
    const rtb = result.decisions.find((d) => d.decisionType === 'low_battery_return');
    expect(rtb).toBeDefined();
    expect(rtb!.reasoningText).toContain('15%');
    expect(rtb!.reasoningTextTa).toContain('பேட்டரி');

    const updated = result.drones.find((d) => d.id === 'drone-1')!;
    expect(updated.status).toBe('returning');
  });
});

describe('runAgentTick — mission assignment (P1 fix #8)', () => {
  it('assigns a queued mission to an idle drone with enough battery', () => {
    const drone = mkDrone({
      id: 'drone-9',
      status: 'idle',
      batteryPct: 90,
      missionId: null,
      nextWaypointIndex: null,
    });
    const queued: Mission = {
      id: 'm-queued',
      droneId: null,
      waypoints: [{ lat: 10.0, lng: 10.0 }],
      status: 'queued',
      startedAt: null,
      completedAt: null,
      label: 'queued mission',
    };
    const result = runAgentTick([drone], [queued], [], Date.now());
    const assign = result.decisions.find((d) => d.decisionType === 'mission_assigned');
    expect(assign).toBeDefined();
    expect(result.drones[0].status).toBe('active');
    expect(result.drones[0].missionId).toBe('m-queued');
  });
});
