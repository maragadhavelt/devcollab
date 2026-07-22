/**
 * Drone physics: advances each drone along its current mission's waypoints.
 *
 * Pure, deterministic, side-effect free — takes state in, returns new state
 * out. The simulation tick (server.ts) calls this, then runs the agent,
 * then persists the result.
 */
import type { Drone, Mission } from '@kisandrone/shared';
import { DRONE_SPEED_MPS, TICK_MS } from '@kisandrone/shared';
import { bearingDeg, haversineMeters, projectPoint } from './geometry.js';

const TICK_SECONDS = TICK_MS / 1000;
const DISTANCE_PER_TICK_M = DRONE_SPEED_MPS * TICK_SECONDS;

/**
 * Advance a drone toward the next waypoint of its mission.
 * Returns the updated drone AND the updated mission (if its status/index
 * changed). If the drone reached its final waypoint, the mission is marked
 * completed and the drone goes idle.
 */
export function advanceDrone(
  drone: Drone,
  mission: Mission | undefined,
): { drone: Drone; mission: Mission | undefined; reachedWaypoint: boolean } {
  if (!mission || drone.nextWaypointIndex == null) {
    return { drone, mission, reachedWaypoint: false };
  }

  const target = mission.waypoints[drone.nextWaypointIndex];
  if (!target) {
    // Waypoints exhausted — complete mission.
    return {
      drone: {
        ...drone,
        status: 'idle',
        missionId: null,
        nextWaypointIndex: null,
      },
      mission: { ...mission, status: 'completed', completedAt: Date.now() },
      reachedWaypoint: true,
    };
  }

  const distanceToTarget = haversineMeters(drone.position, target);
  const heading = bearingDeg(drone.position, target);

  // If the drone would overshoot the target this tick, snap to it and
  // advance to the next waypoint.
  if (distanceToTarget <= DISTANCE_PER_TICK_M) {
    const newIndex = drone.nextWaypointIndex + 1;
    if (newIndex >= mission.waypoints.length) {
      return {
        drone: {
          ...drone,
          position: { lat: target.lat, lng: target.lng },
          heading,
          status: 'idle',
          missionId: null,
          nextWaypointIndex: null,
        },
        mission: { ...mission, status: 'completed', completedAt: Date.now() },
        reachedWaypoint: true,
      };
    }
    return {
      drone: {
        ...drone,
        position: { lat: target.lat, lng: target.lng },
        heading,
        nextWaypointIndex: newIndex,
      },
      mission,
      reachedWaypoint: true,
    };
  }

  // Otherwise, move DISTANCE_PER_TICK_M toward the target along the heading.
  const newPosition = projectPoint(drone.position, heading, DISTANCE_PER_TICK_M);
  return {
    drone: { ...drone, position: newPosition, heading },
    mission,
    reachedWaypoint: false,
  };
}
