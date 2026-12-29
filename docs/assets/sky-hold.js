"use strict";

globalThis.SkyHold = (() => {
  const rad = Math.PI / 180;

  // Project the negative device Z axis (the direction through the back of the screen).
  // Screen rotation is about that same axis, so portrait and landscape need no offset.
  function sight({ alpha, beta, gamma }, lastAzimuth = 0) {
    if (![alpha, beta, gamma].every(Number.isFinite)) return null;
    const a = alpha * rad, b = beta * rad, g = gamma * rad;
    const north = Math.cos(a) * Math.sin(b) * Math.cos(g) - Math.sin(a) * Math.sin(g);
    const east = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
    const up = -Math.cos(b) * Math.cos(g);
    const horizontal = Math.hypot(north, east);
    return {
      azimuth: horizontal < .025 ? lastAzimuth : Math.atan2(east, north) / rad,
      altitude: Math.atan2(up, horizontal) / rad,
    };
  }

  function absoluteSight(event, lastAzimuth = 0) {
    const point = sight(event, lastAzimuth);
    const accuracy = event.webkitCompassAccuracy;
    const hasAccuracy = Number.isFinite(accuracy);
    const goodAccuracy = hasAccuracy && accuracy >= 0 && accuracy <= 25;
    if (event.absolute === true && (!hasAccuracy || goodAccuracy) && point && Math.abs(point.altitude) < 87) {
      return { ...point, source: "earth" };
    }
    const { alpha, beta, gamma, webkitCompassHeading } = event;
    if (!Number.isFinite(webkitCompassHeading) || webkitCompassHeading < 0 || webkitCompassHeading >= 360 ||
        !goodAccuracy) return null;
    // WebKit reports the heading of the top edge. Its horizontal projection
    // becomes ill-conditioned near vertical, even with a good compass reading.
    if (!Number.isFinite(beta) || Math.abs(Math.cos(beta * rad)) < .25) return null;
    const yaw = Number.isFinite(alpha) ? alpha : 0;
    const bore = sight({ alpha: yaw, beta, gamma });
    if (!bore || Math.abs(bore.altitude) >= 87) return null;
    const top = -yaw + (Math.cos(beta * rad) < 0 ? 180 : 0);
    return { ...bore, azimuth: bore.azimuth + webkitCompassHeading - top, source: "magnetic" };
  }

  function create({ view, current, redraw, status, reducedMotion }) {
    let state = "off", revision = 0, listening = false, timer;
    let raw, target, reference, offsetAzimuth, offsetAltitude, last;
    let candidate, absoluteAt, sampleAt, started, calibrated = false, tryRelativePermission = false;
    const available = () => Boolean(window.isSecureContext && window.DeviceOrientationEvent);
    const active = () => state === "on";
    const moving = () => active() && Boolean(target) && !document.hidden;

    function onOrientation(event) {
      if (!active() || document.hidden) return;
      const now = performance.now();
      const absolute = absoluteSight(event, raw?.azimuth ?? 0);
      let stable = false;
      if (absolute) {
        const consistent = candidate?.source === absolute.source && now - candidate.time < 750 &&
          Math.abs(view.wrap(absolute.azimuth - candidate.azimuth + 180) - 180) <= 25;
        stable = consistent || (raw?.source === absolute.source && now - absoluteAt < 650 &&
          Math.abs(view.wrap(absolute.azimuth - raw.azimuth + 180) - 180) <= 25);
        candidate = { ...absolute, time: now };
        if (stable) absoluteAt = now;
      }
      if (!stable && raw?.source !== "relative" && now - absoluteAt < 650) return;
      const channel = event.absolute === true ? "earth" : "device";
      if (!stable && channel === "earth" && raw?.channel === "device" && now - sampleAt < 650) return;
      const relative = stable ? null : sight(event, raw?.azimuth ?? 0);
      const point = stable ? absolute : relative && { ...relative, source: "relative", channel };
      if (!point) return;

      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      const changedSource = raw?.source !== point.source;
      if (changedSource || raw?.channel !== point.channel) {
        const autoAlign = point.source !== "relative" && !calibrated && now - started <= 1600;
        if (autoAlign) {
          offsetAzimuth = offsetAltitude = 0;
          reference = undefined;
          calibrated = true;
        } else if (raw) {
          reference = current();
          offsetAzimuth = offsetAltitude = undefined;
        }
        if (changedSource) {
          const mode = point.source === "relative" ? "相対方位は画面が基準です。"
            : point.source === "magnetic" ? "端末の磁気方位を利用中です。"
              : "端末の方位を利用中です。磁気や端末の精度による誤差があります。";
          status("on", `${mode} ドラッグでも調整できます。`, point.source);
        }
      }
      raw = point;
      sampleAt = now;
      offsetAzimuth ??= (reference?.azimuth ?? current().azimuth) - raw.azimuth;
      offsetAltitude ??= reference?.altitude === undefined ? 0 : reference.altitude - raw.altitude;
      reference = undefined;
      target = view.orientation(raw.azimuth + offsetAzimuth, raw.altitude + offsetAltitude);
      redraw();
    }

    function suspend() {
      if (listening) {
        window.removeEventListener("deviceorientation", onOrientation);
        window.removeEventListener("deviceorientationabsolute", onOrientation);
      }
      listening = false;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      reference = active() ? current() : undefined;
      raw = target = offsetAzimuth = offsetAltitude = last = candidate = absoluteAt = sampleAt = undefined;
      if (active()) calibrated = true;
    }

    function stop(message = "手動で見回せます。") {
      revision++;
      state = "off";
      suspend();
      status(state, message);
    }

    function resume() {
      if (!active() || listening || document.hidden) return;
      window.addEventListener("deviceorientation", onOrientation);
      window.addEventListener("deviceorientationabsolute", onOrientation);
      listening = true;
      timer = setTimeout(() => stop("端末の向きを取得できませんでした。ドラッグで見回せます。"), 2500);
    }

    async function toggle() {
      if (state !== "off") return stop();
      if (!available()) return stop("この環境では端末の向きを利用できません。ドラッグで見回せます。");
      const id = ++revision;
      state = "pending";
      status(state, "端末の向きの利用を確認しています。");
      try {
        const sensor = window.DeviceOrientationEvent;
        const permission = sensor.requestPermission;
        if (permission) {
          let result;
          if (!tryRelativePermission) {
            try {
              result = await permission.call(sensor, true);
            } catch {
              // A browser can grant orientation without granting magnetometer access.
            }
            if (id !== revision) return;
          }
          if (result !== "granted") {
            tryRelativePermission = true;
            result = await permission.call(sensor, false);
          }
          if (result !== "granted") throw new Error("Permission denied");
        }
      } catch {
        tryRelativePermission = true;
        if (id === revision) stop("端末の向きの利用が許可されませんでした。ドラッグで見回せます。");
        return;
      }
      if (id !== revision) return;
      state = "on";
      started = performance.now();
      calibrated = false;
      status(state, "端末の向きを待っています。");
      resume();
    }

    function align(orientation) {
      if (!active()) return;
      calibrated = true;
      if (raw) {
        offsetAzimuth = orientation.azimuth - raw.azimuth;
        offsetAltitude = orientation.altitude - raw.altitude;
      } else {
        reference = orientation;
      }
      target = last = undefined;
    }

    function center(azimuth) {
      if (!active()) return;
      calibrated = true;
      if (raw) {
        const heading = raw.source === "relative" ? azimuth : raw.azimuth;
        offsetAzimuth = heading - raw.azimuth;
        offsetAltitude = 0;
        target = view.orientation(heading, raw.altitude);
      } else {
        reference = { azimuth };
      }
      redraw();
    }

    function advance(now, orientation) {
      if (!moving()) return orientation;
      const elapsed = last === undefined ? 16 : Math.max(0, Math.min(50, now - last));
      last = now;
      const turn = view.wrap(target.azimuth - orientation.azimuth + 180) - 180;
      if (reducedMotion() || Math.hypot(turn, target.altitude - orientation.altitude) < .08) {
        const settled = target;
        target = last = undefined;
        return settled;
      }
      return view.interpolate(orientation, target, 1 - Math.exp(-elapsed / 74));
    }

    return { toggle, stop, active, moving, align, center, advance, suspend, resume };
  }

  return { sight, absoluteSight, create };
})();
