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

  function absoluteSight(event, previous) {
    const accuracy = event.webkitCompassAccuracy;
    const hasAccuracy = Number.isFinite(accuracy);
    const goodAccuracy = hasAccuracy && accuracy >= 0 && accuracy <= 25;
    if (hasAccuracy && !goodAccuracy) return null;

    if (event.absolute === true) {
      const point = sight(event, previous?.azimuth);
      if (point && (Math.abs(point.altitude) < 88.5 || previous?.source === "earth")) {
        return { ...point, source: "earth" };
      }
    }
    const { alpha, beta, gamma, webkitCompassHeading } = event;
    if (!Number.isFinite(webkitCompassHeading) || webkitCompassHeading < 0 || webkitCompassHeading >= 360 ||
        !goodAccuracy) return null;
    // The compass measures the device's top edge, not the camera axis.
    if (!Number.isFinite(beta) || Math.abs(Math.cos(beta * rad)) < .25) return null;
    const yaw = Number.isFinite(alpha) ? alpha : 0;
    const bore = sight({ alpha: yaw, beta, gamma });
    if (!bore) return null;
    if (Math.abs(bore.altitude) >= 88.5) {
      return previous?.source === "magnetic" ? { ...bore, azimuth: previous.azimuth, source: "magnetic" } : null;
    }
    const top = -yaw + (Math.cos(beta * rad) < 0 ? 180 : 0);
    return { ...bore, azimuth: bore.azimuth + webkitCompassHeading - top, source: "magnetic" };
  }

  function create({ view, redraw, status, reducedMotion }) {
    const unavailable = "端末の方角を取得できません。手動で見回せます。";
    const startupGrace = 3500, signalGrace = 1600, sampleWindow = 750;
    let state = "off", revision = 0, listener, timer;
    let accepted, candidate, target, last;
    let verifyAgain = true, snap = false;
    const active = () => state === "on";
    const moving = () => active() && Boolean(target) && !document.hidden;

    function cancelTimeout() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    }

    function waitForDirection(delay) {
      if (timer === undefined) timer = setTimeout(() => stop(unavailable), delay);
    }

    function agrees(a, b) {
      if (!a || a.source !== b.source) return false;
      const bearing = view.wrap(b.azimuth - a.azimuth + 180) - 180;
      return Math.abs(bearing) <= 25 && Math.abs(b.altitude - a.altitude) <= 30;
    }

    function receive(event) {
      const now = performance.now();
      const point = absoluteSight(event, accepted);
      if (!point) {
        // Some browsers deliver a parallel relative stream. It may not
        // replace the device bearing, or interrupt fresh absolute samples.
        const lostAbsolute = event.absolute === true || event.type === "deviceorientationabsolute" ||
          Number.isFinite(event.webkitCompassAccuracy) || Number.isFinite(event.webkitCompassHeading);
        if (active() && (lostAbsolute || now - accepted.time >= sampleWindow)) waitForDirection(signalGrace);
        return;
      }
      if (point.source === "magnetic" && [candidate, accepted].some(sample =>
        sample?.source === "earth" && now - sample.time < sampleWindow)) return;
      const confirmed = agrees(candidate, point) && now - candidate.time < sampleWindow;
      if (!confirmed && (verifyAgain || !agrees(accepted, point))) {
        candidate = { ...point, time: now };
        if (active()) waitForDirection(signalGrace);
        return;
      }
      candidate = undefined;
      verifyAgain = false;
      cancelTimeout();
      const sourceChanged = accepted?.source !== point.source;
      accepted = { ...point, time: now };
      target = view.orientation(point.azimuth, point.altitude);
      if (!active() || sourceChanged) {
        snap = !active();
        state = "on";
        status(state, "", point.source);
      }
      redraw();
    }

    function suspend() {
      if (listener) {
        window.removeEventListener("deviceorientation", listener);
        window.removeEventListener("deviceorientationabsolute", listener);
        listener = undefined;
      }
      cancelTimeout();
      verifyAgain = true;
      snap = false;
      target = candidate = last = undefined;
    }

    function stop(message = "") {
      if (state === "off") return false;
      revision++;
      state = "off";
      suspend();
      accepted = undefined;
      status(state, message);
      return true;
    }

    function resume() {
      if ((state !== "waiting" && !active()) || listener || document.hidden) return;
      const handle = event => {
        if (listener === handle && !document.hidden) receive(event);
      };
      listener = handle;
      window.addEventListener("deviceorientation", handle);
      window.addEventListener("deviceorientationabsolute", handle);
      waitForDirection(startupGrace);
    }

    async function toggle() {
      if (state !== "off") return stop("手動で見回せます。");
      const sensor = window.DeviceOrientationEvent;
      if (!window.isSecureContext || !sensor) {
        status("off", unavailable);
        return;
      }
      const id = ++revision;
      state = "pending";
      status(state, "端末の方角の利用を確認しています。");
      try {
        if (sensor.requestPermission && await sensor.requestPermission(true) !== "granted") {
          throw new Error("Permission denied");
        }
      } catch {
        if (id === revision) stop("端末の方角の利用が許可されませんでした。手動で見回せます。");
        return;
      }
      if (id !== revision) return;
      state = "waiting";
      status(state, "端末の方角を確認中です。端末を少し傾けてください。");
      resume();
    }

    function advance(now, orientation) {
      if (!moving()) return orientation;
      const elapsed = last === undefined ? 16 : Math.max(0, Math.min(50, now - last));
      last = now;
      const turn = view.wrap(target.azimuth - orientation.azimuth + 180) - 180;
      if (snap || reducedMotion() || Math.hypot(turn, target.altitude - orientation.altitude) < .08) {
        const settled = target;
        target = last = undefined;
        snap = false;
        return settled;
      }
      return view.interpolate(orientation, target, 1 - Math.exp(-elapsed / 74));
    }

    return { toggle, stop, active, moving, advance, suspend, resume };
  }

  return { sight, absoluteSight, create };
})();
