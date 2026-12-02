import test from "node:test";
import assert from "node:assert/strict";
import polygonClipping from "polygon-clipping";
import { multiPolygonArea, projectGeometry } from "./baseline-processing.js";

const square = (x0, y0, x1, y1) => [[
  [x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]
]];

test("equal-area polygon calculation subtracts interior holes", () => {
  const withHole = [[
    [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
    [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]]
  ]];
  assert.equal(multiPolygonArea(withHole), 96);
});

test("multipolygon area sums disjoint polygon components", () => {
  const multi = [square(0, 0, 10, 10), square(20, 0, 25, 10)];
  assert.equal(multiPolygonArea(multi), 150);
});

test("polygon clipping returns exact partial pixel intersection area", () => {
  const field = [square(0, 0, 10, 10)];
  const pixel = [square(5, 0, 15, 10)];
  const intersection = polygonClipping.intersection(field, pixel);
  assert.equal(multiPolygonArea(intersection), 50);
});

test("projection preserves multipolygon components and ring holes", () => {
  const geometry = {
    type: "MultiPolygon",
    coordinates: [
      [
        [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]],
        [[0.2, 0.2], [0.4, 0.2], [0.4, 0.4], [0.2, 0.4], [0.2, 0.2]]
      ],
      [[[2, 0], [3, 0], [3, 1], [2, 1], [2, 0]]]
    ]
  };
  const projected = projectGeometry(geometry, "EPSG:6933", "EPSG:6933");
  assert.equal(projected.length, 2);
  assert.equal(projected[0].length, 2);
  assert.deepEqual(projected[0][1], geometry.coordinates[0][1]);
});

test("pixel entirely inside a field hole contributes no intersection area", () => {
  const fieldWithHole = [[
    [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]],
    [[2, 2], [8, 2], [8, 8], [2, 8], [2, 2]]
  ]];
  const pixelInsideHole = [square(3, 3, 4, 4)];
  const intersection = polygonClipping.intersection(fieldWithHole, pixelInsideHole);
  assert.equal(intersection.length, 0);
});

test("multipolygon clipping keeps both separated field components", () => {
  const field = [square(0, 0, 5, 5), square(10, 0, 15, 5)];
  const pixel = [square(0, 0, 15, 5)];
  const intersection = polygonClipping.intersection(field, pixel);
  assert.equal(multiPolygonArea(intersection), 50);
});
