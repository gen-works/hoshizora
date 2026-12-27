"use strict";

globalThis.SkyConditions = (() => {
  const engine = globalThis.Astronomy;
  function twilight(h) {
    if (h >= 0) return "day";
    if (h >= -6) return "civil";
    if (h >= -12) return "nautical";
    return h > -18 ? "astronomical" : "night";
  }

  // Search on the time line: local midnight may not exist, and a day need not be 24 h.
  function dayBounds(instant, zone) {
    const localDate = t => globalThis.Observation.fieldValues(t, zone).date;
    const date = localDate(instant);
    const span = 36 * 3600000;
    function boundary(left, right, after) {
      while (right - left > 1) {
        const mid = Math.floor((left + right) / 2);
        if (after(localDate(mid))) right = mid;
        else left = mid;
      }
      return right;
    }
    return [boundary(instant - span, instant, d => d >= date),
      boundary(instant, instant + span, d => d > date)];
  }

  function sunHeight(t, observer) {
    const time = engine.MakeTime(new Date(t));
    const sun = engine.Equator(engine.Body.Sun, time, observer, true, true);
    return engine.Horizon(time, observer, sun.ra, sun.dec, null).altitude;
  }

  function polarState(start, end, height) {
    const step = (end - 1 - start) / 24;
    const samples = [];
    const sign = Math.sign(height(start));
    if (!sign) return "";
    for (let i = 0; i <= 24; i++) {
      const h = sign * height(start + i * step);
      if (h <= 0) return "";
      samples.push(h);
    }
    // Refine minima (also at either end) so a short crossing between samples
    // cannot be mistaken for continuous daylight/darkness.
    for (let i = 0; i <= 24; i++) {
      if (samples[i] > samples[i - 1] || samples[i] > samples[i + 1]) continue;
      let lo = start + Math.max(0, i - 1) * step;
      let hi = start + Math.min(24, i + 1) * step;
      while (hi - lo > 1000) {
        const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3;
        if (height(a) * sign < height(b) * sign) hi = b;
        else lo = a;
      }
      if (sign * height((lo + hi) / 2) <= 1e-6) return "";
    }
    return sign > 0 ? "polarDay" : "polarNight";
  }

  function createDayClassifier() {
    let previous, start, end, result;
    return (instant, site, observer) => {
      if (previous !== site || instant < start || instant >= end) {
        [start, end] = dayBounds(Math.floor(instant), site.timeZone);
        result = polarState(start, end, t => sunHeight(t, observer));
        previous = site;
      }
      return result;
    };
  }

  return { twilight, dayBounds, sunHeight, polarState, createDayClassifier };
})();
