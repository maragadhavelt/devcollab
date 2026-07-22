/**
 * Shared simulation constants. Kept in `shared` so the frontend can render
 * the safety halo at the same radius the backend enforces, without one side
 * silently diverging from the other.
 */

/** Meters of separation required between any two drones at all times. */
export const SAFETY_RADIUS_M = 60;

/** How far a detour waypoint is offset outward from a no-fly zone's bounding box. */
export const DETOUR_OFFSET_M = 80;

/** Meters per second a drone travels along its mission path. */
export const DRONE_SPEED_MPS = 12;

/** Battery % drained per simulation tick (0.5s). Active flight drains faster. */
export const BATTERY_DRAIN_PER_TICK = {
  active: 0.04,
  idle: 0.01,
  returning: 0.05,
};

/** Battery threshold below which the agent commands a return-to-base. */
export const LOW_BATTERY_THRESHOLD = 25;

/** Battery at which a drone can resume missions after charging. */
export const CHARGED_THRESHOLD = 95;

/** Simulation tick interval in ms. */
export const TICK_MS = 500;

/** Seconds into the future the agent projects each drone's position. */
export const PROJECTION_HORIZON_S = 4;

/** Drone IDs are `drone-1` .. `drone-5`. */
export const FLEET_SIZE = 5;

/** Bounding box of the operating area near Madurai, Tamil Nadu. */
export const MADURAI_BOUNDS = {
  minLat: 9.85,
  minLng: 78.0,
  maxLat: 10.05,
  maxLng: 78.25,
} as const;

/** Single shared home/charging pad location (center of operating area). */
export const HOME_PAD = {
  lat: 9.95,
  lng: 78.12,
} as const;
