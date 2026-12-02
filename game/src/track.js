// The circuit: a closed Catmull-Rom spline through TRACK_POINTS, sampled into
// a dense centreline with a length, a tangent and a curvature at every sample.
// Everything else in the game asks the track three questions: where is a point
// at this distance along the lap, how far along is this car, and how far off
// the tarmac is it. No drawing and no browser in here, so Node can test it.

import { BOOST_PADS, OIL_SLICKS, TRACK, TRACK_POINTS } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Sample the closed spline. Returns points with x, y, angle, curvature and
 *  the distance along the lap at which each sample sits, plus the lap length. */
export function buildTrack() {
  const points = [];
  const count = TRACK_POINTS.length;
  const perSegment = Math.max(4, Math.ceil(TRACK.samples / count));
  for (let i = 0; i < count; i += 1) {
    const p0 = TRACK_POINTS[(i - 1 + count) % count];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % count];
    const p3 = TRACK_POINTS[(i + 2) % count];
    for (let s = 0; s < perSegment; s += 1) {
      points.push(catmullRom(p0, p1, p2, p3, s / perSegment));
    }
  }
  // Cumulative distance and tangent at every sample.
  let length = 0;
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length];
    const dx = next.x - points[i].x;
    const dy = next.y - points[i].y;
    points[i].angle = Math.atan2(dy, dx);
    points[i].dist = length;
    length += Math.hypot(dx, dy);
  }
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i - 1 + points.length) % points.length];
    const next = points[(i + 1) % points.length];
    points[i].curvature = Math.abs(wrapAngle(next.angle - prev.angle)) / Math.max(1, next.dist - prev.dist + (next.dist < prev.dist ? length : 0));
  }
  return { points, length, samples: points.length };
}

/** The centreline point at a distance along the lap, wrapped to one lap. */
export function pointAt(track, along) {
  const wrapped = ((along % track.length) + track.length) % track.length;
  const step = track.length / track.samples;
  const index = Math.floor(wrapped / step) % track.samples;
  const a = track.points[index];
  const b = track.points[(index + 1) % track.samples];
  const f = (wrapped - a.dist) / Math.max(0.001, step);
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    angle: a.angle,
    curvature: a.curvature,
    index,
  };
}

/** The nearest centreline sample to (x, y): how far along the lap it is, how
 *  far off the centreline (signed: left is negative), and the straight distance. */
export function nearestOnTrack(track, x, y) {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < track.samples; i += 1) {
    const p = track.points[i];
    const dx = x - p.x;
    const dy = y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  const p = track.points[best];
  const dx = x - p.x;
  const dy = y - p.y;
  // Signed lateral offset: positive to the right of travel.
  const lateral = -Math.sin(p.angle) * dx + Math.cos(p.angle) * dy;
  return { index: best, along: p.dist, lateral, distance: Math.sqrt(bestDist), angle: p.angle };
}

/** Is (x, y) inside the closed centreline loop (the infield)? Ray casting
 *  against the sampled polyline: a car in the infield is on grass, not
 *  against a wall, so it can drive back to the tarmac on its own. */
export function isInsideLoop(track, x, y) {
  let inside = false;
  const pts = track.points;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Grid slot for car `slot` (0 is pole): two cars per row, staggered back
 *  from the line, all facing along the track. The line itself is at along 0. */
export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -26 : 26;
  const behind = 34 + row * 44;
  const at = pointAt(track, -behind);
  const x = at.x - Math.sin(at.angle) * side;
  const y = at.y + Math.cos(at.angle) * side;
  return { x, y, angle: at.angle };
}

/** Decorations placed once per track, from the seeded random: trees outside
 *  the circuit and a few inside the infield, never on the tarmac. */
export function placeTrees(track, random) {
  const trees = [];
  let guard = 0;
  while (trees.length < 46 && guard < 600) {
    guard += 1;
    const x = 30 + random() * 1220;
    const y = 90 + random() * 600;
    const near = nearestOnTrack(track, x, y);
    if (near.distance < TRACK.halfWidth + 26) continue;
    // Keep the infield standings board clear.
    if (x > 470 && x < 810 && y > 250 && y < 470) continue;
    // Keep the grandstand strip along the bottom straight clear.
    if (y > 640) continue;
    trees.push({ x, y, r: 11 + random() * 9 });
  }
  return trees;
}

/** Boost pads and oil slicks resolved to world positions for the renderer. */
export function trackFeatures(track) {
  const pads = BOOST_PADS.map((pad) => {
    const at = pointAt(track, pad.along * track.length);
    return { ...pad, x: at.x, y: at.y, angle: at.angle };
  });
  const slicks = OIL_SLICKS.map((slick) => {
    const at = pointAt(track, slick.along * track.length);
    return {
      ...slick,
      x: at.x - Math.sin(at.angle) * slick.lateral,
      y: at.y + Math.cos(at.angle) * slick.lateral,
    };
  });
  return { pads, slicks };
}
