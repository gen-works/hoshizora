"use strict";

globalThis.SkyTerrain = (() => {
  const view = globalThis.SkyView;
  const radians = Math.PI / 180;
  const band = Object.freeze({ opaque: -2, clear: -13 });
  const background = "#080f1c";
  const color = [13, 22, 33];
  const solidColor = `rgb(${color.join(", ")})`;
  const ridgeMin = 0.75;
  const ridgeMax = 5.4;
  const samples = 112;

  function opacity(elevation) {
    const distance = Math.min(1, Math.max(0, (band.opaque - elevation) / (band.opaque - band.clear)));
    return 1 - distance * distance * (3 - 2 * distance);
  }

  // Shared, periodic terrain. Narrow peaks sit on broader, asymmetric slopes.
  function ridgeAltitude(azimuth) {
    const hills = 0.45 + 0.22 * Math.sin(3 * azimuth + 0.8) + 0.12 * Math.sin(7 * azimuth)
      + 0.09 * Math.sin(11 * azimuth + 1.1);
    const peaks = (1 - Math.abs(Math.sin(8 * azimuth + 0.35))) ** 2;
    const shape = Math.min(1, Math.max(0, hills + 0.20 * peaks + 0.04 * Math.sin(29 * azimuth)));
    return ridgeMin + (ridgeMax - ridgeMin) * shape;
  }

  function edge(camera, distance, start = 0, end = camera.height) {
    const { width } = camera;
    const step = width / samples;
    return Array.from({ length: samples + 1 }, (_, i) => {
      const x = step * i;
      let top = start, bottom = end;
      if (distance(x, top) <= 0) return top;
      if (distance(x, bottom) >= 0) return bottom;
      for (let j = 0; j < 13; j++) {
        const y = (top + bottom) / 2;
        if (distance(x, y) > 0) top = y;
        else bottom = y;
      }
      return (top + bottom) / 2;
    });
  }

  function mountain(camera, azimuth, horizon) {
    const { width, height, focal, cosAlt, sinAlt } = camera;
    const low = Math.min(height, Math.max(0, horizon));
    if (!low) return Array(samples + 1).fill(0);
    return edge(camera, (x, y) => {
      const right = (x - width / 2) / focal;
      const up = (height / 2 - y) / focal;
      const forward = cosAlt - up * sinAlt;
      const bearing = azimuth + Math.atan2(right, forward);
      return view.elevationAt(camera, x, y) - ridgeAltitude(bearing);
    }, 0, low);
  }

  function polygon(width, upper, lower) {
    const path = new Path2D();
    const step = width / samples;
    path.moveTo(0, upper[0]);
    for (let i = 1; i <= samples; i++) path.lineTo(i * step, upper[i]);
    for (let i = samples; i >= 0; i--) path.lineTo(i * step, lower[i]);
    path.closePath();
    return path;
  }

  function createPainter(surface, frame) {
    const paint = surface.getContext("2d");
    const framePaint = frame?.getContext("2d");
    let maskKey = "", ridgeKey = "", lastPose = "", cachedPose = "";
    let image, opaqueEdge, clearEdge, solid, shade, ridgeTop, top, bottom;

    function paintLayers(context, width, height) {
      if (shade) {
        context.save();
        context.clip(shade);
        context.imageSmoothingEnabled = true;
        const ratio = image.height / height;
        const start = Math.floor(top * ratio);
        const end = Math.ceil(bottom * ratio);
        context.drawImage(surface, 0, start, image.width, end - start,
          0, start / ratio, width, (end - start) / ratio);
        context.restore();
      }
      // The solid path guarantees full coverage through −2°, regardless of bitmap interpolation.
      context.fillStyle = solidColor;
      context.fill(solid);
    }

    return function drawTerrain(context, camera, azimuth, horizon, pixelWidth = camera.width, pixelHeight = camera.height) {
      const { width, height, sinAlt } = camera;
      const cornerTop = view.elevationAt(camera, 0, 0);
      const cornerBottom = view.elevationAt(camera, 0, height);
      if (horizon >= height && Math.min(cornerTop, cornerBottom) > ridgeMax) return null;
      if (horizon <= 0 && Math.max(cornerTop, cornerBottom) <= band.clear) return null;
      const key = `${width}/${height}/${camera.focal}/${sinAlt}`;
      const fadeVisible = horizon < height;
      if (key !== maskKey) {
        maskKey = key;
        opaqueEdge = edge(camera, (x, y) => view.elevationAt(camera, x, y) - band.opaque);
        clearEdge = fadeVisible && edge(camera, (x, y) => view.elevationAt(camera, x, y) - band.clear);
        if (fadeVisible) {
          const columns = Math.max(24, Math.round(96 * width / Math.max(width, height)));
          const rows = Math.max(24, Math.round(96 * height / Math.max(width, height)));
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
      }

      const rimKey = key + "/" + azimuth;
      if (rimKey !== ridgeKey) {
        ridgeKey = rimKey;
        const ridge = mountain(camera, azimuth * radians, horizon);
        solid = polygon(width, ridge, opaqueEdge);
        top = Math.floor(Math.min(...ridge));
        bottom = Math.ceil(Math.max(...(fadeVisible ? clearEdge : opaqueEdge)));
        // Overlap by two CSS pixels so neither anti-aliased edge can leave a seam.
        const fadeTop = fadeVisible && opaqueEdge.map(y => Math.max(0, y - 2));
        shade = fadeVisible && bottom > top && polygon(width, fadeTop, clearEdge);
        ridgeTop = (left, right) => {
          const start = Math.max(0, Math.floor(left / width * samples));
          const end = Math.min(samples, Math.ceil(right / width * samples));
          let top = height;
          for (let i = start; i <= end; i++) top = Math.min(top, ridge[i]);
          return top;
        };
      }
      const pose = rimKey + "/" + pixelWidth + "/" + pixelHeight;
      if (bottom > top) {
        context.save();
        context.globalAlpha = 1;
        if (framePaint && pose === lastPose) {
          const sy = pixelHeight / height;
          const first = Math.floor(top * sy);
          if (pose !== cachedPose) {
            frame.width = pixelWidth;
            frame.height = Math.ceil(bottom * sy) - first;
            framePaint.setTransform(pixelWidth / width, 0, 0, sy, 0, -first);
            paintLayers(framePaint, width, height);
            cachedPose = pose;
          }
          context.drawImage(frame, 0, first / sy, width, frame.height / sy);
        } else {
          // While dragging, draw straight to the viewport; cache the stationary pose on its next frame.
          paintLayers(context, width, height);
        }
        context.restore();
      }
      lastPose = pose;
      return ridgeTop;
    };
  }

  return { background, band, opacity, ridgeAltitude, createPainter };
})();
