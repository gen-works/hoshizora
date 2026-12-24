"use strict";

globalThis.HoshizoraMeteors = (() => {
  const view = globalThis.SkyView;
  const radians = Math.PI / 180;
  const day = 86400000;
  const samplePeriod = 30000;
  const maxTrails = 3;
  // Display-only multipliers at 120×, calibrated on the measured event views.
  const fastPlaybackScale = {
    qua: 1.8, lyr: 1.1, eta: 3.2, sda: 2.5, per: 1,
    dra: 3.2, ori: 1.85, sta: 1.9, nta: 2.7, leo: 1.1, gem: 0.96,
  };
  const sporadic = { speedKmS: 37, populationIndex: 2.7 };
  const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
  const smooth = x => {
    const t = clamp(x);
    return t * t * (3 - 2 * t);
  };
  const signedAngle = x => view.wrap(x + 180) - 180;

  function longitude(engine, instant) {
    // The IMO calendar uses the J2000 ecliptic and equinox, not the equinox of date.
    const sun = engine.GeoVector("Sun", new Date(instant), true);
    return engine.SphereFromVector(engine.RotateVector(engine.Rotation_EQJ_ECL(), sun)).lon;
  }

  function standardPeak(engine, shower, year) {
    let left = Date.UTC(year, 0, 1);
    let right = Date.UTC(year + 1, 0, 1);
    const initial = longitude(engine, left);
    const target = view.wrap(shower.peakDeg - initial);
    const start = left;
    for (let iteration = 0; iteration < 28; iteration++) {
      const mid = (left + right) / 2;
      const approximate = (mid - start) / (365.25 * day) * 360;
      const offset = approximate + signedAngle(longitude(engine, mid) - initial - approximate);
      if (offset < target) left = mid;
      else right = mid;
    }
    return Math.round((left + right) / 2);
  }

  function seasonalRate(shower, solarLongitude) {
    const d = signedAngle(solarLongitude - shower.peakDeg);
    const span = d < 0 ? view.wrap(shower.peakDeg - shower.startDeg) : view.wrap(shower.endDeg - shower.peakDeg);
    if (Math.abs(d) >= span) return 0;
    const width = d < 0 ? shower.curve.beforeDeg : shower.curve.afterDeg;
    const edge = smooth((span - Math.abs(d)) / (span * 0.3));
    return shower.zhr * edge * (0.16 + 0.84 * 2 ** (-((d / width) ** 2)));
  }

  function activity(shower, annual, instant, solarLongitude) {
    const standard = seasonalRate(shower, solarLongitude);
    let rate = standard, nearPeak = standard >= shower.zhr * 0.8, special = null;
    for (const row of annual) {
      if (row.showerId !== shower.showerId || instant < row.from || instant >= row.until) continue;
      const peak = row.fields.includes("peakUtc") ? row.peak : standardPeak(globalThis.Astronomy, shower, row.year);
      const width = instant < peak ? peak - row.from : row.until - peak;
      const blend = smooth(width > 0 ? 1 - Math.abs(instant - peak) / width : Number(instant === peak));
      const measured = row.fields.includes("zhr") ? row.zhr : row.fields.includes("hr") ? row.hr : null;
      // The measured hourly lower bound is an input to an illustrative envelope.
      // Apply a local viewing factor separately and never label its result as HR/ZHR.
      const peakRate = measured ?? shower.zhr;
      const candidate = standard + (peakRate - standard) * blend;
      if (special && candidate <= rate) continue;
      rate = candidate;
      special = row;
      nearPeak = blend >= 0.8;
    }
    return { rate, nearPeak, special };
  }

  function unit(x, y, z) {
    const length = Math.hypot(x, y, z);
    return length < 1e-9 ? null : { x: x / length, y: y / length, z: z / length };
  }

  function ray(camera, right, up) {
    const along = camera.cosAlt - up * camera.sinAlt;
    return unit(along * camera.cosAz - right * camera.sinAz,
      -along * camera.sinAz - right * camera.cosAz, camera.sinAlt + up * camera.cosAlt);
  }

  function withMoon(light, vector) {
    return light ? 1 - 0.75 * light.sample(vector.x, vector.y, vector.z) : 1;
  }

  function fieldFraction(camera, light) {
    // Estimate the above-horizon and moonlit part of the frustum, weighted by
    // solid angle. A viewport covers only a fraction of a 2π-steradian hemisphere.
    const { halfX, halfY } = camera;
    let all = 0, visible = 0;
    for (let col = -2; col <= 2; col++) {
      for (let row = -2; row <= 2; row++) {
        const right = halfX * col * 0.4, up = halfY * row * 0.4;
        const weight = (1 + right * right + up * up) ** -1.5;
        const point = ray(camera, right, up);
        all += weight;
        const above = smooth(0.5 + point.z / Math.min(0.4, halfY * 0.55));
        visible += above * weight * withMoon(light, point);
      }
    }
    const solidAngle = 4 * Math.atan(halfX * halfY / Math.hypot(1, halfX, halfY));
    return solidAngle / (2 * Math.PI) * (visible / all);
  }

  function appearancesPerSecond(hourly, speed) {
    return Math.tanh(hourly * Math.sqrt(speed) / 3600);
  }

  function track(start, radiant, angularSpeed, lifetime) {
    const cosine = start.x * radiant.x + start.y * radiant.y + start.z * radiant.z;
    const tangent = unit(cosine * start.x - radiant.x, cosine * start.y - radiant.y, cosine * start.z - radiant.z);
    if (!tangent) return null;
    const step = angularSpeed * Math.sqrt(Math.max(0, 1 - cosine * cosine));
    if (step * lifetime < radians * 0.45) return null;
    return (seconds) => {
      const angle = step * seconds;
      const a = Math.cos(angle), b = Math.sin(angle);
      return { x: a * start.x + b * tangent.x, y: a * start.y + b * tangent.y, z: a * start.z + b * tangent.z };
    };
  }

  function projectedTrack(vector, camera) {
    return { ...view.toCamera(vector.x, vector.y, vector.z, camera), up: vector.z };
  }

  function create(engine, catalog = globalThis.HoshizoraMeteorCatalog, random = Math.random) {
    const trails = [];
    let epoch, cachedObserver, scene = [];
    let lastTick = null, remaining = null;
    function reset() {
      trails.length = 0;
      lastTick = remaining = null;
    }
    function skyAt(instant, observer) {
      const at = Math.floor(instant / samplePeriod) * samplePeriod;
      const active = [];
      if (epoch === at && cachedObserver === observer) return scene;
      const solarLongitude = longitude(engine, at);
      const time = engine.MakeTime(new Date(at));
      const transform = engine.Rotation_EQJ_HOR(time, observer);
      for (const shower of catalog.showers) {
        const state = activity(shower, catalog.annual, at, solarLongitude);
        if (!state.rate) continue;
        const drift = signedAngle(solarLongitude - shower.peakDeg);
        const a = (shower.raDeg + (shower.raDrift ?? 0) * drift) * radians;
        const d = clamp(shower.decDeg + (shower.decDrift ?? 0) * drift, -90, 90) * radians;
        const eqj = new engine.Vector(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d), time);
        active.push({ shower, ...state, radiant: engine.RotateVector(transform, eqj) });
      }
      epoch = at;
      cachedObserver = observer;
      scene = active;
      return scene;
    }

    function add(now, camera, light, source) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const x = (2 * random() - 1) * camera.halfX, y = (2 * random() - 1) * camera.halfY;
        const start = ray(camera, x, y);
        if (start.z <= 0 || random() > withMoon(light, start) * (1 + x * x + y * y) ** -1.5) continue;
        const radiant = source.radiant ?? ray(camera, (2 * random() - 1) * 6, (2 * random() - 1) * 6);
        const storm = Boolean(source.special);
        const duration = (storm ? 0.67 : 0.55) + 0.45 * random();
        const path = track(start, radiant, source.shower.speedKmS / 155, duration);
        if (!path) continue;

        // Reject paths that are too short or already outside the frustum at
        // maximum brightness. This check uses CSS pixels and runs once per birth.
        const brightAge = duration * 0.58;
        const head = path(brightAge);
        const headPoint = view.point(head.x, head.y, head.z, camera);
        if (!headPoint) continue;
        const tailAge = Math.max(0, brightAge - 0.43);
        const points = view.clipLine(projectedTrack(path(tailAge), camera), projectedTrack(head, camera), camera);
        if (!points || Math.hypot(points[0].x - headPoint.x, points[0].y - headPoint.y) < 7) continue;

        const fireball = (source.special?.fireballs ?? source.shower.fireballs) && random() < 0.035;
        const brightness = (storm ? 0.75 : 0.58) + 0.20 * random() ** (source.shower.populationIndex - 1);
        trails.push({ now, duration, path, brightness, fireball, showerId: source.shower.showerId });
        return;
      }
    }

    const wait = () => -Math.log(Math.max(Number.EPSILON, 1 - random()));
    function advance(now, camera, air, light, active, speed) {
      const elapsed = lastTick === null ? 0 : (now - lastTick) / 1000;
      lastTick = now;
      const dark = smooth((-air.altitude - 4) / 14);
      if (!dark || elapsed > 1 || elapsed < 0) {
        trails.length = 0;
        remaining = null;
        return trails;
      }
      for (let i = trails.length - 1; i >= 0; i--) {
        if (now - trails[i].now >= trails[i].duration * 1000) trails.splice(i, 1);
      }
      if (!elapsed) return trails;

      const candidates = [{ shower: sporadic, rate: 5 }];
      let hourly = 5;
      const blendScale = active.some(source => source.special) ? 0 : smooth((speed - 30) / 90);
      for (const source of active) {
        // Lift active ordinary showers most at middling rates. Preserve the
        // quieter showers and the historical storm's separate display curve.
        const displayGain = source.special
          ? 1.8 + smooth((source.rate - 80) / 500)
          : 1.8 + 0.85 * smooth((source.shower.zhr - 12) / 40) *
            (1 - 0.9 * smooth((source.rate - 55) / 85));
        const scale = fastPlaybackScale[source.shower.showerId] ?? 1;
        const rate = source.rate * displayGain * (1 + (scale - 1) * blendScale) * Math.max(0, source.radiant.z);
        if (rate > 0) {
          hourly += rate;
          candidates.push({ ...source, rate });
        }
      }
      remaining ??= wait();
      // Integrate through slow frames without emitting a backlog after a stall.
      remaining -= Math.min(elapsed, 0.1) * appearancesPerSecond(hourly * fieldFraction(camera, light) * dark, speed);
      if (remaining <= 0) {
        remaining += wait();
        // Drop suppressed appearances rather than releasing them as a burst.
        if (remaining <= 0) remaining = wait();
        if (trails.length < maxTrails) {
          let selected = random() * hourly;
          const source = candidates.find(candidate => (selected -= candidate.rate) <= 0) ?? candidates.at(-1);
          add(now, camera, light, source);
        }
      }
      return trails;
    }

    function paint(context, camera, now) {
      if (!trails.length) return;
      context.save();
      context.lineCap = "round";
      for (const trail of trails) {
        const age = Math.max(0, (now - trail.now) / 1000);
        const progress = age / trail.duration;
        if (progress >= 1) continue;
        const tail = projectedTrack(trail.path(Math.max(0, age - Math.min(0.43, trail.duration * 0.74))), camera);
        const head = projectedTrack(trail.path(age), camera);
        const points = view.clipLine(tail, head, camera);
        if (!points) continue;
        const [a, b] = points;
        if (Math.hypot(a.x - b.x, a.y - b.y) < 0.5) continue;
        const strength = smooth(progress / 0.15) * (1 - smooth((progress - 0.57) / 0.43));
        const glow = context.createLinearGradient(a.x, a.y, b.x, b.y);
        glow.addColorStop(0, "rgba(204,228,255,0)");
        glow.addColorStop(0.58, "rgba(219,235,255,.42)");
        glow.addColorStop(0.86, "rgba(235,245,255,.86)");
        glow.addColorStop(1, "#f6faff");
        context.globalAlpha = strength * (trail.fireball ? 0.98 : trail.brightness);
        context.strokeStyle = glow;
        context.lineWidth = trail.fireball ? 2.45 : 1.55;
        context.beginPath();
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        context.stroke();
      }
      context.restore();
    }
    return { skyAt, advance, paint, reset };
  }
  return { longitude, standardPeak, seasonalRate, activity, fieldFraction, appearancesPerSecond, track, create };
})();
