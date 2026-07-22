/**
 * SQLite access layer.
 *
 * IMPORTANT (P0 fix #1): Render free-tier has an ephemeral filesystem — the
 * SQLite file can vanish on redeploy *or* on cold-start from sleep. To make
 * the demo resilient, `openDatabase()` runs the schema AND the seed on every
 * boot, and the seed is idempotent. If the DB is empty or partially missing,
 * it self-heals to a working demo state within one tick of restart.
 */
import BetterSqlite3 from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Database } from 'better-sqlite3';
import type {
  AgentDecision,
  AgentDecisionType,
  Drone,
  DroneStatus,
  LatLng,
  Mission,
  MissionStatus,
  Polygon,
  Waypoint,
  Zone,
  ZoneType,
} from '@kisandrone/shared';
import { seedIfEmpty } from './seed.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

let dbInstance: Database | null = null;

export function openDatabase(path: string): Database {
  const db = new BetterSqlite3(path);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');

  const schemaSql = readFileSync(join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schemaSql);

  // P0 #1: idempotent seed runs on every boot — wiped DBs self-heal.
  seedIfEmpty(db);

  return db;
}

export function getDb(): Database {
  if (!dbInstance) {
    throw new Error('Database not initialized — call openDatabase() first.');
  }
  return dbInstance;
}

export function setDb(db: Database): void {
  dbInstance = db;
}

// ---------------------------------------------------------------------------
// Row shapes (raw SQLite)
// ---------------------------------------------------------------------------

interface DroneRow {
  id: string;
  name: string;
  name_ta: string;
  status: string;
  battery_pct: number;
  current_lat: number;
  current_lng: number;
  current_heading: number;
  mission_id: string | null;
  next_waypoint_index: number | null;
  last_updated_at: number;
}

interface ZoneRow {
  id: string;
  name: string;
  name_ta: string;
  type: string;
  polygon_geojson: string;
  active: number;
}

interface MissionRow {
  id: string;
  drone_id: string | null;
  waypoints_geojson: string;
  status: string;
  started_at: number | null;
  completed_at: number | null;
  label: string;
}

interface AgentDecisionRow {
  id: string;
  timestamp: number;
  drone_id: string | null;
  decision_type: string;
  reasoning_text: string;
  reasoning_text_ta: string;
  before_state_json: string;
  after_state_json: string;
}

// ---------------------------------------------------------------------------
// Mappers: row → domain
// ---------------------------------------------------------------------------

function toDrone(r: DroneRow): Drone {
  return {
    id: r.id,
    name: r.name,
    nameTa: r.name_ta,
    status: r.status as DroneStatus,
    batteryPct: r.battery_pct,
    position: { lat: r.current_lat, lng: r.current_lng },
    heading: r.current_heading,
    missionId: r.mission_id,
    nextWaypointIndex: r.next_waypoint_index,
    lastUpdatedAt: r.last_updated_at,
  };
}

function toZone(r: ZoneRow): Zone {
  return {
    id: r.id,
    name: r.name,
    nameTa: r.name_ta,
    type: r.type as ZoneType,
    polygon: JSON.parse(r.polygon_geojson) as Polygon,
    active: r.active === 1,
  };
}

function toMission(r: MissionRow): Mission {
  return {
    id: r.id,
    droneId: r.drone_id,
    waypoints: JSON.parse(r.waypoints_geojson) as Waypoint[],
    status: r.status as MissionStatus,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    label: r.label,
  };
}

function toDecision(r: AgentDecisionRow): AgentDecision {
  return {
    id: r.id,
    timestamp: r.timestamp,
    droneId: r.drone_id,
    decisionType: r.decision_type as AgentDecisionType,
    reasoningText: r.reasoning_text,
    reasoningTextTa: r.reasoning_text_ta,
    beforeStateJson: JSON.parse(r.before_state_json) as Record<string, unknown>,
    afterStateJson: JSON.parse(r.after_state_json) as Record<string, unknown>,
  };
}

// ---------------------------------------------------------------------------
// Drone queries
// ---------------------------------------------------------------------------

export function getAllDrones(): Drone[] {
  return (getDb().prepare('SELECT * FROM drones').all() as DroneRow[]).map(toDrone);
}

export function getDrone(id: string): Drone | undefined {
  const row = getDb().prepare('SELECT * FROM drones WHERE id = ?').get(id) as
    | DroneRow
    | undefined;
  return row ? toDrone(row) : undefined;
}

export function upsertDrone(d: Drone): void {
  getDb()
    .prepare(
      `INSERT INTO drones (id, name, name_ta, status, battery_pct, current_lat, current_lng,
                           current_heading, mission_id, next_waypoint_index, last_updated_at)
       VALUES (@id,@name,@name_ta,@status,@battery_pct,@current_lat,@current_lng,
               @current_heading,@mission_id,@next_waypoint_index,@last_updated_at)
       ON CONFLICT(id) DO UPDATE SET
         status=excluded.status,
         battery_pct=excluded.battery_pct,
         current_lat=excluded.current_lat,
         current_lng=excluded.current_lng,
         current_heading=excluded.current_heading,
         mission_id=excluded.mission_id,
         next_waypoint_index=excluded.next_waypoint_index,
         last_updated_at=excluded.last_updated_at`,
    )
    .run({
      id: d.id,
      name: d.name,
      name_ta: d.nameTa,
      status: d.status,
      battery_pct: d.batteryPct,
      current_lat: d.position.lat,
      current_lng: d.position.lng,
      current_heading: d.heading,
      mission_id: d.missionId,
      next_waypoint_index: d.nextWaypointIndex,
      last_updated_at: d.lastUpdatedAt,
    });
}

// ---------------------------------------------------------------------------
// Zone queries
// ---------------------------------------------------------------------------

export function getAllZones(): Zone[] {
  return (getDb().prepare('SELECT * FROM zones').all() as ZoneRow[]).map(toZone);
}

export function insertZone(z: Zone): void {
  getDb()
    .prepare(
      `INSERT INTO zones (id, name, name_ta, type, polygon_geojson, active)
       VALUES (@id,@name,@name_ta,@type,@polygon_geojson,@active)
       ON CONFLICT(id) DO UPDATE SET
         name=excluded.name, name_ta=excluded.name_ta, type=excluded.type,
         polygon_geojson=excluded.polygon_geojson, active=excluded.active`,
    )
    .run({
      id: z.id,
      name: z.name,
      name_ta: z.nameTa,
      type: z.type,
      polygon_geojson: JSON.stringify(z.polygon),
      active: z.active ? 1 : 0,
    });
}

// ---------------------------------------------------------------------------
// Mission queries
// ---------------------------------------------------------------------------

export function getAllMissions(): Mission[] {
  return (getDb().prepare('SELECT * FROM missions').all() as MissionRow[]).map(toMission);
}

export function getMission(id: string): Mission | undefined {
  const row = getDb().prepare('SELECT * FROM missions WHERE id = ?').get(id) as
    | MissionRow
    | undefined;
  return row ? toMission(row) : undefined;
}

export function upsertMission(m: Mission): void {
  getDb()
    .prepare(
      `INSERT INTO missions (id, drone_id, waypoints_geojson, status, started_at, completed_at, label)
       VALUES (@id,@drone_id,@waypoints_geojson,@status,@started_at,@completed_at,@label)
       ON CONFLICT(id) DO UPDATE SET
         drone_id=excluded.drone_id,
         waypoints_geojson=excluded.waypoints_geojson,
         status=excluded.status,
         started_at=excluded.started_at,
         completed_at=excluded.completed_at,
         label=excluded.label`,
    )
    .run({
      id: m.id,
      drone_id: m.droneId,
      waypoints_geojson: JSON.stringify(m.waypoints),
      status: m.status,
      started_at: m.startedAt,
      completed_at: m.completedAt,
      label: m.label,
    });
}

// ---------------------------------------------------------------------------
// Agent decision queries
// ---------------------------------------------------------------------------

export function insertDecision(d: AgentDecision): void {
  getDb()
    .prepare(
      `INSERT INTO agent_decisions
         (id, timestamp, drone_id, decision_type, reasoning_text, reasoning_text_ta,
          before_state_json, after_state_json)
       VALUES (@id,@timestamp,@drone_id,@decision_type,@reasoning_text,@reasoning_text_ta,
               @before_state_json,@after_state_json)`,
    )
    .run({
      id: d.id,
      timestamp: d.timestamp,
      drone_id: d.droneId,
      decision_type: d.decisionType,
      reasoning_text: d.reasoningText,
      reasoning_text_ta: d.reasoningTextTa,
      before_state_json: JSON.stringify(d.beforeStateJson),
      after_state_json: JSON.stringify(d.afterStateJson),
    });
}

export function getRecentDecisions(limit = 50): AgentDecision[] {
  return (
    getDb()
      .prepare('SELECT * FROM agent_decisions ORDER BY timestamp DESC LIMIT ?')
      .all(limit) as AgentDecisionRow[]
  ).map(toDecision);
}

// ---------------------------------------------------------------------------
// Helpers for the seed
// ---------------------------------------------------------------------------

export function countDrones(): number {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM drones').get() as { n: number };
  return row.n;
}

export function polygonToGeoJson(coords: LatLng[]): Polygon {
  return { coordinates: coords };
}

export function waypointsToGeoJson(points: LatLng[]): Waypoint[] {
  return points.map((p) => ({ lat: p.lat, lng: p.lng }));
}
