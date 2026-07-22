/**
 * KisanDrone WebSocket protocol.
 *
 * The server sends ServerMessage variants; the client sends ClientMessage
 * variants. Both sides import these tagged-union types so a typo or a
 * renamed field is a compile error, not a silent demo-night bug.
 */
import type {
  AgentDecision,
  Drone,
  MapBounds,
  Mission,
  Zone,
} from './domain.js';

// ---------------------------------------------------------------------------
// Server → Client messages
// ---------------------------------------------------------------------------

/** Full state — sent on connect (and on reconnect, never assume delta continuity). */
export interface SnapshotMessage {
  type: 'snapshot';
  drones: Drone[];
  zones: Zone[];
  missions: Mission[];
  /** Recent agent decisions, most-recent-first. */
  recentDecisions: AgentDecision[];
  /** Operating-area bounds for projection on the client canvas. */
  bounds: MapBounds;
  /** Server wall-clock ms, so client can sync "X seconds ago" labels. */
  serverTime: number;
}

/** A single drone's state changed. */
export interface DroneUpdateMessage {
  type: 'drone_update';
  drone: Drone;
}

/** A single mission changed (status, waypoints, assignment). */
export interface MissionUpdateMessage {
  type: 'mission_update';
  mission: Mission;
}

/** A new agent decision was logged. */
export interface AgentDecisionMessage {
  type: 'agent_decision';
  decision: AgentDecision;
}

/** A zone was added or modified. */
export interface ZoneUpdateMessage {
  type: 'zone_update';
  zone: Zone;
}

/** Heartbeat — server sends every ~5s, client uses for connection liveness. */
export interface HeartbeatMessage {
  type: 'heartbeat';
  serverTime: number;
}

export type ServerMessage =
  | SnapshotMessage
  | DroneUpdateMessage
  | MissionUpdateMessage
  | AgentDecisionMessage
  | ZoneUpdateMessage
  | HeartbeatMessage;

// ---------------------------------------------------------------------------
// Client → Server messages
// ---------------------------------------------------------------------------

/** Client requests a fresh full snapshot. Sent on every (re)connect. */
export interface RequestSnapshotMessage {
  type: 'request_snapshot';
}

/** Demo helper: nudge two drones onto a converging path so the agent visibly resolves. */
export interface TriggerTestConflictMessage {
  type: 'trigger_test_conflict';
}

/** Add a new no-fly zone drawn at runtime by the operator. */
export interface AddZoneMessage {
  type: 'add_zone';
  name: string;
  coordinates: { lat: number; lng: number }[];
}

export type ClientMessage =
  | RequestSnapshotMessage
  | TriggerTestConflictMessage
  | AddZoneMessage;

// ---------------------------------------------------------------------------
// REST endpoints (documented here as a single source of truth)
// ---------------------------------------------------------------------------

export const REST_ENDPOINTS = {
  drones: '/api/drones',
  zones: '/api/zones',
  missions: '/api/missions',
  agentLog: '/api/agent-log',
  healthz: '/healthz',
} as const;

export const WS_PATH = '/ws/live';

/** Maximum number of agent decisions kept in memory and streamed. */
export const MAX_RECENT_DECISIONS = 50;
