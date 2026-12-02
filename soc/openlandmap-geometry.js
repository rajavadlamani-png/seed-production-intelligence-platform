'use strict';

const EARTH_RADIUS_M = 6371008.8;
const EPS = 1e-12;

function ringSphericalArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [lon1, lat1] = ring[i];
    const [lon2, lat2] = ring[i + 1];
    sum += (lon2 - lon1) * Math.PI / 180 *
      (2 + Math.sin(lat1 * Math.PI / 180) + Math.sin(lat2 * Math.PI / 180));
  }
  return Math.abs(sum * EARTH_RADIUS_M * EARTH_RADIUS_M / 2);
}

function clipEdge(points, inside, intersect) {
  const output = [];
  if (!points.length) return output;
  let previous = points[points.length - 1];
  let previousInside = inside(previous);
  for (const current of points) {
    const currentInside = inside(current);
    if (currentInside) {
      if (!previousInside) output.push(intersect(previous, current));
      output.push(current);
    } else if (previousInside) {
      output.push(intersect(previous, current));
    }
    previous = current;
    previousInside = currentInside;
  }
  return output;
}

function clipRingToRect(ring, xmin, ymin, xmax, ymax) {
  let points = ring.slice(0, -1).map(p => [p[0], p[1]]);
  points = clipEdge(points, p => p[0] >= xmin - EPS,
    (a, b) => [xmin, a[1] + (b[1] - a[1]) * (xmin - a[0]) / (b[0] - a[0])]);
  points = clipEdge(points, p => p[0] <= xmax + EPS,
    (a, b) => [xmax, a[1] + (b[1] - a[1]) * (xmax - a[0]) / (b[0] - a[0])]);
  points = clipEdge(points, p => p[1] >= ymin - EPS,
    (a, b) => [a[0] + (b[0] - a[0]) * (ymin - a[1]) / (b[1] - a[1]), ymin]);
  points = clipEdge(points, p => p[1] <= ymax + EPS,
    (a, b) => [a[0] + (b[0] - a[0]) * (ymax - a[1]) / (b[1] - a[1]), ymax]);
  if (points.length < 3) return 0;
  points.push(points[0]);
  return ringSphericalArea(points);
}

function normalizeGeometry(value) {
  let geometry = value;
  if (geometry?.type === 'Feature') geometry = geometry.geometry;
  if (geometry?.type === 'FeatureCollection') {
    if (geometry.features?.length !== 1) throw new Error('Expected one authoritative field polygon.');
    geometry = geometry.features[0]?.geometry;
  }
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) {
    throw new Error('Field boundary must be a GeoJSON Polygon or MultiPolygon.');
  }
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  if (!polygons.length) throw new Error('Field boundary contains no polygon rings.');
  for (const [pIndex, polygon] of polygons.entries()) {
    if (!Array.isArray(polygon) || !polygon.length) throw new Error('Polygon ' + (pIndex + 1) + ' has no outer ring.');
    for (const [rIndex, ring] of polygon.entries()) {
      if (!Array.isArray(ring) || ring.length < 4) throw new Error('Polygon ring must contain at least four coordinates.');
      for (const point of ring) {
        if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
            point[0] < -180 || point[0] > 180 || point[1] < -90 || point[1] > 90) {
          throw new Error('Field boundary contains an invalid WGS84 coordinate.');
        }
      }
      const first = ring[0], last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) throw new Error('Polygon ring must be closed.');
      if (rIndex > 0 && !polygon[0]) throw new Error('Polygon hole has no outer ring.');
    }
  }
  return { type: geometry.type, coordinates: polygons };
}

function geometryAreaM2(geometry) {
  const normalized = normalizeGeometry(geometry);
  return normalized.coordinates.reduce((sum, polygon) => {
    const outer = ringSphericalArea(polygon[0]);
    const holes = polygon.slice(1).reduce((s, ring) => s + ringSphericalArea(ring), 0);
    return sum + Math.max(0, outer - holes);
  }, 0);
}

function geometryBounds(geometry) {
  const normalized = normalizeGeometry(geometry);
  const points = normalized.coordinates.flat(2);
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function polygonPixelOverlapAreaM2(geometry, xmin, ymin, xmax, ymax) {
  const normalized = normalizeGeometry(geometry);
  let total = 0;
  for (const polygon of normalized.coordinates) {
    const outer = clipRingToRect(polygon[0], xmin, ymin, xmax, ymax);
    const holes = polygon.slice(1).reduce((sum, ring) =>
      sum + clipRingToRect(ring, xmin, ymin, xmax, ymax), 0);
    total += Math.max(0, outer - holes);
  }
  return total;
}

module.exports = {
  normalizeGeometry,
  geometryAreaM2,
  geometryBounds,
  polygonPixelOverlapAreaM2
};
