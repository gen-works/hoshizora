"use strict";

globalThis.Atmosphere = (() => {
  const palette = [
    { altitude: -18, upper: [4, 8, 20], horizon: [18, 37, 63] },
    { altitude: -12, upper: [10, 17, 43], horizon: [35, 62, 99] },
    { altitude: -6, upper: [23, 45, 91], horizon: [70, 114, 155] },
    { altitude: 0, upper: [39, 92, 155], horizon: [128, 170, 198] },
    { altitude: 9, upper: [39, 112, 196], horizon: [152, 194, 220] },
    { altitude: 45, upper: [39, 127, 213], horizon: [164, 206, 229] },
  ];
  const view = globalThis.SkyView;
  const moonlightColor = [108, 150, 198];
  const moonlightTint = moonlightColor.join(", ");
  const moonlightAlpha = 85 / 255;
  const haloReach = Math.tan(4 * Math.PI / 180);
  const warmColors = [253, 150, 102];
  const lightColors = [244, 238, 206];
  const clamp = (value) => Math.min(1, Math.max(0, value));
  const mix = (a, b, t) => a + (b - a) * t;

  function smooth(min, max, value) {
    const t = clamp((value - min) / (max - min));
    return t * t * (3 - 2 * t);
  }

  function skyState(sun) {
    const { altitude, vector } = sun;
    const next = palette.findIndex((stop) => stop.altitude > altitude);
    const high = next < 0 ? palette.at(-1) : palette[next];
    const low = next <= 0 ? high : palette[next - 1];
    const weight = low === high ? 0 : smooth(low.altitude, high.altitude, altitude);
    const upper = low.upper.map((color, index) => mix(color, high.upper[index], weight));
    const horizon = low.horizon.map((color, index) => mix(color, high.horizon[index], weight));
    const daylight = smooth(-8, 16, altitude);
    const warmth = smooth(-16, -7, altitude) * (1 - smooth(-1, 12, altitude));
    const sunHorizontal = Math.hypot(vector.x, vector.y);
    return {
      upper, horizon, daylight, warmth, vector, dark: altitude <= -18,
      sunX: sunHorizontal ? vector.x / sunHorizontal : 0,
      sunY: sunHorizontal ? vector.y / sunHorizontal : 0,
    };
  }

  function skyColor(state, x, y, z) {
    const elevation = Math.max(0, z);
    const altitudeBlend = 1 - Math.exp(-elevation * 4.25);
    const horizontal = Math.hypot(x, y);
    const heading = horizontal ? (state.sunX * x + state.sunY * y) / horizontal : 0;
    const towardSun = clamp((heading - 0.1) / 0.9);
    const warm = state.warmth * towardSun ** 2.8 * Math.exp(-elevation * 4) * 0.89;
    const sunCosine = x * state.vector.x + y * state.vector.y + z * state.vector.z;
    const light = 0.25 * state.daylight * Math.max(0, sunCosine) ** 13;
    return state.horizon.map((color, index) => {
      const base = mix(color, state.upper[index], altitudeBlend);
      return mix(mix(base, warmColors[index], warm), lightColors[index], light);
    });
  }

  function starOpacity(sunAltitude, magnitude) {
    const onset = 1.25 + Math.max(0, magnitude + 1.45) * 1.6;
    return smooth(onset, onset + 4, -sunAltitude);
  }

  function constellationOpacity(sunAltitude) {
    return smooth(5, 15, -sunAltitude);
  }

  function planetOpacity(sunAltitude, planet) {
    const { visualMagnitude, altitude, elongation } = planet;
    const onset = 0.8 + Math.max(0, visualMagnitude + 1.3) * 1.45;
    const night = smooth(onset, onset + 5.7, -sunAltitude);
    const daylight = smooth(-8, 3, sunAltitude);
    const glare = smooth(3, 10 + 16 * daylight, elongation);
    const brightDay = 0.50 * (1 - smooth(-4.8, -3.8, visualMagnitude))
      * smooth(33, 46, elongation) * smooth(12, 30, altitude);
    return Math.max(night, brightDay) * glare * smooth(0, 5, altitude);
  }

  function moonOpacity(sunAltitude, moon) {
    const { altitude, elongation, illuminated } = moon;
    const darkness = 1 - smooth(-9, 1, sunAltitude);
    const visibleAtNight = smooth(0.001, 0.028, illuminated) * smooth(3, 10, elongation);
    const visibleInDay = smooth(0.035, 0.20, illuminated) * smooth(12, 35, elongation)
      * (0.50 + 0.50 * smooth(2, 22, altitude));
    return mix(visibleInDay, visibleAtNight, darkness) * smooth(0, 4, altitude);
  }

  // Relative visual effect, not a sky-brightness or limiting-magnitude prediction.
  // Keep the optical inputs independent of the drawn Sun/Moon disc sizes.
  function moonlight(sunAltitude, moon) {
    const strength = moon.illuminated ** 2 * smooth(0, 20, moon.altitude)
      * (1 - smooth(-18, 0, sunAltitude));
    if (strength === 0) return null;
    const { x, y, z } = moon.vector;
    // Limit the combined coverage to the broad peak plus a small local budget.
    // With source-over, the halo only contributes over the remaining coverage.
    const haloAlpha = 0.075 * strength / (1 - moonlightAlpha * strength);
    return {
      vector: moon.vector,
      haloAlpha,
      sample(nx, ny, nz) {
        const toward = clamp((1 + nx * x + ny * y + nz * z) / 2);
        return strength * (0.22 + 0.46 * toward ** 3 + 0.32 * toward ** 24);
      },
    };
  }

  function paintMoonHalo(context, camera, { vector, haloAlpha }) {
    const { x, y, depth } = view.toCamera(vector.x, vector.y, vector.z, camera);
    if (depth <= 0 || haloAlpha < 1 / 510) return;
    const zoom = camera.focal / depth;
    const reach = haloReach * zoom;
    const cx = camera.width / 2 + x * zoom;
    const cy = camera.height / 2 - y * zoom;
    const left = Math.max(0, cx - reach);
    const right = Math.min(camera.width, cx + reach);
    const top = Math.max(0, cy - reach);
    const bottom = Math.min(camera.height, cy + reach);
    if (left >= right || top >= bottom) return;

    const glow = context.createRadialGradient(cx, cy, 0, cx, cy, reach);
    glow.addColorStop(0, `rgba(${moonlightTint}, ${haloAlpha})`);
    glow.addColorStop(0.18, `rgba(${moonlightTint}, ${haloAlpha * 0.86})`);
    glow.addColorStop(0.5, `rgba(${moonlightTint}, ${haloAlpha * 0.26})`);
    glow.addColorStop(0.78, `rgba(${moonlightTint}, ${haloAlpha * 0.04})`);
    glow.addColorStop(1, `rgba(${moonlightTint}, 0)`);
    context.fillStyle = glow;
    context.fillRect(left, top, right - left, bottom - top);
  }

  function litStarOpacity(base, magnitude, light) {
    return base * (1 - smooth(0.5, 6.5, magnitude) * smooth(0, 0.70, light));
  }

  // The deep-night base stays cached. Reproject only the small translucent
  // light layer, including when the Moon is outside the field of view.
  function createMoonPainter(surface) {
    const paint = surface.getContext("2d");
    let image;
    return (context, camera, light) => {
      const { width, height, halfX, halfY, sinAz, cosAz, sinAlt, cosAlt } = camera;
      const columns = 36, rows = 28;
      if (!image) {
        surface.width = columns;
        surface.height = rows;
        image = paint.createImageData(columns, rows);
        for (let i = 0; i < image.data.length; i += 4) {
          image.data.set(moonlightColor, i);
        }
      }
      for (let row = 0; row < rows; row++) {
        const up = halfY * (1 - 2 * (row + 0.5) / rows);
        const forward = cosAlt - up * sinAlt;
        const z = sinAlt + up * cosAlt;
        for (let col = 0; col < columns; col++) {
          const right = halfX * (2 * (col + 0.5) / columns - 1);
          const inv = 1 / Math.sqrt(1 + right * right + up * up);
          const x = forward * cosAz - right * sinAz;
          const y = -forward * sinAz - right * cosAz;
          image.data[4 * (row * columns + col) + 3] = 255 * moonlightAlpha * light.sample(x * inv, y * inv, z * inv);
        }
      }
      paint.putImageData(image, 0, 0);
      context.drawImage(surface, 0, 0, width, height);
      paintMoonHalo(context, camera, light);
    };
  }

  function createPainter(surface) {
    const paint = surface.getContext("2d");
    let image;
    let nightKey = "";
    return function drawSky(context, camera, state) {
      const { width, height, halfX, halfY, sinAz, cosAz, sinAlt, cosAlt } = camera;
      const columns = Math.max(26, Math.round(56 * width / Math.max(width, height)));
      const rows = Math.max(22, Math.round(56 * height / Math.max(width, height)));
      // Deep night has no directional solar tint, so fixed elevation can reuse the sky layer.
      const key = state.dark ? `${columns}/${rows}/${halfX}/${halfY}/${sinAlt}` : "";
      if (key && key === nightKey) {
        context.drawImage(surface, 0, 0, width, height);
        return;
      }
      nightKey = key;
      if (!image || image.width !== columns || image.height !== rows) {
        surface.width = columns;
        surface.height = rows;
        image = paint.createImageData(columns, rows);
      }

      for (let row = 0; row < rows; row += 1) {
        const up = halfY * (1 - 2 * (row + 0.5) / rows);
        const along = cosAlt - up * sinAlt;
        const z = sinAlt + up * cosAlt;
        for (let column = 0; column < columns; column += 1) {
          const right = halfX * (2 * (column + 0.5) / columns - 1);
          const scale = Math.hypot(along, right, z);
          const x = along * cosAz - right * sinAz;
          const y = -along * sinAz - right * cosAz;
          const [red, green, blue] = skyColor(state, x / scale, y / scale, z / scale);
          const offset = 4 * (row * columns + column);
          image.data[offset] = red;
          image.data[offset + 1] = green;
          image.data[offset + 2] = blue;
          image.data[offset + 3] = 255;
        }
      }
      paint.putImageData(image, 0, 0);
      context.imageSmoothingEnabled = true;
      context.drawImage(surface, 0, 0, width, height);
    };
  }

  return { skyState, skyColor, createPainter, moonlight, litStarOpacity, createMoonPainter, starOpacity, constellationOpacity, planetOpacity, moonOpacity };
})();
