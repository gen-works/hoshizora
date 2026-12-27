"use strict";

globalThis.SkyComets = (() => {
  const engine = globalThis.Astronomy, view = globalThis.SkyView;
  const rad = Math.PI / 180;
  const day = 86400000;
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const scale = (v, s) => ({ x: v.x * s, y: v.y * s, z: v.z * s });
  const sum = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const length = v => Math.hypot(v.x, v.y, v.z);
  const unit = v => scale(v, 1 / length(v));
  const mix = (a, b, f) => a + (b - a) * f;
  const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x));
  function vector(ra, dec, distance) {
    const a = ra * rad, d = dec * rad;
    return { x: distance * Math.cos(d) * Math.cos(a), y: distance * Math.cos(d) * Math.sin(a), z: distance * Math.sin(d) };
  }
  function interpolate(record, instant) {
    if (instant < record.from || instant > record.until) return null;
    const rows = record.samples;
    let lo = 0, hi = rows.length - 1;
    while (hi - lo > 1) {
      const mid = (hi + lo) >>> 1;
      if (rows[mid][0] <= instant) lo = mid;
      else hi = mid;
    }
    const [start, ra, dec, au, r, mag] = rows[lo];
    const [end, nextRa, nextDec, nextAu, nextR, nextMag] = rows[hi];
    if (end - start > record.maxGapSeconds * 1000 && instant !== start && instant !== end) return null;
    const f = (instant - start) / (end - start);
    const a = vector(ra, dec, au), b = vector(nextRa, nextDec, nextAu);
    const value = f === 0 ? mag : f === 1 ? nextMag
      : mag === null || nextMag === null ? null : mix(mag, nextMag, f);
    return { position: sum(scale(a, 1 - f), scale(b, f)), rate: scale(sum(b, scale(a, -1)), day / (end - start)),
      r: mix(r, nextR, f), magnitude: value };
  }
  function horizontal(position, instant, observer) {
    const t = engine.MakeTime(new Date(instant));
    const offset = engine.ObserverVector(t, observer, false);
    const topocentric = sum(position, scale(offset, -1));
    const rot = engine.Rotation_EQJ_HOR(t, observer);
    const rotate = v => engine.RotateVector(rot, new engine.Vector(v.x, v.y, v.z, t));
    return { vector: unit(rotate(topocentric)), distance: length(topocentric), t, rotate };
  }
  function observedMagnitude(rows, instant) {
    if (!rows) return null;
    const index = rows.findIndex(([date]) => Date.parse(date + "T00:00:00Z") === Math.floor(instant / day) * day);
    if (index < 0) return null;
    const [date, value] = rows[index], center = Date.parse(date + "T12:00:00Z");
    const other = rows[index + Math.sign(instant - center)];
    if (!other || Math.abs(Date.parse(other[0] + "T12:00:00Z") - center) !== day) return value;
    return mix(value, other[1], Math.abs(instant - center) / day);
  }
  function axis(head, sun) {
    const tangent = sum(scale(head, dot(head, sun)), scale(sun, -1));
    return length(tangent) > 1e-9 ? unit(tangent) : null;
  }
  function visibility(vector, sun, light, magnitude, hemisphere = 1) {
    const elevation = hemisphere * vector.z;
    if (elevation <= 0 || (hemisphere === 1 && sun.altitude >= 0) || magnitude === null) return 0;
    const sep = Math.acos(clamp(dot(vector, sun.vector), -1, 1)) / rad;
    const lunar = light ? 1.8 * light.sample(vector.x, vector.y, vector.z) : 0;
    const twilight = hemisphere === 1 ? 5 * clamp((sun.altitude + 18) / 18) : 0;
    const limit = 6 - lunar - twilight - 1.3 * clamp(1 - elevation / 0.29);
    return clamp((sep - 9) / 12) * clamp((limit - magnitude) / 1.7);
  }
  function create(catalog = globalThis.HoshizoraCometCatalog ?? [], observed = globalThis.COBSCometPhotometry) {
    const interval = globalThis.SkyFrames.interval;
    let cache;
    function at(record, instant, observer) {
      const state = interpolate(record, instant);
      if (!state) return null;
      const { vector, distance, t, rotate } = horizontal(state.position, instant, observer);
      const earth = engine.HelioState(engine.Body.Earth, t);
      return { vector, distance, r: state.r, motion: rotate(sum(state.rate, { x: earth.vx, y: earth.vy, z: earth.vz })) };
    }
    return function positions(instant, observer) {
      const result = [];
      for (const record of catalog) {
        if (record.photometry === "hold" || instant < record.from || instant > record.until) continue;
        const sample = interpolate(record, instant);
        if (!sample) continue;
        const magnitude = record.photometry === "observed"
          ? observedMagnitude(observed?.[record.apparitionId], instant) : sample.magnitude;
        if (magnitude === null) continue;
        const tick = Math.floor(instant / interval) * interval;
        if (cache?.record !== record || cache.tick !== tick || cache.observer !== observer) {
          cache = { record, tick, observer, a: at(record, tick, observer), b: at(record, tick + interval, observer) };
        }
        const { a, b } = cache, f = (instant - tick) / interval;
        const state = a && b ? { vector: unit(sum(scale(a.vector, 1 - f), scale(b.vector, f))),
          motion: sum(scale(a.motion, 1 - f), scale(b.motion, f)), distance: length(sample.position), r: sample.r }
          : at(record, instant, observer);
        result.push({ ...state, record, magnitude });
      }
      return result;
    };
  }
  function fanPolygon(points, camera) {
    const planes = [
      v => v.up, v => v.depth - 1e-7,
      v => v.depth * camera.halfX - v.x, v => v.depth * camera.halfX + v.x,
      v => v.depth * camera.halfY - v.y, v => v.depth * camera.halfY + v.y,
    ];
    for (const distance of planes) {
      if (!points.length) break;
      const visible = [];
      let last = points.at(-1), a = distance(last);
      for (const point of points) {
        const b = distance(point);
        if ((a < 0) !== (b < 0)) {
          const f = a / (a - b);
          visible.push({ x: mix(last.x, point.x, f), y: mix(last.y, point.y, f),
            depth: mix(last.depth, point.depth, f), up: mix(last.up, point.up, f) });
        }
        if (b >= 0) visible.push(point);
        last = point;
        a = b;
      }
      points = visible;
    }
    return points.map(v => ({ x: camera.width / 2 + camera.focal * v.x / v.depth,
      y: camera.height / 2 - camera.focal * v.y / v.depth }));
  }

  function paintDustFan(context, head, dir, side, bend, extent, project, camera, intensity) {
    function ray(f, spread) {
      const curve = bend * 0.52 * f;
      const width = (0.12 + 0.55 * Math.sin(f * Math.PI / 2)) * (1 - 0.26 * f);
      const trail = unit(sum(dir, scale(side, curve + spread * width)));
      return project(sum(scale(head, Math.cos(extent * f)), scale(trail, Math.sin(extent * f))));
    }
    const tip = ray(0, 0), far = ray(1, 0);
    const center = view.clipLine(tip, far, camera);
    if (!center) return;
    const [start, end] = center;
    // Preserve the longitudinal fade when part of the fan lies beyond the viewport.
    const x = v => camera.width / 2 + camera.focal * v.x / v.depth;
    const y = v => camera.height / 2 - camera.focal * v.y / v.depth;
    const a = tip.depth > 0 ? { x: x(tip), y: y(tip) } : start;
    const b = far.depth > 0 ? { x: x(far), y: y(far) } : end;
    const glow = context.createLinearGradient(a.x, a.y, b.x, b.y);
    glow.addColorStop(0, "rgba(230,219,190,0.68)");
    glow.addColorStop(0.28, "rgba(230,219,190,0.47)");
    glow.addColorStop(0.74, "rgba(230,219,190,0.12)");
    glow.addColorStop(1, "rgba(230,219,190,0)");
    context.fillStyle = glow;
    for (const [spread, weight] of [[1, 0.17], [0.78, 0.18], [0.55, 0.24], [0.3, 0.36]]) {
      const inner = [tip], outer = [];
      for (let i = 1; i <= 12; i++) {
        const f = i / 12;
        inner.push(ray(f, -spread * 0.62));
        outer.push(ray(f, spread));
      }
      const outline = fanPolygon(inner.concat(outer.reverse()), camera);
      if (outline.length < 3) continue;
      context.beginPath();
      context.moveTo(outline[0].x, outline[0].y);
      for (const point of outline.slice(1)) context.lineTo(point.x, point.y);
      context.closePath();
      context.globalAlpha = intensity * weight;
      context.fill();
    }
  }

  function paint(context, item, sun, light, camera, hemisphere = 1) {
    const { vector: head, motion, distance, magnitude, r, record } = item;
    const opacity = visibility(head, sun, light, magnitude, hemisphere);
    if (opacity < 0.015) return null;
    const dir = axis(head, sun.vector);
    const point = view.point(head.x, head.y, head.z, camera, hemisphere);
    if (!dir) return null;
    const side = cross(head, dir);
    const bend = dot(side, motion) < 0 ? 1 : -1;
    const projection = Math.sqrt(Math.max(0, 1 - dot(head, sun.vector) ** 2));
    const size = clamp(Math.sqrt(0.7 / distance) / Math.pow(r, 0.23), 0.65, 1.55);
    const brightness = clamp(0.65 - magnitude * 0.055, 0.2, 0.95);
    const project = v => ({ ...view.toCamera(v.x, v.y, v.z, camera), up: hemisphere * v.z });
    context.save();
    function tail(degrees, curve, width, color, strength) {
      const extent = clamp(degrees * size * projection, 0, 35) * rad;
      let previous = project(head);
      for (let i = 1; i <= 12; i++) {
        const f = i / 12;
        const angle = extent * f;
        const tangent = sum(dir, scale(side, curve * f));
        const end = project(sum(scale(head, Math.cos(angle)), scale(unit(tangent), Math.sin(angle))));
        const segment = view.clipLine(previous, end, camera);
        previous = end;
        if (!segment) continue;
        context.beginPath();
        context.moveTo(segment[0].x, segment[0].y);
        context.lineTo(segment[1].x, segment[1].y);
        context.strokeStyle = color;
        context.globalAlpha = opacity * brightness * strength * (1 - f * 0.98) ** 1.7;
        context.lineWidth = 1 + width * f;
        context.lineCap = "round";
        context.stroke();
      }
    }
    const { ionDeg, dustDeg, fan } = record.tail;
    if (record.apparitionId === "mcnaught-2007") {
      const extent = clamp(dustDeg * size * projection, 0, 35) * rad;
      paintDustFan(context, head, dir, side, bend, extent, project, camera, opacity * brightness);
    } else {
      tail(dustDeg, bend * fan, 9 * fan, "#e2d4af", 0.63);
    }
    tail(ionDeg, 0, 2, "#b2c9e3", 0.52);
    if (point) {
      const radius = clamp(6 + 5 * size * brightness, 6, 13);
      const { x, y } = point;
      context.globalAlpha = opacity;
      const coma = context.createRadialGradient(x, y, 0, x, y, radius);
      coma.addColorStop(0, "rgba(221,232,211,0.72)");
      coma.addColorStop(0.34, "rgba(204,219,199,0.25)");
      coma.addColorStop(1, "rgba(204,219,199,0)");
      context.fillStyle = coma;
      context.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
      context.beginPath();
      context.arc(x, y, 1 + brightness, 0, 2 * Math.PI);
      context.fillStyle = "#f3f1db";
      context.fill();
    }
    context.restore();
    return point ? { point, opacity } : null;
  }
  return { interpolate, horizontal, observedMagnitude, visibility, axis, create, paint };
})();
