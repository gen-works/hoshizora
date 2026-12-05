"use strict";

globalThis.NightSky = (() => {
  const engine = globalThis.Astronomy;
  const createObserver = (latitude, longitude) => new engine.Observer(latitude, longitude, 0);
  const parsecInAu = 648000 / Math.PI;

  function prepareStar([id, ra, dec, pmRa, pmDec, distance, magnitude, colorIndex, name]) {
    const sinRa = Math.sin(ra);
    const cosRa = Math.cos(ra);
    const sinDec = Math.sin(dec);
    const cosDec = Math.cos(dec);

    // HYG pmRa is the eastward component (dRA/dt × cos Dec).
    const x = cosDec * cosRa;
    const y = cosDec * sinRa;
    const z = sinDec;
    const dx = -pmRa * sinRa - pmDec * sinDec * cosRa;
    const dy = pmRa * cosRa - pmDec * sinDec * sinRa;
    const dz = pmDec * cosDec;
    return {
      id, name, magnitude, colorIndex, x, y, z, dx, dy, dz,
      parallaxScale: distance === null ? 0 : 1 / (distance * parsecInAu),
    };
  }

  function observingFrame(milliseconds, observer) {
    const time = engine.MakeTime(new Date(milliseconds));
    const earth = engine.BaryState(engine.Body.Earth, time);
    const site = engine.ObserverState(time, observer, false);
    return {
      time,
      years: time.tt / 365.25,
      rotation: engine.Rotation_EQJ_HOR(time, observer),
      position: { x: earth.x + site.x, y: earth.y + site.y, z: earth.z + site.z },
      beta: {
        x: (earth.vx + site.vx) / engine.C_AUDAY,
        y: (earth.vy + site.vy) / engine.C_AUDAY,
        z: (earth.vz + site.vz) / engine.C_AUDAY,
      },
    };
  }

  function horizontalVector(star, frame) {
    const { time, years, rotation, position, beta } = frame;
    const x = star.x + star.dx * years - star.parallaxScale * position.x;
    const y = star.y + star.dy * years - star.parallaxScale * position.y;
    const z = star.z + star.dz * years - star.parallaxScale * position.z;
    const length = Math.sqrt(x * x + y * y + z * z);
    // First-order aberration. Removing the component parallel to the star
    // direction preserves its length to first order.
    const factor = (x * beta.x + y * beta.y + z * beta.z) / length;
    const apparent = new engine.Vector(
      x + length * beta.x - factor * x,
      y + length * beta.y - factor * y,
      z + length * beta.z - factor * z,
      time,
    );
    return engine.RotateVector(rotation, apparent);
  }

  function horizontalCoordinates(vector) {
    const horizontal = engine.HorizonFromVector(vector, null);
    return { azimuth: horizontal.lon, altitude: horizontal.lat };
  }

  function relativeFlux(magnitude) {
    return 10 ** (-0.4 * magnitude);
  }

  return {
    createObserver, prepareStar, observingFrame, horizontalVector,
    horizontalCoordinates, relativeFlux,
  };
})();
