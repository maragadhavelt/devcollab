/**
 * KisanDrone shared domain model.
 *
 * These types are the single source of truth for the WebSocket protocol
 * and REST payloads between frontend and backend. Importing from
 * `@kisandrone/shared` in both workspaces guarantees the schema cannot
 * silently drift.
 */

/** Geographic coordinate in WGS84 (EPSG:4326). */
export interface LatLng {
  lat: number;
  lng: number;
}

/** Cardinal heading in degrees, 0 = north, clockwise positive. */
export type Heading = number;

/** Drone operational status. */
export type DroneStatus = 'idle' | 'active' | 'returning' | 'fault';

/** One leg of a mission — a waypoint the drone must reach in order. */
export interface Waypoint extends LatLng {
  /** Optional label, e.g. "spray row 3 end". */
  label?: string;
  /** True when the agent inserted this waypoint as a reroute (drawn differently). */
  insertedByAgent?: boolean;
}

/** A drone in the fleet. */
export interface Drone {
  id: string;
  name: string;
  /** Tamil display name. */
  nameTa: string;
  status: DroneStatus;
  /** Battery percentage 0–100. */
  batteryPct: number;
  position: LatLng;
  heading: Heading;
  /** Mission currently assigned, if any. */
  missionId: string | null;
  /** Index of the next waypoint in the mission's path the drone is heading to. */
  nextWaypointIndex: number | null;
  /** Epoch ms of last state update. */
  lastUpdatedAt: number;
}

/** What a zone is for. */
export type ZoneType = 'no_fly' | 'crop_priority' | 'charging_pad';

/** GeoJSON-style polygon: outer ring only (no holes for simplicity). */
export interface Polygon {
  /** Outer ring, at least 3 points; first and last point should be equal. */
  coordinates: LatLng[];
}

/** A region of interest on the map. */
export interface Zone {
  id: string;
  name: string;
  nameTa: string;
  type: ZoneType;
  polygon: Polygon;
  active: boolean;
}

/** Mission lifecycle state. */
export type MissionStatus = 'queued' | 'in_progress' | 'completed' | 'aborted';

/** A drone's flight plan. */
export interface Mission {
  id: string;
  droneId: string | null;
  waypoints: Waypoint[];
  status: MissionStatus;
  startedAt: number | null;
  completedAt: number | null;
  /** Human-readable purpose, e.g. "Spray sweep — paddy block 2". */
  label: string;
}

/** What the coordination agent can decide to do. */
export type AgentDecisionType =
  | 'reroute'
  | 'conflict_resolved'
  | 'no_fly_violation_prevented'
  | 'mission_assigned'
  | 'low_battery_return';

/** A single audit-trail entry written by the coordination agent. */
export interface AgentDecision {
  id: string;
  timestamp: number;
  droneId: string | null;
  decisionType: AgentDecisionType;
  /** Plain-English explanation — shown in the operator log panel. */
  reasoningText: string;
  /** Tamil translation of the reasoning — bilingual demo requirement. */
  reasoningTextTa: string;
  /** State before the decision (for visualization/debugging). */
  beforeStateJson: Record<string, unknown>;
  /** State after the decision. */
  afterStateJson: Record<string, unknown>;
}

/** Connection state the frontend surfaces to the user. */
export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

/** Bounding box of the operating area, sent once in the snapshot. */
export interface MapBounds {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}
