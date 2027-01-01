"use strict";

globalThis.SkyGuides = (() => {
  const view = globalThis.SkyView;

  function compile(data, starsById) {
    const endpointIds = new Set();
    const constellations = data.constellations.map(({ code, name, paths }) => {
      const edges = [];
      const members = new Set();
      for (const path of paths) {
        for (let index = 1; index < path.length; index += 1) {
          const from = path[index - 1];
          const to = path[index];
          const a = starsById.get(from);
          const b = starsById.get(to);
          if (!a || !b) throw new Error(`Missing endpoint in ${code}: ${from}–${to}`);
          edges.push({ from, to });
          members.add(from);
          members.add(to);
          endpointIds.add(from);
          endpointIds.add(to);
        }
      }
      return { code, name, edges, members };
    });
    return { constellations, endpointIds };
  }

  function projectConstellation(constellation, vectorFor, camera, side = 1) {
    const segments = [];
    let totalLength = 0;
    let sumX = 0;
    let sumY = 0;
    for (const { from, to } of constellation.edges) {
      const segment = view.clipLine(vectorFor(from), vectorFor(to), camera, side);
      if (!segment) continue;
      const [p, q] = segment;
      const length = Math.hypot(q.x - p.x, q.y - p.y);
      totalLength += length;
      sumX += length * (p.x + q.x) / 2;
      sumY += length * (p.y + q.y) / 2;
      segments.push(segment);
    }
    return {
      segments,
      label: totalLength >= 6 ? { x: sumX / totalLength, y: sumY / totalLength } : null,
      length: totalLength,
    };
  }

  function placeLabel(point, textWidth, width, height, occupied, centered, topEdge = 0) {
    const padding = 3;
    const box = { width: textWidth + 2 * padding, height: 17 };
    if (box.width > width - 4 || box.height > height - topEdge - 4) return null;
    const gap = Math.max(7, (point.radius || 0) + 2);
    const x = centered ? point.x - box.width / 2 : point.x + gap;
    const candidates = [
      [x, point.y - box.height / 2],
      [point.x - box.width - gap, point.y - box.height / 2],
      [point.x - box.width / 2, point.y - box.height - gap + 2],
      [point.x - box.width / 2, point.y + gap - 2],
    ];
    for (const [left, top] of candidates) {
      const rect = {
        ...box,
        x: Math.min(Math.max(2, left), width - box.width - 2),
        y: Math.min(Math.max(topEdge + 2, top), height - box.height - 2),
      };
      const overlaps = occupied.some((other) => (
        rect.x < other.x + other.width && rect.x + rect.width > other.x &&
        rect.y < other.y + other.height && rect.y + rect.height > other.y
      ));
      if (!overlaps) {
        occupied.push(rect);
        return { x: rect.x + padding, y: rect.y + rect.height / 2 };
      }
    }
    return null;
  }

  return { compile, projectConstellation, placeLabel };
})();
