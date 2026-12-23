"use strict";

globalThis.EventObservations = (() => {
  const engine = globalThis.Astronomy;
  const { locations, bounds, fieldValues, withinBounds } = globalThis.Observation;
  const meteor = globalThis.HoshizoraMeteors;
  const { showers, annual } = globalThis.HoshizoraMeteorCatalog;
  const comets = globalThis.HoshizoraCometCatalog;
  const view = globalThis.SkyView;
  const sky = globalThis.NightSky;
  const day = 86400000, minute = 60000, hour = 60 * minute;
  const clamp = value => Math.max(0, Math.min(1, value));
  const signed = angle => view.wrap(angle + 180) - 180;
  const firstYear = Number(bounds.first.slice(0, 4)), lastYear = Number(bounds.last.slice(0, 4));
  const validYear = year => Number.isInteger(year) && year >= firstYear && year <= lastYear;

  function boundary(peak, target, peakDeg) {
    const guess = peak + signed(target - peakDeg) * day;
    let low = guess - 4 * day, high = guess + 4 * day;
    while (high - low > 1000) {
      const mid = (low + high) / 2;
      if (signed(meteor.longitude(engine, mid) - target) < 0) low = mid;
      else high = mid;
    }
    return Math.round((low + high) / 2);
  }

  function describe(event, year) {
    if (event.phenomenon === "comet") {
      const comet = comets.find(item => item.apparitionId === event.target);
      const title = comet.name + " " + new Date(comet.from).getUTCFullYear() + "年";
      return { event, comet, title, start: comet.from, end: comet.until, peak: comet.from };
    }
    const shower = showers.find(item => item.showerId === event.target);
    if (event.kind === "special") {
      const storm = annual.find(item => item.showerId === event.target);
      return { event, shower, storm, title: "2001年 しし座流星嵐", start: storm.from, end: storm.until, peak: storm.peak };
    }
    if (!validYear(year)) return null;
    const peak = meteor.standardPeak(engine, shower, year);
    return { event, shower, title: shower.name + "流星群", peak,
      start: boundary(peak, shower.startDeg, shower.peakDeg), end: boundary(peak, shower.endDeg, shower.peakDeg) };
  }

  function moonlight(instant, observer, sunHeight) {
    const time = engine.MakeTime(new Date(instant));
    const rotation = engine.Rotation_EQJ_HOR(time, observer);
    function direction(body) {
      const v = engine.RotateVector(rotation, engine.Equator(body, time, observer, false, true).vec);
      const length = Math.hypot(v.x, v.y, v.z);
      return { x: v.x / length, y: v.y / length, z: v.z / length };
    }
    const vector = direction("Moon");
    const moon = { vector, altitude: sky.horizontalCoordinates(vector).altitude,
      illuminated: engine.Illumination("Moon", time).phase_fraction };
    return { sun: { vector: direction("Sun"), altitude: sunHeight }, light: globalThis.Atmosphere.moonlight(sunHeight, moon) };
  }

  function forSite(detail, site) {
    const { event, shower, storm, comet, start, end, peak } = detail;
    const observer = sky.createObserver(site.latitude, site.longitude);
    const meteorSky = shower ? meteor.create(engine, { showers: [shower], annual }) : null;
    const cometSky = comet ? globalThis.SkyComets.create([comet]) : null;
    const lower = storm ? start : comet ? start : Math.max(start, peak - 20 * hour);
    const upper = storm ? end : comet ? end : Math.min(end, peak + 20 * hour);
    let best, hasTarget = false, aboveHorizon = false, darkEnough = false, inYearRange = false;
    if (event.hold) return { reason: "裏付けのある光度資料が揃うまで、描画を保留しています。" };

    function rateAt(instant) {
      if (instant < lower || instant > upper || (shower && instant >= end)) return;
      if (!withinBounds(fieldValues(instant, site.timeZone).date)) return;
      inYearRange = true;
      const target = meteorSky ? meteorSky.skyAt(instant, observer)[0] : cometSky(instant, observer)[0];
      if (!target || (shower && Boolean(target.special) !== Boolean(storm))) return;
      hasTarget = true;
      const vector = target.radiant ?? target.vector;
      const { azimuth, altitude } = sky.horizontalCoordinates(vector);
      if (altitude < 7) return;
      aboveHorizon = true;
      const sunHeight = globalThis.SkyConditions.sunHeight(instant, observer);
      if (sunHeight >= (shower ? -8 : 0)) return;
      darkEnough = true;
      const { sun, light } = moonlight(instant, observer, sunHeight);
      const moon = light?.sample(vector.x, vector.y, vector.z) ?? 0;
      const heightFactor = Math.sin(altitude * Math.PI / 180);
      const historical = event.historicalRegions.includes(site.region);
      let score, elongation;
      if (shower) {
        score = target.rate * heightFactor * clamp((-sunHeight - 8) / 10) * (1 - 0.7 * moon);
        if (!storm) {
          // Prefer an ordinary shower's dark viewing window that lasts into playback.
          const laterSun = globalThis.SkyConditions.sunHeight(instant + 90 * minute, observer);
          score *= 0.65 + 0.35 * clamp((-laterSun - 6) / 12);
        }
      } else {
        const visible = globalThis.SkyComets.visibility(vector, sun, light, target.magnitude);
        if (visible < 0.018) return;
        elongation = Math.acos(Math.max(-1, Math.min(1, vector.x * sun.vector.x + vector.y * sun.vector.y + vector.z * sun.vector.z))) * 180 / Math.PI;
        score = visible * (0.28 + 0.72 * heightFactor) * (1 + clamp((5 - target.magnitude) / 7)) * (0.8 + 0.2 * clamp(-sunHeight / 18));
      }
      if (historical) score *= 1.15;
      if (score <= 0 || (best && score <= best.score)) return;
      const direction = shower ? Math.max(20, Math.min(67, altitude)) : altitude;
      best = { site, instant, azimuth, altitude, aimAltitude: direction, score, sunHeight, moon, historical,
        magnitude: target.magnitude, elongation, nearPeak: target.nearPeak };
    }

    const step = storm ? 5 * minute : comet ? 90 * minute : 20 * minute;
    if (shower) rateAt(peak);
    for (let t = lower; t <= upper; t += step) rateAt(t);
    if (best && !storm) {
      const center = best.instant;
      const fine = comet ? 10 * minute : 4 * minute;
      for (let t = center - step; t <= center + step; t += fine) rateAt(t);
    }
    const reason = !inYearRange ? "対応する現地日時の範囲外です。"
      : !hasTarget ? "期間内に使用できる観測データがありません。"
        : !aboveHorizon ? "期間内は地平線下か、地平線に近すぎます。"
          : !darkEnough ? "天体が高い時間帯に空が明るすぎます。"
            : "光度・太陽との離れ方・月明かりを含めた条件を満たしません。";
    return best ? { best } : { reason };
  }

  function create() {
    const cache = new Map();
    return function recommend(detail) {
      const id = detail.event.eventId + "/" + detail.peak;
      if (!cache.has(id)) {
        if (cache.size >= 12) cache.delete(cache.keys().next().value);
        const task = (async () => {
          const results = new Map();
          for (const site of Object.values(locations)) {
            // Keep the canvas and input responsive between sites.
            await new Promise(resolve => setTimeout(resolve, 0));
            results.set(site.id, forSite(detail, site));
          }
          return results;
        })().catch(error => { cache.delete(id); throw error; });
        cache.set(id, task);
      }
      return cache.get(id);
    };
  }

  return { validYear, firstYear, lastYear, describe, forSite, create };
})();
