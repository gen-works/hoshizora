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

  return { skyState, skyColor, createPainter, starOpacity, constellationOpacity, planetOpacity, moonOpacity };
})();
