/**
 * MapCanvas — server-authoritative map with client-side 60fps interpolation.
 *
 * P1 fix #9: the server emits position deltas at 2 fps (500ms tick).
 * Rendering drones directly at those points looks jerky on video. So we
 * keep the server-authoritative position in a ref and lerp the rendered
 * position toward it every requestAnimationFrame frame. The drone visually
 * glides instead of teleporting.
 *
 * Projection: linear lat/lng → pixel space using the snapshot's bounds.
 * Mercator distortion at Madurai's latitude is negligible for a 20km box.
 */
import { useEffect, useRef } from 'react';
import type { Drone, MapBounds, Mission, Zone } from '@kisandrone/shared';
import { SAFETY_RADIUS_M } from '@kisandrone/shared';

interface Props {
  drones: Record<string, Drone>;
  missions: Record<string, Mission>;
  zones: Record<string, Zone>;
  bounds: MapBounds;
}

interface RenderedDrone {
  /** Smoothed pixel position — lerped toward target every frame. */
  x: number;
  y: number;
  heading: number;
  color: string;
}

const DRONE_COLORS = ['#5fd0a8', '#4aa3df', '#f0b257', '#c084fc', '#fb7185'];

const EARTH_CIRCUMFERENCE_M = 40_075_000;

export function MapCanvas({ drones, missions, zones, bounds }: Props): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  /** Live authoritative drone data, updated whenever props change. */
  const dronesRef = useRef<Record<string, Drone>>(drones);
  /** Per-drone smoothed render state (pixel coords). */
  const renderedRef = useRef<Record<string, RenderedDrone>>({});
  /** Latest missions/zones for path drawing. */
  const missionsRef = useRef<Record<string, Mission>>(missions);
  const zonesRef = useRef<Record<string, Zone>>(zones);
  const boundsRef = useRef<MapBounds>(bounds);

  dronesRef.current = drones;
  missionsRef.current = missions;
  zonesRef.current = zones;
  boundsRef.current = bounds;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let lastWidth = 0;
    let lastHeight = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = container.getBoundingClientRect();
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lastWidth = rect.width;
      lastHeight = rect.height;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const project = (lat: number, lng: number): [number, number] => {
      const b = boundsRef.current;
      const w = lastWidth;
      const h = lastHeight;
      const x = ((lng - b.minLng) / (b.maxLng - b.minLng)) * w;
      const y = (1 - (lat - b.minLat) / (b.maxLat - b.minLat)) * h;
      return [x, y];
    };

    const metersToPixels = (meters: number): number => {
      const b = boundsRef.current;
      const latRange = b.maxLat - b.minLat;
      const latHeightM = (latRange / 360) * EARTH_CIRCUMFERENCE_M;
      return (meters / latHeightM) * lastHeight;
    };

    const renderFrame = () => {
      raf = requestAnimationFrame(renderFrame);
      const w = lastWidth;
      const h = lastHeight;
      ctx.clearRect(0, 0, w, h);

      // Background grid.
      ctx.strokeStyle = 'rgba(36, 48, 73, 0.5)';
      ctx.lineWidth = 1;
      const gridStep = 40;
      for (let x = 0; x < w; x += gridStep) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Zones.
      const zones = zonesRef.current;
      for (const zone of Object.values(zones)) {
        if (!zone.active) continue;
        const ring = zone.polygon.coordinates;
        if (ring.length < 3) continue;
        ctx.beginPath();
        ring.forEach((p, i) => {
          const [px, py] = project(p.lat, p.lng);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        const style =
          zone.type === 'no_fly'
            ? { fill: 'rgba(230,107,107,0.16)', stroke: 'rgba(230,107,107,0.7)' }
            : zone.type === 'crop_priority'
              ? { fill: 'rgba(95,208,168,0.12)', stroke: 'rgba(95,208,168,0.55)' }
              : { fill: 'rgba(74,163,223,0.14)', stroke: 'rgba(74,163,223,0.6)' };
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        // Zone label at centroid.
        let clat = 0,
          clng = 0;
        const interior = ring.length > 1 ? ring.length - 1 : ring.length;
        for (let i = 0; i < interior; i++) {
          clat += ring[i].lat;
          clng += ring[i].lng;
        }
        clat /= interior;
        clng /= interior;
        const [cx, cy] = project(clat, clng);
        ctx.fillStyle = '#e6ecf5';
        ctx.font = '11px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(zone.name, cx, cy);
      }

      // Mission paths.
      const drones = dronesRef.current;
      const missions = missionsRef.current;
      for (const drone of Object.values(drones)) {
        if (!drone.missionId) continue;
        const mission = missions[drone.missionId];
        if (!mission) continue;
        // Path: current pos → next waypoint → … → last waypoint.
        const pathPoints: [number, number][] = [];
        const start = project(drone.position.lat, drone.position.lng);
        pathPoints.push(start);
        if (drone.nextWaypointIndex != null) {
          for (let i = drone.nextWaypointIndex; i < mission.waypoints.length; i++) {
            const wp = mission.waypoints[i];
            pathPoints.push(project(wp.lat, wp.lng));
          }
        }
        ctx.strokeStyle = 'rgba(74,163,223,0.5)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        pathPoints.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.setLineDash([]);

        // Agent-inserted waypoints (reroute markers).
        if (drone.nextWaypointIndex != null) {
          for (let i = drone.nextWaypointIndex; i < mission.waypoints.length; i++) {
            const wp = mission.waypoints[i];
            if (!wp.insertedByAgent) continue;
            const [wx, wy] = project(wp.lat, wp.lng);
            ctx.strokeStyle = '#f0b257';
            ctx.fillStyle = 'rgba(240,178,87,0.25)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(wx, wy, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }

        // Waypoint dots.
        if (drone.nextWaypointIndex != null) {
          for (let i = drone.nextWaypointIndex; i < mission.waypoints.length; i++) {
            const wp = mission.waypoints[i];
            if (wp.insertedByAgent) continue;
            const [wx, wy] = project(wp.lat, wp.lng);
            ctx.fillStyle = 'rgba(74,163,223,0.6)';
            ctx.beginPath();
            ctx.arc(wx, wy, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Drones — smooth interpolation toward authoritative position.
      const safetyPx = metersToPixels(SAFETY_RADIUS_M);
      for (const drone of Object.values(drones)) {
        const idx = Number(drone.id.split('-')[1] ?? '1') - 1;
        const color = DRONE_COLORS[idx % DRONE_COLORS.length];
        const [tx, ty] = project(drone.position.lat, drone.position.lng);
        let r = renderedRef.current[drone.id];
        if (!r) {
          r = { x: tx, y: ty, heading: drone.heading, color };
          renderedRef.current[drone.id] = r;
        }
        // Lerp 12% of the way each frame at 60fps ≈ visibly smooth.
        r.x += (tx - r.x) * 0.12;
        r.y += (ty - r.y) * 0.12;
        r.heading += shortestAngleDiff(r.heading, drone.heading) * 0.15;
        r.color = color;

        // Safety halo.
        ctx.beginPath();
        ctx.arc(r.x, r.y, safetyPx, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(95,208,168,0.06)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(95,208,168,0.2)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Drone body.
        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.rotate((r.heading * Math.PI) / 180);
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.moveTo(8, 0); // nose
        ctx.lineTo(-5, 5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-5, -5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Label.
        ctx.fillStyle = '#e6ecf5';
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(drone.name, r.x + 10, r.y - 6);
      }
    };
    raf = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="map" ref={containerRef}>
      <canvas ref={canvasRef} />
      <div className="map__overlay">Madurai region • 5-drone fleet • live</div>
    </div>
  );
}

function shortestAngleDiff(from: number, to: number): number {
  let d = ((to - from + 540) % 360) - 180;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}
