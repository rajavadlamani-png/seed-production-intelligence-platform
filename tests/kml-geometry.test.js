import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const appPath = fileURLToPath(new URL('../beta/app.js', import.meta.url));
const appSource = readFileSync(appPath, 'utf8');
const parserStart = appSource.indexOf('function parseKmlRing(coordinatesNode){');
const parserEnd = appSource.indexOf('async function sha256File(file){', parserStart);
assert.ok(parserStart >= 0 && parserEnd > parserStart, 'KML parser functions must remain in beta/app.js');

class FakeElement {
  constructor(localName, textContent = '', children = []) {
    this.localName = localName;
    this.textContent = textContent;
    this.children = children;
  }

  getElementsByTagNameNS(_namespace, localName) {
    const found = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (child.localName === localName) found.push(child);
        visit(child);
      }
    };
    visit(this);
    return found;
  }

  getElementsByTagName(localName) {
    return this.getElementsByTagNameNS('*', localName);
  }
}

let currentDocument;
class FakeDOMParser {
  parseFromString() {
    return currentDocument;
  }
}

const parserSource = appSource.slice(parserStart, parserEnd);
const { parseKmlGeometry } = new Function(
  'DOMParser',
  parserSource + '\nreturn { parseKmlGeometry };'
)(FakeDOMParser);

const coordinates = (value) => new FakeElement('coordinates', value);
const polygon = (outer, inner = []) => new FakeElement('Polygon', '', [
  new FakeElement('outerBoundaryIs', '', [coordinates(outer)]),
  ...inner.map((ring) => new FakeElement('innerBoundaryIs', '', [coordinates(ring)]))
]);
const placemark = (...polygons) => new FakeElement('Placemark', '', polygons);
const document = (...placemarks) => new FakeElement('Document', '', placemarks);
const square = '78,17,0 78.001,17,0 78.001,17.001,0 78,17.001,0 78,17,0';
const secondSquare = '78.002,17,0 78.003,17,0 78.003,17.001,0 78.002,17.001,0 78.002,17,0';
const hole = '78.0002,17.0002,0 78.0008,17.0002,0 78.0008,17.0008,0 78.0002,17.0008,0 78.0002,17.0002,0';

function parse(fakeDocument) {
  currentDocument = fakeDocument;
  return parseKmlGeometry('<kml/>');
}

test('single Polygon is emitted as a one-part MultiPolygon', () => {
  const geometry = parse(document(placemark(polygon(square))));
  assert.equal(geometry.type, 'MultiPolygon');
  assert.equal(geometry.coordinates.length, 1);
  assert.equal(geometry.coordinates[0][0].length, 5);
});

test('multiple Polygon parts in one Placemark are preserved', () => {
  const geometry = parse(document(placemark(polygon(square), polygon(secondSquare))));
  assert.equal(geometry.type, 'MultiPolygon');
  assert.equal(geometry.coordinates.length, 2);
});

test('independent polygon Placemarks are rejected instead of being combined', () => {
  assert.throws(
    () => parse(document(placemark(polygon(square)), placemark(polygon(secondSquare)))),
    /multiple separate polygon features/
  );
});

test('inner rings are preserved', () => {
  const geometry = parse(document(placemark(polygon(square, [hole]))));
  assert.equal(geometry.coordinates[0].length, 2);
});

test('out-of-range coordinates are rejected', () => {
  const invalid = '181,17,0 78,17,0 78,17.001,0 181,17,0';
  assert.throws(() => parse(document(placemark(polygon(invalid)))), /invalid longitude\/latitude/);
});

test('rings with fewer than three distinct vertices are rejected', () => {
  const invalid = '78,17,0 78,17,0 78,17,0 78,17,0';
  assert.throws(() => parse(document(placemark(polygon(invalid)))), /three distinct vertices/);
});
