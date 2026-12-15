"use strict";

globalThis.SolarSystem = (() => {
  const engine = globalThis.Astronomy;
  const view = globalThis.SkyView;
  const interval = globalThis.SkyFrames.interval;
  const degrees = 180 / Math.PI;
  const bodies = [
    { key: "Sun", radiusKm: 695700 },
    { key: "Moon", radiusKm: 1737.4 },
    { key: "Mercury", color: [222, 215, 199] },
    { key: "Venus", color: [255, 244, 213] },
    { key: "Mars", color: [255, 158, 116] },
    { key: "Jupiter", color: [250, 217, 174] },
    { key: "Saturn", color: [238, 218, 161] },
  ];
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const magnitude = ({ x, y, z }) => Math.hypot(x, y, z);

  function unit(vector) {
    const distance = magnitude(vector);
    return { x: vector.x / distance, y: vector.y / distance, z: vector.z / distance };
  }

  function observe(milliseconds, observer) {
    const time = engine.MakeTime(new Date(milliseconds));
    const rotation = engine.Rotation_EQJ_HOR(time, observer);
    return bodies.map(({ key, radiusKm }) => {
      const body = engine.Body[key];
      const equator = engine.Equator(body, time, observer, false, true);
      const vector = engine.RotateVector(rotation, equator.vec);
      return {
        x: vector.x, y: vector.y, z: vector.z,
        visualMagnitude: radiusKm ? null : engine.Illumination(body, time).mag,
      };
    });
  }

  function describe(samples) {
    const directions = samples.map(unit);
    const [sun, moon] = samples;
    const light = unit({ x: sun.x - moon.x, y: sun.y - moon.y, z: sun.z - moon.z });
    return bodies.map((body, index) => {
      const vector = directions[index];
      const altitude = Math.asin(clamp(vector.z, -1, 1)) * degrees;
      const elongation = Math.acos(clamp(dot(vector, directions[0]), -1, 1)) * degrees;
      const result = { ...body, vector, altitude, elongation, visualMagnitude: samples[index].visualMagnitude };
      if (body.radiusKm) {
        const distanceKm = magnitude(samples[index]) * engine.KM_PER_AU;
        result.angularRadius = Math.asin(body.radiusKm / distanceKm);
      }
      if (body.key === "Moon") {
        result.light = light;
        // The direction from the Moon to the observer is opposite its sightline.
        result.illuminated = clamp((1 - dot(vector, light)) / 2, 0, 1);
      }
      return result;
    });
  }

  function create() {
    let site = null;
    let start = NaN;
    let before;
    let after;
    return function at(milliseconds, observer) {
      const floor = Math.floor(milliseconds / interval) * interval;
      if (site !== observer || floor !== start) {
        before = site === observer && floor === start + interval ? after : observe(floor, observer);
        after = observe(floor + interval, observer);
        site = observer;
        start = floor;
      }
      const t = (milliseconds - start) / interval;
      return describe(before.map((a, index) => {
        const b = after[index];
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
          visualMagnitude: a.visualMagnitude === null ? null
            : a.visualMagnitude + (b.visualMagnitude - a.visualMagnitude) * t,
        };
      }));
    };
  }

  // Preview candidate only. Ease in CSS pixels with flat endpoints so that
  // crossing either limit never causes a size jump. Both discs use one value.
  function adaptiveDiscScale(shortEdge) {
    const t = clamp((520 - shortEdge) / (520 - 260), 0, 1);
    return 4 + 2 * t * t * (3 - 2 * t);
  }

  // Project the angular limb in the tangent plane. Perspective stretches
  // the radial axis by another 1/depth away from the optical centre.
  function discGeometry(body, camera, mode) {
    const { x, y, z } = body.vector;
    const center = view.toCamera(x, y, z, camera);
    const pixels = camera.focal * Math.tan(body.angularRadius) / center.depth;
    if (mode === "legacy") {
      return { radius: Math.min(17, Math.max(body.key === "Sun" ? 6 : 7, pixels)), stretch: 1, rotation: 0 };
    }
    return { radius: pixels * mode, stretch: 1 / center.depth, rotation: Math.atan2(-center.y, center.x) };
  }

  function lightAngle(moon, camera) {
    const { vector, light } = moon;
    const center = view.toCamera(vector.x, vector.y, vector.z, camera);
    const beam = view.toCamera(light.x, light.y, light.z, camera);
    // Projection's derivative sends the lunar tangent toward the Sun, including off screen.
    const dx = beam.x * center.depth - center.x * beam.depth;
    const dy = beam.y * center.depth - center.y * beam.depth;
    return Math.atan2(-dy, dx);
  }

  function phaseEdge(illuminated) {
    return 2 * clamp(illuminated, 0, 1) - 1;
  }

  function litDisc(context, x, y, radius, illuminated, angle) {
    const curve = phaseEdge(illuminated);
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.beginPath();
    context.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
    if (Math.abs(curve) > 1e-8) {
      context.ellipse(0, 0, Math.abs(curve) * radius, radius, 0, Math.PI / 2,
        curve < 0 ? -Math.PI / 2 : 3 * Math.PI / 2, curve < 0);
    } else {
      context.lineTo(0, -radius);
    }
    context.closePath();
    context.fill();
    context.restore();
  }

  return { observe, describe, create, adaptiveDiscScale, discGeometry, lightAngle, phaseEdge, litDisc };
})();
