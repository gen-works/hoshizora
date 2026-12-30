"use strict";

globalThis.SkyHold = (() => {
  const rad = Math.PI / 180;
  const signed = (degrees) => ((degrees % 360 + 540) % 360) - 180;
  const validAccuracy = (value) => Number.isFinite(value) && value >= 0 && value <= 25;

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

  function absoluteSight(event, previous, useMagnetic = initialMagneticSight) {
    const accuracy = event.webkitCompassAccuracy;
    if (Number.isFinite(accuracy) && !validAccuracy(accuracy)) return null;

    if (event.absolute === true) {
      const point = sight(event, previous?.azimuth);
      if (point && (Math.abs(point.altitude) < 88.5 || previous?.source === "earth")) {
        return { ...point, source: "earth" };
      }
    }
    return useMagnetic(event, previous);
  }

  function magneticReading(event) {
    const { alpha, beta, gamma, webkitCompassHeading: heading, webkitCompassAccuracy: accuracy } = event;
    if (!Number.isFinite(alpha) || alpha < 0 || alpha > 360 ||
        !Number.isFinite(beta) || Math.abs(beta) > 180 || !Number.isFinite(gamma) || Math.abs(gamma) > 90) return null;
    const a = alpha * rad / 2, b = beta * rad / 2, g = gamma * rad / 2;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    // W3C intrinsic Z-X'-Y'' rotation. Compare physical orientations by
    // quaternion distance, including alternate Euler forms and q/-q.
    const rotation = [
      ca * cb * cg - sa * sb * sg, ca * sb * cg - sa * cb * sg,
      ca * cb * sg + sa * sb * cg, ca * sb * sg + sa * cb * cg,
    ];
    const topProjection = Math.cos(beta * rad);
    const vertical = Math.abs(topProjection) < .25;
    // Heading describes the top edge. Away from vertical, its projection
    // relates the sensor frame to magnetic north by a rotation about up.
    const usableHeading = Number.isFinite(heading) && heading >= 0 && heading < 360 && validAccuracy(accuracy);
    const offset = !vertical && usableHeading ? signed(heading + alpha - (topProjection < 0 ? 180 : 0)) : undefined;
    const topAzimuth = -alpha + (topProjection < 0 ? 180 : 0);
    return { bore: sight(event), rotation, vertical, offset, topAzimuth, type: event.type, absolute: event.absolute === true };
  }

  function magneticPoint(reading, offset, previous) {
    const { bore } = reading;
    if (Math.abs(bore.altitude) >= 88.5) {
      const azimuth = previous?.source === "magnetic" ? previous.azimuth : reading.topAzimuth + offset;
      return { ...bore, azimuth, source: "magnetic" };
    }
    return { ...bore, azimuth: bore.azimuth + offset, source: "magnetic" };
  }

  function initialMagneticSight(event, previous) {
    const reading = magneticReading(event);
    return reading?.offset === undefined ? null : magneticPoint(reading, reading.offset, previous);
  }

  function sameStream(a, b) {
    return a.type === b.type && a.absolute === b.absolute;
  }

  function continuous(a, b) {
    if (!sameStream(a, b)) return false;
    const dot = a.rotation.reduce((sum, value, i) => sum + value * b.rotation[i], 0);
    const separation = 2 * Math.acos(Math.min(1, Math.abs(dot))) / rad;
    // Tolerate sensor jitter and fast physical motion, but require fresh
    // calibration after abrupt frame changes.
    return separation <= Math.min(110, 12 + (b.time - a.time) * 1.25);
  }

  function create({ view, redraw, status, reducedMotion }) {
    const unavailable = "端末の方角を取得できません。手動で見回せます。";
    const placeFlat = "端末を少し寝かせて方角を合わせてください。";
    const startupGrace = 3500, signalGrace = 1600, sampleWindow = 750;
    const maxUncalibrated = 30000;
    const keepEarth = Symbol("keepEarth");
    let state = "off", revision = 0, listener, timer;
    let accepted, candidate, target, last;
    let magnetic;
    let verifyAgain = true, snap = false;
    const active = () => state === "on";
    const moving = () => active() && Boolean(target) && !document.hidden;

    function cancelTimeout() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    }

    function waitForDirection(delay, watchMagnetic = false) {
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (watchMagnetic) {
          const remaining = signalGrace - (performance.now() - accepted.time);
          if (remaining > 0) return waitForDirection(remaining, true);
        }
        stop(unavailable);
      }, delay);
    }

    function loseMagnetic() {
      magnetic = undefined;
      candidate = undefined;
      verifyAgain = true;
    }

    function useMagnetic(event, now) {
      const reading = magneticReading(event);
      if (!reading) return null;
      if (reading.offset !== undefined &&
          ((candidate?.source === "earth" && now - candidate.time < sampleWindow) ||
          (accepted?.source === "earth" && now - accepted.time < sampleWindow))) return keepEarth;
      if (magnetic && !sameStream(magnetic, reading)) return null;
      reading.time = now;
      if (magnetic && (now - magnetic.time >= signalGrace || !continuous(magnetic, reading))) {
        loseMagnetic();
      }
      if (magnetic && now - magnetic.anchorTime >= maxUncalibrated) {
        loseMagnetic();
      }
      if (reading.offset === undefined && (!reading.vertical || !magnetic)) return null;

      const difference = magnetic && reading.offset !== undefined ? signed(reading.offset - magnetic.offset) : 0;
      if (magnetic && Math.abs(difference) > 25) {
        // A large change is not a small compass correction. Require two
        // matching anchored samples under the new frame.
        loseMagnetic();
      }
      const anchorTime = reading.offset === undefined ? magnetic.anchorTime : now;
      const offset = magnetic
        ? signed(magnetic.offset + difference * Math.min(.25, 1 - Math.exp((magnetic.time - now) / 600)))
        : reading.offset;
      const point = magneticPoint(reading, offset, accepted);
      return { ...point, reference: { ...reading, offset, anchorTime } };
    }

    function agrees(a, b) {
      if (!a || a.source !== b.source) return false;
      const bearing = view.wrap(b.azimuth - a.azimuth + 180) - 180;
      return Math.abs(bearing) <= 25 && Math.abs(b.altitude - a.altitude) <= 30;
    }

    function receive(event) {
      const now = performance.now();
      const point = absoluteSight(event, accepted, sample => useMagnetic(sample, now));
      if (point === keepEarth) return;
      if (!point) {
        // Some browsers deliver a parallel relative stream. It may not
        // replace the device bearing, or interrupt fresh absolute samples.
        const lostAbsolute = event.absolute === true || event.type === "deviceorientationabsolute" ||
          Number.isFinite(event.webkitCompassAccuracy) || Number.isFinite(event.webkitCompassHeading);
        if (active() && (lostAbsolute || now - accepted.time >= sampleWindow)) waitForDirection(signalGrace);
        return;
      }
      const confirmed = agrees(candidate, point) && now - candidate.time < sampleWindow &&
        (!point.reference || (continuous(candidate.reference, point.reference) &&
          Math.abs(signed(point.reference.offset - candidate.reference.offset)) <= 12));
      if (!confirmed && (point.reference ? !magnetic : verifyAgain || !agrees(accepted, point))) {
        candidate = { ...point, time: now };
        if (active()) waitForDirection(signalGrace);
        return;
      }
      candidate = undefined;
      const sourceChanged = accepted?.source !== point.source;
      if (verifyAgain || sourceChanged || !point.reference) cancelTimeout();
      verifyAgain = false;
      accepted = { ...point, time: now };
      magnetic = point.reference;
      if (magnetic) waitForDirection(signalGrace, true);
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
      loseMagnetic();
      snap = false;
      target = last = undefined;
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
      status(state, "端末の方角を確認中です。" + placeFlat);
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
