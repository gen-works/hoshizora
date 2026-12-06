"use strict";

(() => {
  const sky = globalThis.NightSky;
  const observation = globalThis.Observation;
  const guides = globalThis.SkyGuides;
  const view = globalThis.SkyView;
  const frames = globalThis.SkyFrames;
  const solar = globalThis.SolarSystem;
  const atmosphere = globalThis.Atmosphere;
  const guideData = globalThis.SKY_GUIDE_DATA;
  const record = globalThis.HoshizoraAnalytics?.record ?? (() => {});
  const element = (id) => document.getElementById(id);
  const layout = element("layout");
  const plot = element("plot");
  const modeButton = element("toggle-immersive");
  const modeLabel = element("mode-label");
  const immersiveLocation = element("immersive-location");
  const viewDirection = element("view-direction");
  const viewBearing = element("view-bearing");
  const viewAltitude = element("view-altitude");
  const shortcuts = ["north", "east", "south", "west"].map((direction, index) => ({
    button: element(`look-${direction}`),
    azimuth: index * 90,
  }));
  const canvas = element("sky");
  const error = element("sky-error");
  const playButton = element("toggle-play");
  const resetButton = element("reset-time");
  const playLabel = element("play-label");
  const playIcon = element("play-icon");
  const speedInput = element("speed");
  const clock = element("clock-time");
  const clockDate = element("clock-date");
  const clockMinutes = element("clock-minutes");
  const clockSeconds = element("clock-seconds");
  const timezone = element("timezone");
  const starCount = element("star-count");
  const nowButton = element("now-sky");
  const tonightButton = element("tonight-sky");
  const cityInput = element("city");
  const dateInput = element("date");
  const timeInput = element("local-time");
  const notice = element("observation-notice");
  const location = element("location");
  const coordinates = element("coordinates");
  const linesInput = element("show-lines");
  const constellationsInput = element("show-constellations");
  const starsInput = element("show-stars");
  const bodiesInput = element("show-bodies");
  const controls = [playButton, resetButton, nowButton, tonightButton, speedInput, modeButton, ...shortcuts.map(({ button }) => button),
    element("observation-fields"), element("guide-fields")];

  let failed = false;
  if (!globalThis.Astronomy || !sky || !observation || !view || !frames || !guides || !guideData || !solar || !atmosphere ||
      !Array.isArray(globalThis.HYG_STARS) || !globalThis.HYG_STARS.length) {
    showError("恒星・星座データか天体計算ライブラリを読み込めませんでした。ZIP全体を展開したフォルダから開いてください。");
    return;
  }
  const context = canvas.getContext("2d");
  if (!context) {
    showError("このブラウザでは Canvas を利用できません。");
    return;
  }

  const compactInput = window.matchMedia("(pointer: coarse)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const numberFormat = new Intl.NumberFormat("ja-JP");
  const overlays = layout.querySelectorAll(".view-title, .view-controls, .command-deck");
  const angleUnits = Math.PI / 180;
  const stars = globalThis.HYG_STARS.map((row) => {
    const star = sky.prepareStar(row);
    // Compress the dynamic range for a dark screen while keeping the order by flux.
    const tone = Math.min(1, sky.relativeFlux(star.magnitude) ** 0.25);
    const color = star.colorIndex === null ? "234,241,255"
      : star.colorIndex < 0.3 ? "216,235,255"
        : star.colorIndex > 0.9 ? "255,226,195" : "243,244,255";
    return {
      ...star,
      fill: `rgba(${color}, ${0.16 + 0.84 * tone})`,
      glowInner: `rgba(${color}, 0.47)`,
      glowOuter: `rgba(${color}, 0)`,
      radius: 0.33 + 1.65 * tone,
      label: guideData.starNames[star.id],
    };
  }).sort((a, b) => b.magnitude - a.magnitude);
  const allStars = [...stars, ...guideData.extraStars.map(sky.prepareStar)];
  const starsById = new Map(allStars.map((star) => [star.id, star]));
  const { constellations, endpointIds } = guides.compile(guideData, starsById);
  const endpoint = allStars.map(({ id }) => endpointIds.has(id));
  const positionsAt = frames.create(allStars);
  const bodiesAt = solar.create();
  const drawSky = atmosphere.createPainter(document.createElement("canvas"));
  let orientation = view.initial;
  let turn = null;
  let pointer = null;
  let immersive = false;
  let nativeFullscreen = false;
  let geometry = null;
  let lastClockSecond = NaN;
  let lastStarCount = -1;
  let lastAzimuth = NaN;
  let lastAltitude = NaN;
  let city = observation.cities[observation.initial.city];
  let observer = sky.createObserver(city.latitude, city.longitude);
  const openedAt = Number.isFinite(performance.timeOrigin) ? performance.timeOrigin : Date.now();
  const openingDate = observation.fieldValues(openedAt, city.timeZone).date;
  const openingTime = observation.parseLocal(openingDate, observation.initial.time, city.timeZone).instant;
  let endTime = observation.parseLocal(observation.bounds.last, "23:59:59", city.timeZone).instant + 999;
  let simulatedTime = openingTime;
  let appliedDate;
  let appliedTime;
  let speed = observation.initial.speed;
  let runningSince = null;
  let followClock = false;
  let nextFrame = null;
  let lastDraw = -Infinity;
  let dirty = false;

  function showError(message) {
    failed = true;
    error.hidden = false;
    error.textContent = message;
    starCount.textContent = "星空を表示できません";
    for (const control of controls) control.disabled = true;
  }

  function timeAt(tick) {
    if (followClock) return Math.min(endTime, Date.now());
    const elapsed = runningSince === null ? 0 : Math.max(0, tick - runningSince);
    return Math.min(endTime, simulatedTime + elapsed * speed);
  }

  function drawHorizon(camera, daylight) {
    const { width, height } = camera;
    const y = view.horizon(camera);
    if (y > height) return;
    context.fillStyle = daylight > 0
      ? `rgb(${11 + 41 * daylight}, ${21 + 53 * daylight}, ${37 + 50 * daylight})`
      : "#0b1525";
    context.fillRect(0, y, width, height - y);
    context.strokeStyle = "#7698b8";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();

    context.fillStyle = "#b6cce4";
    context.font = "11px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.beginPath();
    for (let degrees = 0; degrees < 360; degrees += 30) {
      const angle = degrees * angleUnits;
      const position = view.point(Math.cos(angle), -Math.sin(angle), 0, camera);
      if (!position || position.x < 13 || position.x > width - 13) continue;
      const cardinal = degrees % 90 === 0;
      const labelY = y + (height - y >= 22 ? 15 : -13);
      context.moveTo(position.x, y - 3);
      context.lineTo(position.x, Math.min(height, y + (cardinal ? 7 : 4)));
      if (cardinal || width >= 600) {
        context.fillText(cardinal ? view.cardinals[degrees / 90] : `${degrees}°`, position.x, labelY);
      }
    }
    context.stroke();
  }

  function drawStar(star, x, y) {
    if (star.magnitude < 2.1) {
      const reach = star.radius * 4;
      const glow = context.createRadialGradient(x, y, 0, x, y, reach);
      glow.addColorStop(0, star.glowInner);
      glow.addColorStop(1, star.glowOuter);
      context.fillStyle = glow;
      context.fillRect(x - reach, y - reach, 2 * reach, 2 * reach);
    }
    context.beginPath();
    context.arc(x, y, star.radius, 0, 2 * Math.PI);
    context.fillStyle = star.fill;
    context.fill();
  }

  function drawLabels(items, width, height, occupied, kind) {
    const isConstellation = kind === "constellation";
    context.font = isConstellation ? "600 12px system-ui, sans-serif" : "12px system-ui, sans-serif";
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.lineWidth = 3;
    context.lineJoin = "round";
    context.strokeStyle = "#091528";
    context.fillStyle = isConstellation ? "#91cff2" : kind === "body" ? "#fff0c8" : "#e0ebfc";
    for (const { text, point, opacity } of items) {
      const position = guides.placeLabel(point, context.measureText(text).width,
        width, height, occupied, isConstellation);
      if (!position) continue;
      context.globalAlpha = opacity;
      context.strokeText(text, position.x, position.y);
      context.fillText(text, position.x, position.y);
    }
    context.globalAlpha = 1;
  }

  function drawDisc(body, point, camera, opacity, daylight) {
    const { x, y } = point;
    const { vector } = body;
    const depth = view.toCamera(vector.x, vector.y, vector.z, camera).depth;
    const pixels = camera.focal * Math.tan(body.angularRadius) / depth;
    // Keep small discs legible on phones while retaining their relative angular size.
    const radius = Math.min(17, Math.max(body.key === "Sun" ? 6 : 7, pixels));
    context.globalAlpha = opacity;
    if (body.key === "Sun") {
      const reach = radius * 6.5;
      const glow = context.createRadialGradient(x, y, radius * 0.6, x, y, reach);
      glow.addColorStop(0, "rgba(255, 236, 187, 0.86)");
      glow.addColorStop(0.22, "rgba(255, 214, 153, 0.34)");
      glow.addColorStop(0.57, "rgba(255, 204, 144, 0.12)");
      glow.addColorStop(1, "rgba(255, 218, 166, 0)");
      context.fillStyle = glow;
      context.fillRect(x - reach, y - reach, 2 * reach, 2 * reach);
      context.beginPath();
      context.arc(x, y, radius, 0, 2 * Math.PI);
      context.fillStyle = "#fff9df";
      context.fill();
    } else {
      context.fillStyle = daylight > 0.4 ? "#eaf1e8" : "#f4eddb";
      solar.litDisc(context, x, y, radius, body.illuminated, solar.lightAngle(body, camera));
    }
  }

  function drawPlanet(body, { x, y }, opacity) {
    const intensity = Math.min(1, sky.relativeFlux(body.visualMagnitude) ** 0.21 * 0.67);
    const radius = 0.85 + 1.5 * intensity;
    const reach = radius * 4.2;
    const color = body.color.join(", ");
    context.globalAlpha = opacity;
    const glow = context.createRadialGradient(x, y, 0, x, y, reach);
    glow.addColorStop(0, `rgba(${color}, ${0.23 + 0.34 * intensity})`);
    glow.addColorStop(1, `rgba(${color}, 0)`);
    context.fillStyle = glow;
    context.fillRect(x - reach, y - reach, 2 * reach, 2 * reach);
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.fillStyle = `rgb(${color})`;
    context.fill();
  }

  function drawBodies(bodies, camera, air) {
    const labels = [];
    const sunAltitude = bodies[0].altitude;
    const skyBottom = Math.min(camera.height, view.horizon(camera));
    context.save();
    context.beginPath();
    context.rect(0, 0, camera.width, skyBottom);
    context.clip();
    for (const body of bodies) {
      const { x, y, z } = body.vector;
      const point = view.point(x, y, z, camera);
      if (!point || body.altitude <= 0) continue;
      const opacity = body.key === "Sun" ? Math.min(1, body.altitude / 0.35)
        : body.key === "Moon" ? atmosphere.moonOpacity(sunAltitude, body)
          : atmosphere.planetOpacity(sunAltitude, body);
      if (opacity < 0.004) continue;
      if (body.angularRadius) drawDisc(body, point, camera, opacity, air.daylight);
      else drawPlanet(body, point, opacity);
      if (bodiesInput.checked) labels.push({ text: body.name, point, opacity });
    }
    context.restore();
    return labels;
  }

  function measurePlot() {
    const plotRect = plot.getBoundingClientRect();
    const { width, height } = plotRect;
    if (!width || !height) return null;
    const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2_400_000 / (width * height)));
    const pixelWidth = Math.max(1, Math.round(width * scale));
    const pixelHeight = Math.max(1, Math.round(height * scale));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    const occupied = Array.from(overlays, (overlay) => {
      const rect = overlay.getBoundingClientRect();
      return { x: rect.left - plotRect.left - 3, y: rect.top - plotRect.top - 3,
        width: rect.width + 6, height: rect.height + 6 };
    });
    return { width, height, focal: view.camera(orientation, width, height).focal, occupied };
  }

  function updateReadout() {
    const azimuth = view.wrap(Math.round(orientation.azimuth));
    const altitude = Math.round(orientation.altitude);
    if (azimuth !== lastAzimuth) {
      viewDirection.textContent = view.directionName(azimuth);
      viewBearing.textContent = `${azimuth}°`;
      for (const { button, azimuth: cardinal } of shortcuts) {
        button.setAttribute("aria-pressed", String(cardinal === azimuth));
      }
      lastAzimuth = azimuth;
    }
    if (altitude !== lastAltitude) {
      viewAltitude.textContent = altitude === 90 ? "天頂 90°" : `仰角 ${altitude}°`;
      lastAltitude = altitude;
    }
  }

  function draw(milliseconds) {
    updateReadout();
    geometry ??= measurePlot();
    if (!geometry) return;
    const { width, height, occupied } = geometry;
    const camera = view.camera(orientation, width, height);
    const bodies = bodiesAt(milliseconds, observer);
    const sun = bodies[0];
    const air = atmosphere.skyState(sun);
    drawSky(context, camera, air);
    drawHorizon(camera, air.daylight);

    const guideOpacity = atmosphere.constellationOpacity(sun.altitude);
    const needsLines = guideOpacity > 0 && (linesInput.checked || constellationsInput.checked);
    const directions = new Map();
    const visibleStars = [];
    if (sun.altitude < -1.25) {
      const { before, after, fraction } = positionsAt(milliseconds, observer);
      for (let index = 0; index < allStars.length; index += 1) {
        const star = allStars[index];
        const opacity = air.dark ? 1 : atmosphere.starOpacity(sun.altitude, star.magnitude);
        const isEndpoint = needsLines && endpoint[index];
        if (!isEndpoint && opacity <= 0) continue;
        const offset = index * 3;
        const x = before[offset] + (after[offset] - before[offset]) * fraction;
        const y = before[offset + 1] + (after[offset + 1] - before[offset + 1]) * fraction;
        const z = before[offset + 2] + (after[offset + 2] - before[offset + 2]) * fraction;
        if (isEndpoint) directions.set(star.id, { ...view.toCamera(x, y, z, camera), up: z });
        if (index < stars.length && z >= 0 && opacity > 0.004) {
          const point = view.point(x, y, z, camera);
          if (point) visibleStars.push({ star, point, opacity });
        }
      }
    }

    const constellationLabels = [];
    if (needsLines) {
      const vectorFor = (id) => directions.get(id);
      context.beginPath();
      for (const constellation of constellations) {
        const result = guides.projectConstellation(constellation, vectorFor, camera);
        if (linesInput.checked) {
          for (const [from, to] of result.segments) {
            context.moveTo(from.x, from.y);
            context.lineTo(to.x, to.y);
          }
        }
        if (constellationsInput.checked && result.label) {
          constellationLabels.push({ text: constellation.name, point: result.label,
            opacity: guideOpacity, length: result.length });
        }
      }
      if (linesInput.checked) {
        context.globalAlpha = guideOpacity;
        context.strokeStyle = "rgba(115, 172, 222, 0.62)";
        context.lineWidth = 1;
        context.stroke();
      }
      context.globalAlpha = 1;
    }

    const starLabels = [];
    for (const { star, point, opacity } of visibleStars) {
      if (!air.dark) context.globalAlpha = opacity;
      drawStar(star, point.x, point.y);
      if (starsInput.checked && star.label) starLabels.push({ text: star.label, point, opacity });
    }
    context.globalAlpha = 1;
    const bodyLabels = drawBodies(bodies, camera, air);
    if (starLabels.length || constellationLabels.length || bodyLabels.length) {
      const taken = occupied.slice();
      drawLabels(bodyLabels, width, height, taken, "body");
      drawLabels(starLabels.reverse(), width, height, taken, "star");
      drawLabels(constellationLabels.sort((a, b) => b.length - a.length), width, height, taken, "constellation");
    }

    const second = Math.floor(milliseconds / 1000);
    if (second !== lastClockSecond) {
      const local = observation.clockParts(milliseconds, city.timeZone);
      clock.dateTime = new Date(second * 1000).toISOString();
      clockDate.textContent = local.date;
      clockMinutes.textContent = local.time.slice(0, 5);
      clockSeconds.textContent = local.time.slice(5);
      timezone.textContent = local.timeZone;
      lastClockSecond = second;
    }
    if (visibleStars.length !== lastStarCount) {
      starCount.textContent = `視野内の恒星 ${numberFormat.format(visibleStars.length)} 個`;
      lastStarCount = visibleStars.length;
    }
  }

  function updatePlayButton() {
    const paused = runningSince === null;
    playLabel.textContent = paused ? "再生" : "一時停止";
    playIcon.classList.toggle("is-paused", paused);
  }

  function showNotice(message, isError = false, playback = false) {
    notice.textContent = message;
    notice.dataset.error = String(isError);
    notice.dataset.playback = String(playback);
    notice.hidden = !message;
    geometry = null;
  }

  function advanceTurn(now) {
    if (!turn) return;
    const progress = Math.min(1, Math.max(0, (now - turn.started) / 280));
    orientation = view.interpolate(turn.from, turn.to, 1 - (1 - progress) ** 3);
    if (progress === 1) turn = null;
  }

  function refresh(now = performance.now()) {
    dirty = false;
    try {
      const instant = timeAt(now);
      advanceTurn(now);
      draw(instant);
      lastDraw = now;
      if (runningSince !== null && instant === endTime) {
        pause(now);
        showNotice("表示できる最終日時に達したため、一時停止しました。", false, true);
      }
    } catch (failure) {
      pause(now);
      showError("星空の計算または描画に失敗しました。ページを開き直してください。");
      console.error(failure);
    }
  }

  function schedule() {
    if (!failed && nextFrame === null) nextFrame = requestAnimationFrame(animate);
  }

  function requestDraw() {
    dirty = true;
    schedule();
  }

  function animate(now) {
    nextFrame = null;
    const active = dirty || runningSince !== null || turn !== null;
    const mobile = compactInput.matches || (geometry?.width ?? 0) < 540;
    const interval = 1000 / (mobile ? 30 : 60);
    if (active && now - lastDraw >= interval - 1.5) refresh(now);
    if (dirty || runningSince !== null || turn !== null) schedule();
  }

  function start() {
    if (simulatedTime === endTime) {
      showNotice("別の日時を指定するか、日時をリセットしてください。", false, true);
      return;
    }
    runningSince = performance.now();
    updatePlayButton();
    refresh(runningSince);
    if (runningSince !== null) schedule();
  }

  function pause(now = performance.now()) {
    simulatedTime = timeAt(now);
    runningSince = null;
    followClock = false;
    updatePlayButton();
  }

  function updateLocation() {
    location.textContent = city.name;
    immersiveLocation.textContent = city.name;
    coordinates.textContent = `北緯 ${city.latitude.toFixed(4)}° / 東経 ${city.longitude.toFixed(4)}°`;
    canvas.setAttribute("aria-label", `${city.name}の星空。ドラッグで方角と仰角を変更できます。`);
    lastClockSecond = NaN;
    geometry = null;
  }

  function setFields(date, time) {
    dateInput.value = appliedDate = date;
    timeInput.value = time;
    appliedTime = normalizeTime(time);
  }

  function setSpeed(value) {
    speed = value;
    speedInput.value = String(value);
  }

  function normalizeTime(value) {
    return value.length === 5 ? value + ":00" : value;
  }

  function turnTowards(azimuth) {
    const now = performance.now();
    advanceTurn(now);
    const previousAzimuth = turn?.to.azimuth ?? orientation.azimuth;
    const target = view.orientation(azimuth, view.initial.altitude);
    if (reducedMotion.matches) {
      orientation = target;
      turn = null;
    } else {
      turn = { from: orientation, to: target, started: now };
    }
    requestDraw();
    if (previousAzimuth !== target.azimuth) record("direction_change");
  }

  function moveView(dx, dy) {
    advanceTurn(performance.now());
    turn = null;
    const currentGeometry = geometry ?? measurePlot();
    if (!currentGeometry) return;
    orientation = view.drag(orientation, dx, dy, currentGeometry.focal);
    requestDraw();
  }

  function endDrag(event) {
    if (pointer?.id !== event.pointerId) return;
    pointer = null;
    canvas.classList.remove("is-dragging");
  }

  function resize() {
    geometry = null;
    requestDraw();
  }

  function setImmersive(enabled) {
    const entering = enabled && !immersive;
    immersive = enabled;
    document.body.classList.toggle("is-immersive", enabled);
    modeButton.setAttribute("aria-pressed", String(enabled));
    modeLabel.textContent = enabled ? "通常に戻る" : "没入モード";
    resize();
    if (entering) record("immersive_mode_enter");
  }

  async function toggleImmersive() {
    setImmersive(!immersive);
    try {
      if (immersive && document.fullscreenEnabled && layout.requestFullscreen) {
        await layout.requestFullscreen();
        if (!immersive && document.fullscreenElement === layout) await document.exitFullscreen();
      } else if (!immersive && document.fullscreenElement === layout) {
        await document.exitFullscreen();
      }
    } catch {
      // The same controls fill the browser viewport if native fullscreen is unavailable.
    }
  }

  document.addEventListener("fullscreenchange", () => {
    const native = document.fullscreenElement === layout;
    if (nativeFullscreen && !native && immersive) setImmersive(false);
    nativeFullscreen = native;
    resize();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && immersive) toggleImmersive();
  });

  modeButton.addEventListener("click", toggleImmersive);
  for (const { button, azimuth } of shortcuts) {
    button.addEventListener("click", () => turnTowards(azimuth));
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (failed || pointer || event.button !== 0) return;
    moveView(0, 0);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("is-dragging");
  });
  canvas.addEventListener("pointermove", (event) => {
    if (pointer?.id !== event.pointerId) return;
    moveView(event.clientX - pointer.x, event.clientY - pointer.y);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(eventName, endDrag);
  }
  canvas.addEventListener("keydown", (event) => {
    const shift = { ArrowLeft: [26, 0], ArrowRight: [-26, 0], ArrowUp: [0, 26], ArrowDown: [0, -26] }[event.key];
    if (!shift || failed) return;
    event.preventDefault();
    moveView(...shift);
  });

  playButton.addEventListener("click", () => {
    if (runningSince === null) {
      start();
    } else {
      pause();
      refresh();
    }
  });

  resetButton.addEventListener("click", () => {
    pause();
    simulatedTime = openingTime;
    setFields(openingDate, observation.initial.time);
    showNotice("");
    refresh();
  });

  speedInput.addEventListener("change", () => {
    const newSpeed = Number(speedInput.value);
    if (!observation.speeds.includes(newSpeed) || speed === newSpeed) return;
    const now = performance.now();
    simulatedTime = timeAt(now);
    if (runningSince !== null) runningSince = now;
    followClock = false;
    setSpeed(newSpeed);
    refresh(now);
    record("speed_change");
  });

  nowButton.addEventListener("click", () => {
    simulatedTime = Date.now();
    const { date, time } = observation.fieldValues(simulatedTime, city.timeZone);
    setFields(date, time);
    setSpeed(1);
    showNotice("");
    followClock = true;
    start();
    record("now_sky_select");
  });

  tonightButton.addEventListener("click", () => {
    const { date } = observation.fieldValues(Date.now(), city.timeZone);
    const result = observation.parseLocal(date, observation.initial.time, city.timeZone);
    if (result.error) {
      showNotice(result.error, true);
      return;
    }
    const now = performance.now();
    followClock = false;
    simulatedTime = result.instant;
    if (runningSince !== null) runningSince = now;
    setFields(date, observation.initial.time);
    setSpeed(observation.initial.speed);
    showNotice("");
    refresh(now);
    record("tonight_sky_select");
  });

  function updateObservation() {
    if (!Object.hasOwn(observation.cities, cityInput.value)) return;
    const chosenCity = observation.cities[cityInput.value];
    const changedDate = appliedDate !== dateInput.value;
    const changedTime = appliedTime !== normalizeTime(timeInput.value);
    const changedLocation = city !== chosenCity;
    const invalid = dateInput.validity?.badInput || timeInput.validity?.badInput;
    if (!changedDate && !changedTime && !changedLocation && !invalid) {
      if (notice.dataset.error === "true") showNotice("");
      return;
    }
    const result = observation.parseLocal(dateInput.value, timeInput.value, chosenCity.timeZone);
    if (result.error || invalid) {
      showNotice(result.error || "日付と時刻を入力してください。", true);
      return;
    }
    const now = performance.now();
    if (changedDate || changedTime || city.timeZone !== chosenCity.timeZone) {
      followClock = false;
      simulatedTime = result.instant;
      if (runningSince !== null) runningSince = now;
    }
    appliedDate = dateInput.value;
    appliedTime = normalizeTime(timeInput.value);
    if (changedLocation) {
      city = chosenCity;
      observer = sky.createObserver(city.latitude, city.longitude);
      endTime = observation.parseLocal(observation.bounds.last, "23:59:59", city.timeZone).instant + 999;
      updateLocation();
    }
    showNotice("");
    refresh(now);
    if (changedDate) record("date_change");
    if (changedTime) record("time_change");
    if (changedLocation) record("location_change");
  }

  for (const field of [cityInput, dateInput, timeInput]) field.addEventListener("change", updateObservation);

  function syncAfterReturn() {
    if (followClock && !document.hidden) requestDraw();
  }

  document.addEventListener("visibilitychange", syncAfterReturn);
  window.addEventListener("pageshow", syncAfterReturn);

  for (const input of [linesInput, constellationsInput, starsInput, bodiesInput]) {
    let checked = input.checked;
    input.addEventListener("change", () => {
      if (checked === input.checked) return;
      checked = input.checked;
      refresh();
      record("guide_toggle");
    });
  }
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(resize);
    observer.observe(plot);
    observer.observe(element("command-deck"));
  }
  window.addEventListener("resize", resize);
  setFields(openingDate, observation.initial.time);
  setSpeed(observation.initial.speed);
  updateLocation();
  for (const control of controls) control.disabled = false;
  start();
})();
