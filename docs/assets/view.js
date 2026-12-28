"use strict";

globalThis.SkyView = (() => {
  const radians = Math.PI / 180;
  const initial = Object.freeze({ azimuth: 180, altitude: 24 });

  function wrap(azimuth) {
    return ((azimuth % 360) + 360) % 360;
  }

  function orientation(azimuth, altitude) {
    return { azimuth: wrap(azimuth), altitude: Math.min(90, Math.max(-90, altitude)) };
  }

  // At reference longitude 0 the north tangent faces Greenwich at the south pole.
  // At the north pole the south tangent faces Greenwich. The transform is its own inverse.
  function polarBearing(degrees, latitude) {
    return wrap(latitude > 0 ? 180 - degrees : degrees);
  }

  function interpolate(from, to, progress) {
    const turn = wrap(to.azimuth - from.azimuth + 180) - 180;
    return orientation(from.azimuth + turn * progress, from.altitude + (to.altitude - from.altitude) * progress);
  }

  function drag(view, dx, dy, focal) {
    return orientation(view.azimuth - dx / (focal * radians), view.altitude + dy / (focal * radians));
  }

  const field = Object.freeze({ wide: 72, narrow: 10 });
  const fieldOfView = value => Math.max(field.narrow, Math.min(field.wide, value));
  const focalLength = (width, height, fov) => Math.min(width, height) / (2 * Math.tan(fov * radians / 2));

  function camera(view, width, height, fov = field.wide) {
    const azimuth = view.azimuth * radians;
    const altitude = view.altitude * radians;
    const cosAz = Math.cos(azimuth);
    const sinAz = Math.sin(azimuth);
    const cosAlt = Math.cos(altitude);
    const sinAlt = Math.sin(altitude);
    const focal = focalLength(width, height, fov);
    return {
      width, height, fov, focal, cosAz, sinAz, cosAlt, sinAlt,
      halfX: width / (2 * focal),
      halfY: height / (2 * focal),
    };
  }

  function toCamera(x, y, z, camera) {
    const along = x * camera.cosAz - y * camera.sinAz;
    return {
      x: -x * camera.sinAz - y * camera.cosAz,
      y: z * camera.cosAlt - along * camera.sinAlt,
      depth: along * camera.cosAlt + z * camera.sinAlt,
    };
  }

  function screen(x, y, depth, camera) {
    return { x: camera.width / 2 + camera.focal * x / depth,
      y: camera.height / 2 - camera.focal * y / depth };
  }

  function point(x, y, z, camera, side = 1) {
    if (side * z < -1e-12) return null;
    const oriented = toCamera(x, y, z, camera);
    const { depth } = oriented;
    if (depth <= 0 || Math.abs(oriented.x) > depth * camera.halfX ||
        Math.abs(oriented.y) > depth * camera.halfY) return null;
    return screen(oriented.x, oriented.y, depth, camera);
  }

  // Local horizontal axes are north, west, up. Earth's rotation axis
  // is fixed in this frame, including at the zenith (no azimuth needed).
  function celestialPoles(latitude, camera, side = 1) {
    const phi = latitude * radians;
    const results = [];
    for (const sign of [1, -1]) {
      if (side === -1 ? sign * latitude >= 0 : sign * latitude < 0) continue;
      const position = point(sign * Math.cos(phi), 0, sign * Math.sin(phi), camera, side);
      if (position) results.push({ key: sign === 1 ? "north" : "south", point: position });
    }
    return results;
  }

  function clipLine(a, b, camera, side = 1) {
    // Positive combinations of two star vectors trace their minor great-circle arc.
    // Clip that arc against the requested hemisphere and frustum before perspective division.
    if (side * a.up < 0 && side * b.up < 0) return null;
    const planesA = [
      side * a.up, a.depth - 1e-7, a.depth * camera.halfX + a.x, a.depth * camera.halfX - a.x,
      a.depth * camera.halfY + a.y, a.depth * camera.halfY - a.y,
    ];
    const planesB = [
      side * b.up, b.depth - 1e-7, b.depth * camera.halfX + b.x, b.depth * camera.halfX - b.x,
      b.depth * camera.halfY + b.y, b.depth * camera.halfY - b.y,
    ];
    let start = 0;
    let end = 1;
    for (let i = 0; i < planesA.length; i += 1) {
      const from = planesA[i];
      const to = planesB[i];
      if (from < 0 && to < 0) return null;
      if (from < 0) start = Math.max(start, from / (from - to));
      if (to < 0) end = Math.min(end, from / (from - to));
      if (start > end) return null;
    }
    const projectAt = (t) => screen(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t,
      a.depth + (b.depth - a.depth) * t, camera);
    return [projectAt(start), projectAt(end)];
  }

  function horizon(camera) {
    return camera.height / 2 + camera.focal * camera.sinAlt / camera.cosAlt;
  }

  function elevationAt(camera, x, y) {
    const right = (x - camera.width / 2) / camera.focal;
    const up = (camera.height / 2 - y) / camera.focal;
    const z = (camera.sinAlt + up * camera.cosAlt) / Math.hypot(1, right, up);
    return Math.asin(Math.max(-1, Math.min(1, z))) / radians;
  }

  return { initial, wrap, orientation, polarBearing, interpolate, drag,
    field, fieldOfView, focalLength, camera, toCamera, point, celestialPoles, clipLine, horizon, elevationAt };
})();
