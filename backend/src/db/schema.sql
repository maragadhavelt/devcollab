-- KisanDrone SQLite schema.
--
-- `agent_decisions` is the audit trail proving the coordination agent makes
-- real decisions. Every reroute/conflict/assignment writes one row here with
-- a plain-English reasoning text. The dashboard's AgentLogPanel streams this
-- table live so a judge can literally read the agent "thinking."

CREATE TABLE IF NOT EXISTS drones (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  name_ta            TEXT NOT NULL,
  status             TEXT NOT NULL CHECK (status IN ('idle','active','returning','fault')),
  battery_pct        REAL NOT NULL,
  current_lat        REAL NOT NULL,
  current_lng        REAL NOT NULL,
  current_heading    REAL NOT NULL,
  mission_id         TEXT,
  next_waypoint_index INTEGER,
  last_updated_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS zones (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  name_ta        TEXT NOT NULL,
  type           TEXT NOT NULL CHECK (type IN ('no_fly','crop_priority','charging_pad')),
  polygon_geojson TEXT NOT NULL,   -- JSON: { "coordinates": [{lat,lng}, ...] }
  active         INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS missions (
  id                TEXT PRIMARY KEY,
  drone_id          TEXT,
  waypoints_geojson TEXT NOT NULL,  -- JSON: [{lat,lng,label?,insertedByAgent?}, ...]
  status            TEXT NOT NULL CHECK (status IN ('queued','in_progress','completed','aborted')),
  started_at        INTEGER,
  completed_at      INTEGER,
  label             TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_decisions (
  id                TEXT PRIMARY KEY,
  timestamp         INTEGER NOT NULL,
  drone_id          TEXT,
  decision_type     TEXT NOT NULL CHECK (decision_type IN
                      ('reroute','conflict_resolved','no_fly_violation_prevented',
                       'mission_assigned','low_battery_return')),
  reasoning_text    TEXT NOT NULL,
  reasoning_text_ta TEXT NOT NULL,
  before_state_json TEXT NOT NULL,  -- JSON blob
  after_state_json  TEXT NOT NULL   -- JSON blob
);

CREATE INDEX IF NOT EXISTS idx_agent_decisions_ts ON agent_decisions(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_agent_decisions_drone ON agent_decisions(drone_id);
CREATE INDEX IF NOT EXISTS idx_missions_status ON missions(status);
