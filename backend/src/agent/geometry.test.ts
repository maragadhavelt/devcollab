import { describe, expect, it } from 'vitest';
import {
  bearingDeg,
  closestPointOnSegment,
  distanceToSegment,
  haversineMeters,
  perpendicularOffset,
  pointInPolygon,
  projectPoint,
  segmentIntersectsPolygon,
  segmentsIntersect,
} from './geometry.js';
import {
  checkSeparationViolation,
  checkZoneViolation,
  predictPosition,
} from './coordinator.js';

const TRIANGLE_POLYGON = {
  coordinates: [
    { lat: 10, lng: 10 },
    { lat: 10, lng: 20 },
    { lat: 20, lng: 15 },
    { lat: 10, lng: 10 }, // closed
  ],
};

describe('geometry / haversine', () => {
  it('returns ~0 for the same point', () => {
    expect(haversineMeters({ lat: 10, lng: 10 }, { lat: 10, lng: 10 })).toBeCloseTo(0, 5);
  });

  it('returns ~111km for 1 degree of latitude', () => {
    const d = haversineMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
    expect(d).toBeGreaterThan(110_000);
    expect(d).toBeLessThan(112_000);
  });
});

describe('geometry / pointInPolygon', () => {
  it('detects a point inside a triangle', () => {
    expect(pointInPolygon({ lat: 12, lng: 15 }, TRIANGLE_POLYGON)).toBe(true);
  });
  it('detects a point outside a triangle', () => {
    expect(pointInPolygon({ lat: 25, lng: 25 }, TRIANGLE_POLYGON)).toBe(false);
  });
});

describe('geometry / segmentIntersectsPolygon (P0 fix #4)', () => {
  it('flags a segment that tunnels through the polygon', () => {
    // Start outside-left, end outside-right, crossing the triangle.
    expect(
      segmentIntersectsPolygon(
        { lat: 11, lng: 5 },
        { lat: 11, lng: 25 },
        TRIANGLE_POLYGON,
      ),
    ).toBe(true);
  });
  it('does not flag a segment far from the polygon', () => {
    expect(
      segmentIntersectsPolygon(
        { lat: 30, lng: 30 },
        { lat: 35, lng: 35 },
        TRIANGLE_POLYGON,
      ),
    ).toBe(false);
  });
});

describe('geometry / segmentsIntersect', () => {
  it('detects crossing segments', () => {
    expect(
      segmentsIntersect(
        { lat: 0, lng: 0 },
        { lat: 10, lng: 10 },
        { lat: 0, lng: 10 },
        { lat: 10, lng: 0 },
      ),
    ).toBe(true);
  });
  it('rejects parallel non-crossing segments', () => {
    expect(
      segmentsIntersect(
        { lat: 0, lng: 0 },
        { lat: 0, lng: 10 },
        { lat: 5, lng: 0 },
        { lat: 5, lng: 10 },
      ),
    ).toBe(false);
  });
});

describe('geometry / projectPoint + bearing', () => {
  it('projecting north 1km increases latitude', () => {
    const p = projectPoint({ lat: 10, lng: 10 }, 0, 1000);
    expect(p.lat).toBeGreaterThan(10);
    expect(haversineMeters({ lat: 10, lng: 10 }, p)).toBeCloseTo(1000, -2);
  });
  it('bearing from A to due-east B is 90', () => {
    expect(bearingDeg({ lat: 10, lng: 10 }, { lat: 10, lng: 11 })).toBeCloseTo(90, 0);
  });
});

describe('geometry / perpendicularOffset', () => {
  it('moves the point perpendicular to the axis by the requested distance', () => {
    const origin = { lat: 10, lng: 10 };
    const offset = perpendicularOffset(origin, 0, 100, 'right');
    // East of origin, ~100m away.
    expect(haversineMeters(origin, offset)).toBeCloseTo(100, -1);
    expect(offset.lng).toBeGreaterThan(origin.lng);
  });
});

describe('geometry / closestPointOnSegment + distanceToSegment', () => {
  it('snaps to the closest point on a segment', () => {
    const cp = closestPointOnSegment(
      { lat: 0, lng: 5 },
      { lat: 0, lng: 0 },
      { lat: 0, lng: 10 },
    );
    expect(cp.lat).toBeCloseTo(0, 5);
    expect(cp.lng).toBeCloseTo(5, 5);
  });
  it('distance to segment is 0 when the point is on it', () => {
    expect(distanceToSegment({ lat: 0, lng: 5 }, { lat: 0, lng: 0 }, { lat: 0, lng: 10 })).toBeCloseTo(
      0,
      0,
    );
  });
});

describe('coordinator pure helpers', () => {
  it('predictPosition moves the point along the heading', () => {
    const p = predictPosition({ lat: 10, lng: 10 }, 90, 1);
    expect(p.lng).toBeGreaterThan(10);
  });

  it('checkZoneViolation flags a path crossing a no-fly zone', () => {
    const zone = {
      id: 'z',
      name: 'Z',
      nameTa: 'Z',
      type: 'no_fly' as const,
      active: true,
      polygon: TRIANGLE_POLYGON,
    };
    expect(
      checkZoneViolation({ lat: 11, lng: 5 }, { lat: 11, lng: 25 }, zone),
    ).toBe(true);
  });

  it('checkZoneViolation ignores crop_priority zones', () => {
    const zone = {
      id: 'z',
      name: 'Z',
      nameTa: 'Z',
      type: 'crop_priority' as const,
      active: true,
      polygon: TRIANGLE_POLYGON,
    };
    expect(checkZoneViolation({ lat: 12, lng: 5 }, { lat: 12, lng: 25 }, zone)).toBe(false);
  });

  it('checkSeparationViolation flags points inside the radius', () => {
    expect(checkSeparationViolation({ lat: 10, lng: 10 }, { lat: 10.0001, lng: 10 }, 60)).toBe(true);
  });
  it('checkSeparationViolation allows points outside the radius', () => {
    expect(checkSeparationViolation({ lat: 10, lng: 10 }, { lat: 11, lng: 10 }, 60)).toBe(false);
  });
});
