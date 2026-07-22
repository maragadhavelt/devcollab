/**
 * Idempotent seed data.
 *
 * Runs on every boot (P0 fix #1). If the DB already has drones, this is a
 * no-op. If the DB is empty or partial (e.g., ephemeral filesystem on
 * Render free-tier wiped it), the seed rebuilds a working demo state.
 *
 * Geography matches the Madurai region of Tamil Nadu and is intentionally
 * kept small so the demo map is readable.
 */
import type { Database } from 'better-sqlite3';
import type { Drone, Mission, Waypoint, Zone } from '@kisandrone/shared';
import { HOME_PAD } from '@kisandrone/shared';

export function seedIfEmpty(db: Database): void {
  if (countDronesInDb(db) > 0) {
    return; // already seeded
  }
  console.log('[seed] database empty — seeding demo data');

  const now = Date.now();

  const drones: Drone[] = [
    mkDrone('drone-1', 'Agni', 'அக்னி', { lat: 9.92, lng: 78.08 }),
    mkDrone('drone-2', 'Vayu', 'வாயு', { lat: 9.99, lng: 78.10 }),
    mkDrone('drone-3', 'Akash', 'ஆகாய்', { lat: 9.96, lng: 78.16 }),
    mkDrone('drone-4', 'Prithvi', 'பிருத்வி', { lat: 10.01, lng: 78.05 }),
    mkDrone('drone-5', 'Jalam', 'ஜலம்', { lat: 9.88, lng: 78.18 }),
  ];

  const zones: Zone[] = [
    {
      id: 'zone-north-no-fly',
      name: 'North Paddy No-Fly',
      nameTa: 'வடக்கு நெல் வயல் பறக்க-முடியாத பகுதி',
      type: 'no_fly',
      active: true,
      polygon: {
        coordinates: [
          { lat: 10.0, lng: 78.07 },
          { lat: 10.04, lng: 78.09 },
          { lat: 10.03, lng: 78.14 },
          { lat: 9.99, lng: 78.12 },
          { lat: 10.0, lng: 78.07 }, // closed ring
        ],
      },
    },
    {
      id: 'zone-village-no-fly',
      name: 'Village Settlement',
      nameTa: 'கிராம குடியிருப்பு',
      type: 'no_fly',
      active: true,
      polygon: {
        coordinates: [
          { lat: 9.9, lng: 78.19 },
          { lat: 9.93, lng: 78.22 },
          { lat: 9.91, lng: 78.24 },
          { lat: 9.88, lng: 78.21 },
          { lat: 9.9, lng: 78.19 },
        ],
      },
    },
    {
      id: 'zone-temple-no-fly',
      name: 'Temple Precinct',
      nameTa: 'கோயில் வளாகம்',
      type: 'no_fly',
      active: true,
      polygon: {
        coordinates: [
          { lat: 9.95, lng: 78.13 },
          { lat: 9.97, lng: 78.14 },
          { lat: 9.96, lng: 78.16 },
          { lat: 9.94, lng: 78.15 },
          { lat: 9.95, lng: 78.13 },
        ],
      },
    },
    {
      id: 'zone-crop-priority-1',
      name: 'Cauvery Block A',
      nameTa: 'காவிரி தொகுதி அ',
      type: 'crop_priority',
      active: true,
      polygon: {
        coordinates: [
          { lat: 9.93, lng: 78.08 },
          { lat: 9.96, lng: 78.10 },
          { lat: 9.94, lng: 78.13 },
          { lat: 9.91, lng: 78.11 },
          { lat: 9.93, lng: 78.08 },
        ],
      },
    },
    {
      id: 'zone-crop-priority-2',
      name: 'Vaigai Block B',
      nameTa: 'வைகை தொகுதி ஆ',
      type: 'crop_priority',
      active: true,
      polygon: {
        coordinates: [
          { lat: 9.97, lng: 78.16 },
          { lat: 10.0, lng: 78.18 },
          { lat: 9.98, lng: 78.21 },
          { lat: 9.95, lng: 78.19 },
          { lat: 9.97, lng: 78.16 },
        ],
      },
    },
    {
      id: 'zone-charging-pad',
      name: 'Home Charging Pad',
      nameTa: 'வீட்டு சார்ஜிங் தளம்',
      type: 'charging_pad',
      active: true,
      polygon: {
        coordinates: [
          { lat: HOME_PAD.lat - 0.005, lng: HOME_PAD.lng - 0.005 },
          { lat: HOME_PAD.lat + 0.005, lng: HOME_PAD.lng - 0.005 },
          { lat: HOME_PAD.lat + 0.005, lng: HOME_PAD.lng + 0.005 },
          { lat: HOME_PAD.lat - 0.005, lng: HOME_PAD.lng + 0.005 },
          { lat: HOME_PAD.lat - 0.005, lng: HOME_PAD.lng - 0.005 },
        ],
      },
    },
  ];

  // Pre-built queued missions, one per drone, designed to traverse the map
  // and at least one to come close to a no-fly zone (so the agent earns its
  // keep early in the demo).
  const missions: Mission[] = [
    mkMission('mission-1', 'drone-1', 'காவிரி தொகுதி அ — பயிர் கண்காணிப்பு வருடல்', 'Cauvery Block A monitoring sweep', [
      { lat: 9.92, lng: 78.08 },
      { lat: 9.95, lng: 78.11 },
      { lat: 9.93, lng: 78.13 },
      { lat: 9.91, lng: 78.10 },
    ]),
    mkMission('mission-2', 'drone-2', 'வடக்கு வயல் தெற்கு வரிசை', 'North field south-row spray pass', [
      { lat: 9.99, lng: 78.10 },
      // This point clips the North Paddy No-Fly zone — agent should reroute.
      { lat: 10.01, lng: 78.12 },
      { lat: 9.98, lng: 78.14 },
      { lat: 9.96, lng: 78.11 },
    ]),
    mkMission('mission-3', 'drone-3', 'கிழக்கு பகுதி கண்காணிப்பு', 'Eastern field monitoring sweep', [
      { lat: 9.96, lng: 78.16 },
      { lat: 9.99, lng: 78.19 },
      { lat: 9.95, lng: 78.20 },
      { lat: 9.93, lng: 78.17 },
    ]),
    mkMission('mission-4', 'drone-4', 'வடமேற்கு பகுதி கண்காணிப்பு', 'Northwest field monitoring sweep', [
      { lat: 10.01, lng: 78.05 },
      { lat: 10.03, lng: 78.07 },
      { lat: 10.0, lng: 78.10 },
      { lat: 9.98, lng: 78.08 },
    ]),
    mkMission('mission-5', 'drone-5', 'தென்கிழக்கு பகுதி கண்காணிப்பு', 'Southeast field monitoring sweep', [
      { lat: 9.88, lng: 78.18 },
      { lat: 9.9, lng: 78.20 },
      { lat: 9.86, lng: 78.22 },
      { lat: 9.84, lng: 78.19 },
    ]),
  ];

  const tx = db.transaction(() => {
    for (const d of drones) {
      insertDroneRow(db, d);
    }
    for (const z of zones) {
      insertZoneRow(db, z);
    }
    for (const m of missions) {
      insertMissionRow(db, m);
    }
  });
  tx();

  console.log(
    `[seed] seeded ${drones.length} drones, ${zones.length} zones, ${missions.length} missions at ${new Date(now).toISOString()}`,
  );
}

function countDronesInDb(db: Database): number {
  // Use the passed db, not the singleton — this runs during openDatabase()
  // before the singleton is set.
  const row = db.prepare('SELECT COUNT(*) AS n FROM drones').get() as { n: number };
  return row.n;
}

function mkDrone(
  id: string,
  name: string,
  nameTa: string,
  position: { lat: number; lng: number },
): Drone {
  return {
    id,
    name,
    nameTa,
    status: 'idle',
    batteryPct: 100,
    position,
    heading: 0,
    missionId: null,
    nextWaypointIndex: null,
    lastUpdatedAt: Date.now(),
  };
}

function mkMission(
  id: string,
  droneId: string | null,
  labelTa: string,
  labelEn: string,
  points: { lat: number; lng: number }[],
): Mission {
  const waypoints: Waypoint[] = points.map((p) => ({ lat: p.lat, lng: p.lng }));
  return {
    id,
    droneId,
    waypoints,
    status: 'queued',
    startedAt: null,
    completedAt: null,
    label: `${labelEn} / ${labelTa}`,
  };
}

// These mirror the prepared statements in db/index.ts but accept an explicit
// db, because during seeding the singleton isn't populated yet.
function insertDroneRow(db: Database, d: Drone): void {
  db.prepare(
    `INSERT OR REPLACE INTO drones
       (id, name, name_ta, status, battery_pct, current_lat, current_lng,
        current_heading, mission_id, next_waypoint_index, last_updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    d.id,
    d.name,
    d.nameTa,
    d.status,
    d.batteryPct,
    d.position.lat,
    d.position.lng,
    d.heading,
    d.missionId,
    d.nextWaypointIndex,
    d.lastUpdatedAt,
  );
}

function insertZoneRow(db: Database, z: Zone): void {
  db.prepare(
    `INSERT OR REPLACE INTO zones (id, name, name_ta, type, polygon_geojson, active)
     VALUES (?,?,?,?,?,?)`,
  ).run(z.id, z.name, z.nameTa, z.type, JSON.stringify(z.polygon), z.active ? 1 : 0);
}

function insertMissionRow(db: Database, m: Mission): void {
  db.prepare(
    `INSERT OR REPLACE INTO missions
       (id, drone_id, waypoints_geojson, status, started_at, completed_at, label)
     VALUES (?,?,?,?,?,?,?)`,
  ).run(
    m.id,
    m.droneId,
    JSON.stringify(m.waypoints),
    m.status,
    m.startedAt,
    m.completedAt,
    m.label,
  );
}
