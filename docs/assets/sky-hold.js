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

  function create({ view, current, redraw, status, reducedMotion }) {
    let state = "off", revision = 0, listening = false, timer;
    let raw, target, reference, offsetAzimuth, offsetAltitude, last;
    const available = () => Boolean(window.isSecureContext && window.DeviceOrientationEvent);
    const active = () => state === "on";
    const moving = () => active() && Boolean(target) && !document.hidden;

    function onOrientation(event) {
      if (!active() || document.hidden) return;
      const point = sight(event, raw?.azimuth ?? 0);
      if (!point) return;
      raw = point;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
        status("on", "端末の傾きに追従中。方角は画面を基準とした相対値です。ドラッグでも調整できます。");
      }
      offsetAzimuth ??= (reference?.azimuth ?? current().azimuth) - raw.azimuth;
      offsetAltitude ??= reference?.altitude === undefined ? 0 : reference.altitude - raw.altitude;
      reference = undefined;
      target = view.orientation(raw.azimuth + offsetAzimuth, raw.altitude + offsetAltitude);
      redraw();
    }

    function suspend() {
      if (listening) window.removeEventListener("deviceorientation", onOrientation);
      listening = false;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      reference = active() ? current() : undefined;
      raw = target = offsetAzimuth = offsetAltitude = last = undefined;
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
        const permission = window.DeviceOrientationEvent.requestPermission;
        if (permission && await permission.call(window.DeviceOrientationEvent, false) !== "granted") {
          throw new Error("Permission denied");
        }
      } catch {
        if (id === revision) stop("端末の向きの利用が許可されませんでした。ドラッグで見回せます。");
        return;
      }
      if (id !== revision) return;
      state = "on";
      status(state, "端末の向きを待っています。");
      resume();
    }

    function align(orientation) {
      if (!active()) return;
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
      if (raw) {
        offsetAzimuth = azimuth - raw.azimuth;
        offsetAltitude = 0;
        target = view.orientation(azimuth, raw.altitude);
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

  return { sight, create };
})();
