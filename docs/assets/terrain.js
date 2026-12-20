"use strict";

globalThis.SkyTerrain = (() => {
  const view = globalThis.SkyView;
  const band = Object.freeze({ top: -2, bottom: -10, clear: -30 });
  const background = "#080f1c";
  const color = [13, 22, 33];

  function opacity(elevation) {
    const distance = Math.min(1, Math.max(0, (band.bottom - elevation) / (band.bottom - band.clear)));
    return 1 - distance * distance * (3 - 2 * distance);
  }

  // A fixed low ridge in the local azimuth frame, shared by all observing sites.
  function ridgeAltitude(azimuth) {
    const shape = 0.50 + 0.21 * Math.sin(3 * azimuth + 0.8) + 0.14 * Math.sin(7 * azimuth)
      + 0.09 * Math.sin(13 * azimuth + 1.1) + 0.05 * Math.sin(19 * azimuth);
    return band.top * (0.12 + 0.80 * shape);
  }

  function ridge(camera, azimuth, horizon) {
    const { width, height, focal, cosAlt } = camera;
    const forward = 1 / cosAlt;
    const points = [];
    // At the horizon the world azimuth of a screen ray depends only on its x coordinate.
    if (horizon >= height) return points;
    for (let i = 0; i <= 64; i++) {
      const x = width * i / 64;
      const angle = azimuth + Math.atan2((x - width / 2) / focal, forward);
      const target = ridgeAltitude(angle);
      let low = Math.max(0, horizon);
      let high = height;
      if (view.elevationAt(camera, x, low) <= target) high = low;
      else if (view.elevationAt(camera, x, high) >= target) low = high;
      else {
        for (let step = 0; step < 12; step++) {
          const y = (low + high) / 2;
          if (view.elevationAt(camera, x, y) > target) low = y;
          else high = y;
        }
      }
      points.push([x, (low + high) / 2]);
    }
    return points;
  }

  function createPainter(surface) {
    const paint = surface.getContext("2d");
    let maskKey = "", ridgeKey = "";
    let image, rim;
    return function drawTerrain(context, camera, azimuth, horizon) {
      const { width, height, sinAlt } = camera;
      if (horizon >= height) return;
      if (horizon < 0 && Math.max(view.elevationAt(camera, 0, 0),
        view.elevationAt(camera, 0, height)) <= band.clear) return;
      const key = `${width}/${height}/${sinAlt}`;
      if (key !== maskKey) {
        maskKey = key;
        const columns = Math.max(24, Math.round(76 * width / Math.max(width, height)));
        const rows = Math.max(24, Math.round(76 * height / Math.max(width, height)));
        if (!image || image.width !== columns || image.height !== rows) {
          surface.width = columns;
          surface.height = rows;
          image = paint.createImageData(columns, rows);
        }
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < columns; col++) {
            const elevation = view.elevationAt(camera, (col + 0.5) * width / columns, (row + 0.5) * height / rows);
            const offset = 4 * (row * columns + col);
            image.data.set(color, offset);
            image.data[offset + 3] = Math.round(255 * opacity(elevation));
          }
        }
        paint.putImageData(image, 0, 0);
      }

      const rimKey = key + "/" + azimuth;
      if (rimKey !== ridgeKey) {
        ridgeKey = rimKey;
        // Once the entire upper edge is inside the opaque band, the ridge is offscreen.
        rim = horizon < 0 && view.elevationAt(camera, 0, 0) < band.top
          ? [] : ridge(camera, azimuth * Math.PI / 180, horizon);
      }
      if (rim.length) {
        context.save();
        context.beginPath();
        context.moveTo(...rim[0]);
        for (let i = 1; i < rim.length; i++) context.lineTo(...rim[i]);
        context.lineTo(width, height);
        context.lineTo(0, height);
        context.closePath();
        context.clip();
      }
      context.imageSmoothingEnabled = true;
      context.drawImage(surface, 0, 0, width, height);
      if (rim.length) context.restore();
    };
  }

  return { background, band, opacity, ridgeAltitude, createPainter };
})();
