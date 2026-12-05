"use strict";

globalThis.SkyFrames = (() => {
  const sky = globalThis.NightSky;
  const interval = 30_000;

  function create(stars) {
    let observer = null;
    let frameStart = NaN;
    let before = new Float64Array(stars.length * 3);
    let after = new Float64Array(stars.length * 3);

    function sample(target, instant) {
      const frame = sky.observingFrame(instant, observer);
      for (let i = 0; i < stars.length; i += 1) {
        const { x, y, z } = sky.horizontalVector(stars[i], frame);
        const length = Math.hypot(x, y, z);
        target[i * 3] = x / length;
        target[i * 3 + 1] = y / length;
        target[i * 3 + 2] = z / length;
      }
    }

    return function positionsAt(instant, site) {
      const start = Math.floor(instant / interval) * interval;
      if (observer !== site || start !== frameStart) {
        if (observer === site && start === frameStart + interval) {
          [before, after] = [after, before];
        } else {
          observer = site;
          sample(before, start);
        }
        sample(after, start + interval);
        frameStart = start;
      }
      return { before, after, fraction: (instant - start) / interval };
    };
  }

  return { create, interval };
})();
