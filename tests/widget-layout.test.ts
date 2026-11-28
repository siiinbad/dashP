import { test } from "node:test";
import assert from "node:assert/strict";
import {
  openWidgetPosition,
  packWidgets,
  widgetPageLayout,
} from "../src/shared/widget-layout";

test("widget pages adapt their capacity to the available window space", () => {
  assert.deepEqual(widgetPageLayout(1100, 640), {
    columns: 3,
    rows: 2,
    capacity: 6,
  });
  assert.deepEqual(widgetPageLayout(690, 620), {
    columns: 2,
    rows: 2,
    capacity: 4,
  });
  assert.deepEqual(widgetPageLayout(690, 350), {
    columns: 2,
    rows: 1,
    capacity: 2,
  });
  assert.deepEqual(widgetPageLayout(250, 100), {
    columns: 1,
    rows: 1,
    capacity: 1,
  });
});

test("new widgets fill gaps before extending the board", () => {
  const widgets = [
    { x: 0, y: 0, width: 4, height: 5 },
    { x: 8, y: 0, width: 4, height: 7 },
    { x: 0, y: 5, width: 4, height: 5 },
  ];
  assert.deepEqual(openWidgetPosition(widgets, 4, 5), { x: 4, y: 0 });
  assert.deepEqual(
    openWidgetPosition([{ x: 0, y: 0, width: 12, height: 5 }], 4, 7),
    { x: 0, y: 5 },
  );
  assert.deepEqual(openWidgetPosition([], 4, 5), { x: 0, y: 0 });
  assert.throws(() => openWidgetPosition([], 13, 5), /fit the grid/);
});

test("packing a sparse board shortens it without changing widget content, sizes, or identity", () => {
  const widgets = [
    {
      id: "notes",
      x: 0,
      y: 0,
      width: 4,
      height: 5,
      config: { text: "Keep my notes" },
    },
    {
      id: "project",
      x: 0,
      y: 10,
      width: 4,
      height: 7,
      config: { projectId: "project-a" },
    },
    { id: "progress", x: 0, y: 20, width: 4, height: 5, config: {} },
  ];
  const original = structuredClone(widgets);
  const packed = packWidgets(widgets);
  assert.equal(Math.max(...packed.map((w) => w.y + w.height)), 7);
  assert.deepEqual(widgets, original);
  for (let i = 0; i < widgets.length; i++) {
    const { x, y, ...content } = packed[i];
    const { x: oldX, y: oldY, ...previous } = widgets[i];
    assert.deepEqual(content, previous);
  }
});

test("mixed widget sizes fit without overlaps in desktop and two-column grids", () => {
  for (const columns of [6, 12]) {
    const widgets = Array.from({ length: 24 }, (_, i) => ({
      x: 0,
      y: i * 10,
      width: i % 5 === 0 ? columns : columns / 2,
      height: 3 + (i % 5),
    }));
    const packed = packWidgets(widgets, columns);
    for (let i = 0; i < packed.length; i++) {
      const a = packed[i];
      assert.ok(a.x >= 0 && a.x + a.width <= columns && a.y >= 0);
      for (const b of packed.slice(i + 1))
        assert.ok(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
        );
    }
  }
});
