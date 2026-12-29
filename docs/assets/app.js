"use strict";

(() => {
  const sky = globalThis.NightSky;
  const observation = globalThis.Observation;
  const labels = globalThis.HoshizoraJapanese;
  const guides = globalThis.SkyGuides;
  const view = globalThis.SkyView;
  const frames = globalThis.SkyFrames;
  const solar = globalThis.SolarSystem;
  const conditions = globalThis.SkyConditions;
  const atmosphere = globalThis.Atmosphere;
  const terrain = globalThis.SkyTerrain;
  const meteors = globalThis.HoshizoraMeteors;
  const guideData = globalThis.SKY_GUIDE_DATA;
  const explore = globalThis.SkyExplore;
  const record = globalThis.HoshizoraAnalytics?.record ?? (() => {});
  const element = (id) => document.getElementById(id);
  const layout = element("layout");
  const plot = element("plot");
  const clockLocation = element("clock-location");
  const viewDirection = element("view-direction");
  const viewBearing = element("view-bearing");
  const viewAltitude = element("view-altitude");
  const belowNotice = element("below-horizon");
  const directionControls = element("direction-controls");
  const shortcuts = ["north", "east", "south", "west"].map((direction) => element(`look-${direction}`));
  const canvas = element("sky");
  const error = element("sky-error");
  const playButton = element("toggle-play");
  const holdButton = element("sky-hold");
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
  const regionInput = element("region");
  const locationInput = element("city");
  const dateInput = element("date");
  const timeInput = element("local-time");
  const notice = element("observation-notice");
  const skyNotice = element("sky-notice");
  const location = element("location");
  const coordinates = element("coordinates");
  const linesInput = element("show-lines");
  const constellationsInput = element("show-constellations");
  const starsInput = element("show-stars");
  const polesInput = element("show-poles");
  const radiantsInput = element("show-radiants");
  const bodiesInput = element("show-bodies");
  const controls = [playButton, holdButton, resetButton, nowButton, tonightButton, speedInput, ...shortcuts,
    element("observation-fields"), element("guide-fields")];

  let failed = false;
  if (!globalThis.Astronomy || !sky || !observation || !labels || !view || !frames || !guides || !guideData || !solar || !conditions || !atmosphere || !terrain || !globalThis.ObservationPanel ||
      !globalThis.SkyHold || !explore || !globalThis.ExploreStars ||
      !Array.isArray(globalThis.HYG_STARS) || !globalThis.HYG_STARS.length) {
    showError(labels?.missingData ?? "ZIP全体を展開したフォルダから開いてください。");
    return;
  }
  const context = canvas.getContext("2d");
  if (!context) {
    showError(labels.noCanvas);
    return;
  }

  const compactInput = window.matchMedia("(pointer: coarse)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const numberFormat = new Intl.NumberFormat("ja-JP");
  const labelWidths = { regular: new Map(), constellation: new Map(), galaxy: new Map() };
  const overlays = layout.querySelectorAll(".clock, .view-title, .below-horizon, .trip-caption, .view-controls, .controls, #observation-panel, #target-guide");
  const angleUnits = Math.PI / 180;
  const opaqueGround = Math.sin(terrain.band.opaque * angleUnits);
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
      detailLabel: globalThis.ExploreStars[star.id],
    };
  }).sort((a, b) => b.magnitude - a.magnitude);
  const galaxies = new Map(explore.galaxies.map(item => [item.id, item]));
  const galaxyStars = explore.galaxies.map(item => sky.prepareStar([item.id, item.ra * angleUnits,
    item.dec * angleUnits, 0, 0, null, item.magnitude, null, item.name]));
  const allStars = [...stars, ...guideData.extraStars.map(sky.prepareStar), ...galaxyStars];
  const starsById = new Map(allStars.map((star) => [star.id, star]));
  const { constellations, endpointIds } = guides.compile(guideData, starsById);
  const endpoint = allStars.map(({ id }) => endpointIds.has(id));
  const positionIndex = new Map();
  for (const [index, star] of allStars.entries()) {
    if (star.label || star.detailLabel || endpoint[index] || galaxies.has(star.id)) positionIndex.set(star.id, index * 3);
  }
  const positionsAt = frames.create(allStars);
  const bodiesAt = solar.create();
  const cometSky = globalThis.SkyComets?.create();
  const classifyDay = conditions.createDayClassifier();
  const stateLabel = element("sky-state");
  const tripCaption = element("trip-caption");
  const meteorStatus = element("meteor-status");
  const meteorActivity = element("meteor-activity");
  const meteorShow = meteors && globalThis.HoshizoraMeteorCatalog ? meteors.create(globalThis.Astronomy) : null;
  let lastMeteorStatus = "";
  let lastMeteorScene;
  const drawMoonlight = atmosphere.createMoonPainter(document.createElement("canvas"));
  const drawSky = atmosphere.createPainter(document.createElement("canvas"));
  const drawTerrain = terrain.createPainter(document.createElement("canvas"), document.createElement("canvas"));
  let place = observation.readLocation();
  let orientation = place.kind === "pole"
    ? view.orientation(view.polarBearing(0, place.latitude), view.initial.altitude) : view.initial;
  let turn = null;
  let pointer = null;
  let fov = view.field.wide;
  const touches = new Map();
  let pinchDistance = 0, pinching = false;
  let geometry = null;
  let lastClockSecond = NaN, clockYear;
  let lastStarCount = -1;
  let lastAzimuth = NaN;
  let lastAltitude = NaN;
  let observer = sky.createObserver(place.latitude, place.longitude);
  const openedAt = Number.isFinite(performance.timeOrigin) ? performance.timeOrigin : Date.now();
  let timeRange = boundsFor(place);
  const opening = openingObservation();
  let simulatedTime = opening.instant;
  let appliedDate;
  let appliedTime;
  let speed = observation.initial.speed;
  let runningSince = null;
  let followClock = false;
  const meteorReview = document.querySelector?.("#meteor-case");
  const meteorReviewStatus = meteorReview ? element("meteor-review-status") : null;
  let holdMeteorPeak = false;

  function setMeteorPeakHold(enabled) {
    holdMeteorPeak = enabled;
    if (meteorReviewStatus) meteorReviewStatus.hidden = !enabled;
  }
  let nextFrame = null;
  let lastDraw = -Infinity;
  let dirty = false;

  let previewInstant = null, trackedTarget;
  let eventTravel, activeTrip;
  const panel = globalThis.ObservationPanel.create({
    redraw: resize,
    openCategory(category, explicit) {
      if (category !== "travel-controls") return;
      eventTravel ??= globalThis.EventTravel.create({
        current: () => ({ site: place, instant: timeAt(performance.now()) }),
        travel: visitEvent,
        record,
      });
      eventTravel.open(explicit);
    },
    previewTime(instant) {
      previewInstant = instant;
      requestDraw();
    },
    commitTime(instant) {
      previewInstant = null;
      if (Math.floor(timeAt(performance.now()) / 60000) === Math.floor(instant / 60000)) {
        requestDraw();
        return;
      }
      const { date, time } = observation.fieldValues(instant, place.timeZone);
      applyDateTime(instant, date, time);
      record("time_change");
    },
  });

  function showError(message) {
    failed = true;
    error.hidden = false;
    error.textContent = message;
    starCount.textContent = "星空を表示できません";
    for (const control of controls) control.disabled = true;
  }

  function timeAt(tick) {
    if (followClock) return Math.min(timeRange.last, Math.max(timeRange.first, Date.now()));
    const elapsed = runningSince === null || holdMeteorPeak ? 0 : Math.max(0, tick - runningSince);
    return Math.min(timeRange.last, simulatedTime + elapsed * speed);
  }

  const holdAngle = element("sky-hold-angle");
  const holdStatus = element("sky-hold-status");
  let holdSource, noticeTimer;
  const hold = globalThis.SkyHold.create({
    view, redraw: requestDraw,
    reducedMotion: () => reducedMotion.matches,
    status(state, text, source) {
      holdSource = source;
      const tracking = state === "on";
      holdButton.setAttribute("aria-pressed", String(tracking));
      holdButton.setAttribute("aria-label", tracking ? "端末追従を停止" : "端末の方角で見回す");
      holdButton.setAttribute("aria-describedby", tracking ? "sky-hold-angle" : "sky-hold-status");
      holdButton.title = tracking ? "端末の方位は磁気や端末の精度により実際の空とずれる場合があります。" : "端末の方角で見回す";
      directionControls.hidden = tracking;
      holdAngle.hidden = !tracking;
      if (!tracking) holdAngle.textContent = "";
      if (noticeTimer !== undefined) clearTimeout(noticeTimer);
      holdStatus.textContent = text;
      holdStatus.hidden = !text;
      if (state === "off" && text) {
        noticeTimer = setTimeout(() => {
          noticeTimer = undefined;
          holdStatus.hidden = true;
          resize();
        }, 4800);
      }
      lastAzimuth = NaN;
      resize();
    },
  });
  holdButton.addEventListener("click", () => {
    if (failed) return;
    turn = null;
    void hold.toggle();
  });

  let findTargets;
  const query = element("sky-query");
  const results = element("sky-results");
  const queryClear = element("sky-query-clear");
  const queryStatus = element("sky-query-status");
  const targetGuide = element("target-guide");
  const targetDescription = element("target-description");
  let matches = [], composing = false;

  function targetPosition(target, milliseconds, bodies) {
    const body = target.body && bodies.find(item => item.key === target.body);
    if (body) return { vector: body.vector, ...sky.horizontalCoordinates(body.vector), body };
    const { before, after, fraction } = positionsAt(milliseconds, observer);
    function starVector(id) {
      const index = positionIndex.get(id);
      const interpolate = offset => before[index + offset] + (after[index + offset] - before[index + offset]) * fraction;
      return { x: interpolate(0), y: interpolate(1), z: interpolate(2) };
    }
    const vector = target.constellation
      ? explore.representativeDirection(Array.from(target.constellation.members, starVector))
      : starVector(target.starId);
    return { vector, ...sky.horizontalCoordinates(vector) };
  }

  function clearTarget() {
    trackedTarget = null;
    targetGuide.hidden = true;
    resize();
  }

  function selectTarget(target) {
    hold.stop("手動に切り替え、検索先を表示します。");
    const now = performance.now();
    const instant = timeAt(now);
    const { azimuth, altitude } = targetPosition(target, instant, bodiesAt(instant, observer));
    trackedTarget = target;
    targetDescription.textContent = target.label;
    targetGuide.hidden = false;
    const aim = view.orientation(azimuth, altitude);
    if (reducedMotion.matches) {
      orientation = aim;
      turn = null;
    } else {
      turn = { from: orientation, to: aim, started: now };
    }
    panel.setOpen(false);
    resize();
  }

  function showMatches() {
    queryClear.hidden = !query.value;
    const hasQuery = Boolean(query.value.trim());
    if (hasQuery) {
      findTargets ??= explore.index(stars, guideData.starNames, globalThis.ExploreStars, labels.bodies, constellations);
      matches = findTargets(query.value);
    } else {
      matches = [];
    }
    results.replaceChildren(...matches.map(target => {
      const item = document.createElement("li");
      const choose = document.createElement("button");
      choose.type = "button";
      choose.textContent = target.label + "（" + target.kind + "）";
      choose.addEventListener("click", () => selectTarget(target));
      item.append(choose);
      return item;
    }));
    queryStatus.dataset.state = !hasQuery ? "empty" : matches.length ? "found" : "none";
    const message = !hasQuery ? "天体や星座の名前を入力してください。" : !matches.length
      ? "0件。候補が見つかりません。別名や短い名前で検索してください。"
      : `候補 ${matches.length}件。案内する対象を選べます。`;
    if (queryStatus.textContent !== message) queryStatus.textContent = message;
  }

  function submitQuery() {
    if (composing) return;
    showMatches();
    if (matches.length === 1) selectTarget(matches[0]);
  }
  query.addEventListener("compositionstart", () => { composing = true; });
  query.addEventListener("compositionend", () => {
    composing = false;
    showMatches();
  });
  query.addEventListener("input", event => {
    queryClear.hidden = !query.value;
    if (!composing && !event.isComposing) showMatches();
  });
  query.addEventListener("search", () => {
    if (!composing) showMatches();
  });
  query.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.isComposing || composing || event.keyCode === 229) return;
    event.preventDefault();
    submitQuery();
  });
  element("sky-query-submit").addEventListener("click", submitQuery);
  queryClear.addEventListener("click", () => {
    query.value = "";
    showMatches();
    clearTarget();
    query.focus();
  });
  element("target-clear").addEventListener("click", () => {
    clearTarget();
    canvas.focus({ preventScroll: true });
  });

  function galaxyLight(position, sun, light) {
    const { altitude, vector: { x, y, z } } = position;
    return explore.galaxyOpacity(altitude, sun.altitude, light?.sample(x, y, z) ?? 0);
  }

  function guideTarget(milliseconds, bodies, camera, light) {
    if (!trackedTarget) return;
    const target = trackedTarget;
    const position = targetPosition(target, milliseconds, bodies);
    const { azimuth, altitude, vector, body } = position;
    const sun = bodies[0];
    const galaxy = galaxies.get(target.starId);
    const magnitude = starsById.get(target.starId)?.magnitude;
    const moonGlow = light?.sample(vector.x, vector.y, vector.z) ?? 0;
    const aboveTerrain = altitude >= terrain.ridgeAltitude(azimuth * angleUnits);
    let note = "";
    if (altitude < 0) note = "地平線下・実際には観測できません";
    else if (!aboveTerrain) note = "地平線付近・山並みに隠れる方向";
    else if (target.constellation) {
      if (sun.altitude > -12) note = "空が明るく星座を見つけにくい";
      else if (moonGlow > .5) note = "月明かりで見つけにくい星があります";
    } else if (galaxy) {
      if (galaxyLight(position, sun, light) < .25) note = sun.altitude > -15 ? "空が明るく見つけにくい" : moonGlow > .4 ? "月明かりで見つけにくい" : "高度が低く見つけにくい";
    } else if (target.body !== "Sun") {
      const visible = body ? (
        target.body === "Moon" ? atmosphere.moonOpacity(sun.altitude, body) : atmosphere.planetOpacity(sun.altitude, body)
      ) : atmosphere.litStarOpacity(atmosphere.starOpacity(sun.altitude, magnitude), magnitude, moonGlow);
      if (visible < .10) note = sun.altitude >= -12 ? "空が明るく見つけにくい"
        : moonGlow > .35 && !body ? "月明かりで見つけにくい" : "明るさや太陽との角距離により見つけにくい";
    }
    const { x, y, z } = vector;
    const inView = view.point(x, y, z, camera, altitude < 0 ? -1 : 1);
    const difference = view.wrap(azimuth - orientation.azimuth + 180) - 180;
    const elevation = Math.round(altitude - orientation.altitude);
    const movement = [
      Math.abs(difference) >= 1 ? (difference < 0 ? "左 " : "右 ") + Math.round(Math.abs(difference)) + "°" : "",
      elevation ? (elevation < 0 ? "下 " : "上 ") + Math.abs(elevation) + "°" : "",
    ].filter(Boolean).join("・");
    const bearing = place.kind === "pole" ? labels.polarLabel(view.polarBearing(azimuth, place.latitude))
      : "方位 " + view.wrap(Math.round(azimuth)) + "°";
    if (inView && !target.constellation) {
      const geometry = body?.angularRadius ? solar.discGeometry(body, camera) : null;
      const extent = geometry ? geometry.radius * geometry.stretch
        : galaxy ? explore.galaxyRadius(camera, galaxy) : 0;
      const radius = Math.max(9, extent + 5);
      explore.paintTargetRing(context, inView, radius, Boolean(note));
    } else if (!target.constellation) {
      explore.paintTargetArrow(context, camera, vector, difference, altitude - orientation.altitude, Boolean(note));
    }
    const details = [target.label + (target.constellation ? "（代表方向）" : ""), bearing + " / 高度 " + Math.round(altitude) + "°",
      !inView ? "画面外" : "", (hold.active() || !inView) ? movement : "", note,
      note && !target.constellation ? (inView ? "照準は位置の目印" : "矢印は位置の目印") : ""].filter(Boolean).join(" · ");
    if (targetDescription.textContent !== details) targetDescription.textContent = details;
  }

  function drawHorizon(camera, y, ridgeTop) {
    const { width, height } = camera;
    if (y < 0 || y >= height) return;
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
    for (let degrees = 0; degrees < 360; degrees += 30) {
      const angle = degrees * angleUnits;
      const position = view.point(Math.cos(angle), -Math.sin(angle), 0, camera);
      const polar = place.kind === "pole";
      const margin = polar ? 28 : 13;
      if (!position || position.x < margin || position.x > width - margin) continue;
      const cardinal = degrees % 90 === 0;

      if (cardinal || width >= 600) {
        const longitude = polar ? view.polarBearing(degrees, place.latitude) : degrees;
        const text = polar ? labels.polarLabel(longitude) : cardinal ? labels.cardinals[degrees / 90] : `${degrees}°`;
        const labelY = (ridgeTop?.(position.x - margin, position.x + margin) ?? y) - 10;
        if (labelY >= 6) context.fillText(text, position.x, labelY);
      }
    }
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

  function drawLabels(items, width, height, occupied, kind, top = 0) {
    if (!items.length) return;
    const isConstellation = kind === "constellation";
    const isGalaxy = kind === "galaxy";
    context.font = isConstellation ? "600 12px system-ui, sans-serif" : isGalaxy
      ? "600 13px system-ui, sans-serif" : "12px system-ui, sans-serif";
    const widths = isConstellation ? labelWidths.constellation : isGalaxy ? labelWidths.galaxy : labelWidths.regular;
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.lineWidth = 3;
    context.lineJoin = "round";
    context.strokeStyle = "#091528";
    context.fillStyle = isConstellation ? "#91cff2" : kind === "pole" ? "#94e4d4" : (kind === "body" || isGalaxy) ? "#fff0c8" : "#e0ebfc";
    for (const { text, point, opacity } of items) {
      let textWidth = widths.get(text);
      if (textWidth === undefined) {
        textWidth = context.measureText(text).width;
        widths.set(text, textWidth);
      }
      const position = guides.placeLabel(point, textWidth, width, height, occupied, isConstellation, top);
      if (!position) continue;
      context.globalAlpha = opacity;
      context.strokeText(text, position.x, position.y);
      context.fillText(text, position.x, position.y);
    }
    context.globalAlpha = 1;
  }

  function drawPoles(camera, occupied, polaris, side, top, bottom) {
    if (!polesInput.checked) return;
    const poles = view.celestialPoles(place.latitude, camera, side);
    const names = [];
    for (const { key, point } of poles) {
      const { x, y } = point;
      const close = polaris && Math.hypot(polaris.x - x, polaris.y - y) < 9;
      // Leave the centre open near Polaris. Stars are drawn on top.
      const gap = close ? 2 : 0;
      const arm = close ? 5 : 4;
      context.beginPath();
      for (const dx of [-1, 1]) {
        for (const dy of [-1, 1]) {
          context.moveTo(x + gap * dx, y + gap * dy);
          context.lineTo(x + arm * dx, y + arm * dy);
        }
      }
      context.strokeStyle = "rgba(4,20,39,.8)";
      context.lineWidth = 3;
      context.stroke();
      context.strokeStyle = "#94e4d4";
      context.lineWidth = 1.2;
      context.stroke();
      occupied.push({ x: x - arm, y: y - arm, width: 2 * arm, height: 2 * arm });
      if (close) occupied.push({ x: polaris.x - 3, y: polaris.y - 3, width: 6, height: 6 });
      names.push({ text: labels.poles[key], point, opacity: 1 });
    }
    drawLabels(names, camera.width, bottom, occupied, "pole", top);
  }

  function drawRadiants(active, camera, occupied) {
    if (!radiantsInput.checked) return;
    const markers = [];
    for (const { shower, radiant } of active) {
      if (radiant.z <= 0) continue;
      const point = view.point(radiant.x, radiant.y, radiant.z, camera);
      if (!point) continue;
      const { x, y } = point;
      context.strokeStyle = "#f0cea1";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x, y - 4);
      context.lineTo(x + 4, y);
      context.lineTo(x, y + 4);
      context.lineTo(x - 4, y);
      context.closePath();
      context.stroke();
      occupied.push({ x: x - 4, y: y - 4, width: 8, height: 8 });
      markers.push({ text: shower.name + "流星群", point, opacity: 1 });
    }
    drawLabels(markers, camera.width, camera.height, occupied, "radiant");
  }

  function updateMeteorStatus(active) {
    if (active === lastMeteorScene) return;
    lastMeteorScene = active;
    const signature = active.map(({ shower, nearPeak, special }) =>
      shower.showerId + (nearPeak ? ":peak" : "") + (special ? ":special" : "")).join("/");
    if (signature === lastMeteorStatus) return;
    lastMeteorStatus = signature;
    meteorStatus.textContent = active.length
      ? active.map(({ shower, nearPeak, special }) =>
        (special ? "2001年しし座流星嵐" : shower.name) + (nearPeak ? "（極大付近）" : "")).join("・")
      : "流星群と出典";
    meteorActivity.hidden = !active.length;
    meteorActivity.replaceChildren(...active.map(({ shower, special }) => {
      const item = document.createElement("li");
      const dates = [shower.startDate, shower.endDate].map(date =>
        date.split("-").map(Number).join("月") + "日").join("〜");
      item.textContent = special
        ? "2001年しし座流星嵐。日本では1時間に1,000個を超える観測報告。主極大は11月19日3時25分ごろ（日本時間）。"
        : `${shower.name}（${dates}ごろ、標準ZHR ${shower.zhr}、速度 ${shower.speedKmS} km/s）。${shower.features}`;
      return item;
    }));
  }

  const review = document.querySelector?.("#disc-review");
  function drawDisc(body, point, camera, opacity, daylight) {
    const { radius, stretch, rotation } = solar.discGeometry(body, camera);
    context.save();
    context.translate(point.x, point.y);
    context.rotate(rotation);
    context.scale(stretch, 1);
    context.globalAlpha = opacity;
    if (body.key === "Sun") {
      const reach = radius * 6.5;
      const glow = context.createRadialGradient(0, 0, radius * 0.6, 0, 0, reach);
      glow.addColorStop(0, "rgba(255, 236, 187, 0.86)");
      glow.addColorStop(0.22, "rgba(255, 214, 153, 0.34)");
      glow.addColorStop(0.57, "rgba(255, 204, 144, 0.12)");
      glow.addColorStop(1, "rgba(255, 218, 166, 0)");
      context.fillStyle = glow;
      context.fillRect(-reach, -reach, 2 * reach, 2 * reach);
      context.beginPath();
      context.arc(0, 0, radius, 0, 2 * Math.PI);
      context.fillStyle = "#fff9df";
      context.fill();
    } else {
      context.fillStyle = daylight > 0.4 ? "#eaf1e8" : "#f4eddb";
      const angle = solar.lightAngle(body, camera) - rotation;
      solar.litDisc(context, 0, 0, radius, body.illuminated,
        Math.atan2(Math.sin(angle), Math.cos(angle) / stretch));
    }
    context.restore();
    return radius * stretch;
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

  function bodyLabelOpacity(opacity, altitude) {
    return Math.min(1, opacity / 0.18) * Math.min(1, altitude / 3) * (0.58 + 0.42 * opacity);
  }

  function drawBodies(bodies, camera, daylight, side) {
    const names = [];
    const sunAltitude = bodies[0].altitude;
    for (const body of bodies) {
      const altitude = side * body.altitude;
      if (altitude <= 0) continue;
      const { x, y, z } = body.vector;
      const point = view.point(x, y, z, camera, side);
      if (!point) continue;
      const opacity = side === -1 ? 0.86
        : body.key === "Sun" ? Math.min(1, body.altitude / 0.35)
          : body.key === "Moon" ? atmosphere.moonOpacity(sunAltitude, body)
            : atmosphere.planetOpacity(sunAltitude, body);
      if (opacity < 0.004) continue;
      if (body.angularRadius) point.radius = drawDisc(body, point, camera, opacity, daylight);
      else drawPlanet(body, point, opacity);
      if (bodiesInput.checked) names.push({ text: labels.bodies[body.key], point, opacity: bodyLabelOpacity(opacity, altitude) });
    }
    return names;
  }

  function clipHemisphere(width, top, bottom) {
    context.save();
    context.beginPath();
    context.rect(0, top, width, bottom - top);
    context.clip();
  }

  function traceSegments(segments) {
    for (const [from, to] of segments) {
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
    }
  }

  function drawHemisphere(camera, top, bottom, side, scene) {
    if (top >= bottom) return;
    const { width, height } = camera;
    const { light, air, sun, bodies, comets, activeShowers, directions, stars: visible, occupied, guideOpacity } = scene;
    const below = side === -1;
    const opacity = below ? 0.80 : guideOpacity;
    const clipped = top > 0 || bottom < height;

    const constellationLabels = [];
    const selectedFigure = trackedTarget?.constellation;
    if (opacity > 0 && directions.size) {
      const vectorFor = id => directions.get(id);
      const showGuides = linesInput.checked || constellationsInput.checked;
      context.beginPath();
      if (showGuides) {
        for (const constellation of constellations) {
          if (constellation === selectedFigure) continue;
          const result = guides.projectConstellation(constellation, vectorFor, camera, side);
          if (linesInput.checked) traceSegments(result.segments);
          if (constellationsInput.checked && result.label) {
            constellationLabels.push({ text: constellation.name, point: result.label, opacity, length: result.length });
          }
        }
      }
      if (linesInput.checked) {
        context.globalAlpha = opacity;
        context.strokeStyle = "rgba(115, 172, 222, 0.62)";
        context.lineWidth = 1;
        context.stroke();
      }
      if (selectedFigure) {
        const result = guides.projectConstellation(selectedFigure, vectorFor, camera, side);
        if (result.segments.length) {
          context.beginPath();
          traceSegments(result.segments);
          context.globalAlpha = opacity;
          context.strokeStyle = "#acd7ef";
          context.lineWidth = 1.35;
          context.stroke();
        }
        if (result.label) {
          drawLabels([{ text: selectedFigure.name, point: result.label, opacity }],
            width, bottom, occupied, "constellation", top);
        }
      }
      context.globalAlpha = 1;
    }

    const polaris = visible.find(({ star }) => star.name === "Polaris");
    drawPoles(camera, occupied, polaris?.point, side, top, bottom);
    const starLabels = [];
    if (below) context.globalAlpha = 0.88;
    const variableOpacity = !below && (!air.dark || light);
    for (const { star, point, opacity } of visible) {
      // Positions and lines were already clipped. Only a point's glow may spill across the horizon.
      const extent = star.radius * (star.magnitude < 2.1 ? 4 : 1);
      const edgeGlow = below ? point.y - top < extent : bottom - point.y < extent;
      if (clipped && edgeGlow) clipHemisphere(width, top, bottom);
      if (variableOpacity) context.globalAlpha = opacity;
      drawStar(star, point.x, point.y);
      if (clipped && edgeGlow) context.restore();
      if (starsInput.checked) {
        const text = star.label ?? (camera.fov <= star.detailLabel?.fov ? star.detailLabel.name : null);
        if (text) starLabels.push({ text, point, opacity });
      }
    }
    context.globalAlpha = 1;
    if (clipped) clipHemisphere(width, top, bottom);
    const bodyLabels = drawBodies(bodies, camera, below ? 0 : air.daylight, side);
    const galaxyLabels = [];
    if (!below && scene.galaxies) {
      for (const galaxy of scene.galaxies) {
        const { position } = galaxy;
        const opacity = galaxyLight(position, sun, light);
        const point = explore.paintGalaxy(context, camera, position.vector, opacity, galaxy.record);
        if (point && bodiesInput.checked && camera.fov <= 45) {
          const radius = explore.galaxyRadius(camera, galaxy.record) + 5;
          galaxyLabels.push({ text: galaxy.record.name, point: { ...point, radius },
            opacity: bodyLabelOpacity(opacity, position.altitude) });
        }
      }
    }
    for (const item of comets) {
      if (side * item.vector.z <= 0) continue;
      const label = globalThis.SkyComets.paint(context, item, sun, below ? null : light, camera, side);
      if (label && bodiesInput.checked) {
        const altitude = Math.abs(sky.horizontalCoordinates(item.vector).altitude);
        bodyLabels.push({ text: item.record.name, point: label.point, opacity: bodyLabelOpacity(label.opacity, altitude) });
      }
    }
    if (clipped) context.restore();
    if (!below && sun.altitude < 0) drawRadiants(activeShowers, camera, occupied);
    drawLabels(galaxyLabels, width, bottom, occupied, "galaxy", top);
    drawLabels(bodyLabels, width, bottom, occupied, "body", top);
    drawLabels(starLabels.reverse(), width, bottom, occupied, "star", top);
    drawLabels(constellationLabels.sort((a, b) => b.length - a.length), width, bottom, occupied, "constellation", top);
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
    return { width, height, occupied };
  }

  function updateReadout() {
    const azimuth = view.wrap(Math.round(orientation.azimuth));
    const altitude = Math.round(orientation.altitude);
    const showBelow = orientation.altitude < 0;
    if (belowNotice.hidden === showBelow) {
      belowNotice.hidden = !showBelow;
      geometry = null;
    }
    if (azimuth !== lastAzimuth) {
      if (place.kind === "pole") {
        viewDirection.textContent = labels.polarLabel(view.polarBearing(azimuth, place.latitude));
        viewBearing.hidden = true;
      } else {
        viewDirection.textContent = labels.directions[Math.round(azimuth / 45) % labels.directions.length];
        viewBearing.textContent = `${azimuth}°`;
        viewBearing.hidden = false;
      }
      if (hold.active()) {
        const direction = labels.directions[Math.round(azimuth / 45) % labels.directions.length];
        holdAngle.textContent = `${direction} ${azimuth}° · ${holdSource === "magnetic" ? "磁北基準" : "地球基準"} · ON`;
      }
      shortcuts.forEach((button, index) => button.setAttribute("aria-pressed", String(shortcutAzimuth(index) === azimuth)));
      lastAzimuth = azimuth;
    }
    if (altitude !== lastAltitude) {
      viewAltitude.textContent = altitude === 90 ? labels.zenith : altitude === -90 ? labels.nadir : labels.altitude(altitude);
      lastAltitude = altitude;
    }
  }

  function draw(milliseconds, tick) {
    updateReadout();
    geometry ??= measurePlot();
    if (!geometry) return;
    const { width, height, occupied } = geometry;
    const camera = view.camera(orientation, width, height, fov);
    const bodies = bodiesAt(milliseconds, observer);
    const sun = bodies[0];
    const air = atmosphere.skyState(sun);
    const daily = classifyDay(milliseconds, place, observer);
    const stage = labels.skyStates[conditions.twilight(sun.altitude)];
    const status = daily ? stage + " · " + labels.skyStates[daily] : stage;
    if (stateLabel.textContent !== status) stateLabel.textContent = status;
    const moon = bodies[1];
    const light = moon.altitude > 0 && sun.altitude < 0 ? atmosphere.moonlight(sun.altitude, moon) : null;
    const activeShowers = meteorShow?.skyAt(milliseconds, observer) ?? [];
    updateMeteorStatus(activeShowers);
    const horizon = view.horizon(camera);
    const split = Math.min(height, Math.max(0, horizon));
    const above = split > 0;
    const below = split < height;
    const advancing = runningSince !== null && milliseconds < timeRange.last &&
      (!followClock || milliseconds > timeRange.first);
    if (meteorShow && above && advancing && previewInstant === null && !document.hidden && !reducedMotion.matches) {
      meteorShow.advance(tick, camera, sun, light, activeShowers, speed);
    } else {
      meteorShow?.reset();
    }
    if (above) {
      drawSky(context, camera, air);
      if (light) {
        if (below) {
          context.save();
          context.beginPath();
          context.rect(0, 0, width, split);
          context.clip();
        }
        drawMoonlight(context, camera, light);
        if (below) context.restore();
      }
    }
    if (below) {
      context.fillStyle = terrain.background;
      context.fillRect(0, split, width, height - split);
    }

    const guideOpacity = atmosphere.constellationOpacity(sun.altitude);
    const figuresVisible = below || guideOpacity > 0;
    const needsLines = figuresVisible && (linesInput.checked || constellationsInput.checked);
    const selectedMembers = figuresVisible && !needsLines ? trackedTarget?.constellation?.members : null;
    const directions = new Map();
    const upperStars = [], lowerStars = [];
    if (below || sun.altitude < -1.25) {
      const { before, after, fraction } = positionsAt(milliseconds, observer);
      for (let index = 0; index < allStars.length; index += 1) {
        const offset = index * 3;
        const z = before[offset + 2] + (after[offset + 2] - before[offset + 2]) * fraction;
        const underground = z < 0;
        const inHemisphere = underground ? below : above;
        const star = allStars[index];
        const isEndpoint = needsLines ? endpoint[index] : selectedMembers?.has(star.id);
        if (!inHemisphere && !isEndpoint) continue;
        const opacity = underground ? 0.88 : air.dark ? 1 : atmosphere.starOpacity(sun.altitude, star.magnitude);
        if (!isEndpoint && opacity <= 0.004) continue;
        const x = before[offset] + (after[offset] - before[offset]) * fraction;
        const y = before[offset + 1] + (after[offset + 1] - before[offset + 1]) * fraction;
        if (isEndpoint) directions.set(star.id, { ...view.toCamera(x, y, z, camera), up: z });
        if (!inHemisphere || index >= stars.length || opacity <= 0.004) continue;
        if (underground && z >= opaqueGround) continue;
        const point = view.point(x, y, z, camera, underground ? -1 : 1);
        if (!point) continue;
        const alpha = light && !underground ? atmosphere.litStarOpacity(opacity, star.magnitude, light.sample(x, y, z)) : opacity;
        if (alpha > 0.004) (underground ? lowerStars : upperStars).push({ star, point, opacity: alpha });
      }
    }

    const taken = occupied.slice();
    const comets = (below || sun.altitude < 0) && cometSky ? cometSky(milliseconds, observer) : [];
    const diffuse = above && sun.altitude < -12 ? explore.galaxies.map(record => ({
      record, position: targetPosition({ starId: record.id }, milliseconds, bodies),
    })) : null;
    const scene = { light, air, sun, bodies, comets, activeShowers, directions, occupied: taken, guideOpacity, galaxies: diffuse };
    drawHemisphere(camera, split, height, -1, { ...scene, stars: lowerStars });
    drawHemisphere(camera, 0, split, 1, { ...scene, stars: upperStars });
    if (above) meteorShow?.paint(context, camera, tick);
    const ridgeTop = drawTerrain(context, camera, orientation.azimuth, horizon, canvas.width, canvas.height);
    drawHorizon(camera, horizon, ridgeTop);
    guideTarget(milliseconds, bodies, camera, light);

    if (activeTrip) {
      const { detail, site } = activeTrip;
      const sameTime = place === site && milliseconds >= detail.start && milliseconds <= detail.end;
      const matching = sameTime && (detail.shower
        ? activeShowers.some(shower => shower.shower === detail.shower && Boolean(shower.special) === Boolean(detail.storm))
        : comets.some(item => item.record === detail.comet &&
          globalThis.SkyComets.visibility(item.vector, sun, light, item.magnitude) > 0.015));
      if (tripCaption.hidden === Boolean(matching)) {
        tripCaption.hidden = !matching;
        geometry = null;
      }
    }

    const second = Math.floor(milliseconds / 1000);
    if (second !== lastClockSecond) {
      const local = observation.clockParts(milliseconds, place.timeZone);
      clock.dateTime = new Date(second * 1000).toISOString();
      clockDate.textContent = labels.date(local.parts);
      clockMinutes.textContent = local.time.slice(0, 5);
      clockSeconds.textContent = local.time.slice(5);
      timezone.textContent = local.offset;
      clockYear = Number(local.parts.year);
      lastClockSecond = second;
    }
    if (previewInstant === null) eventTravel?.syncYear(clockYear);
    panel.sync(milliseconds, appliedDate, place, observer, appliedTime);
    const starTotal = upperStars.length + lowerStars.length;
    if (starTotal !== lastStarCount) {
      starCount.textContent = labels.starCount(numberFormat.format(starTotal));
      lastStarCount = starTotal;
    }
  }

  function updatePlayButton() {
    const paused = runningSince === null;
    playLabel.textContent = paused ? labels.play : labels.pause;
    playButton.dataset.playing = String(!paused);
    playIcon.classList.toggle("is-paused", paused);
  }

  function showNotice(message, isError = false, playback = false) {
    notice.textContent = message;
    notice.dataset.error = String(isError);
    notice.dataset.playback = String(playback);
    notice.hidden = !message;
    skyNotice.textContent = message;
    skyNotice.hidden = !message;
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
      const instant = previewInstant ?? timeAt(now);
      advanceTurn(now);
      orientation = hold.advance(now, orientation);
      draw(instant, now);
      lastDraw = now;
      if (previewInstant === null && runningSince !== null && (instant === timeRange.last || (followClock && instant === timeRange.first))) {
        pause(now);
        showNotice(labels.dateLimit, false, true);
      }
    } catch (failure) {
      pause(now);
      hold.stop();
      showError(labels.drawFailed);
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
    const active = dirty || runningSince !== null || turn !== null || hold.moving();
    const mobile = compactInput.matches || (geometry?.width ?? 0) < 540;
    const interval = 1000 / (mobile ? 30 : 60);
    if (active && now - lastDraw >= interval - 1.5) refresh(now);
    if (dirty || runningSince !== null || turn !== null || hold.moving()) schedule();
  }

  function start() {
    if (simulatedTime === timeRange.last) {
      showNotice(labels.requestDate, false, true);
      return;
    }
    runningSince = performance.now();
    updatePlayButton();
    refresh(runningSince);
    if (runningSince !== null) schedule();
  }

  function pause(now = performance.now()) {
    simulatedTime = timeAt(now);
    meteorShow?.reset();
    runningSince = null;
    followClock = false;
    updatePlayButton();
  }

  function boundsFor(site) {
    const { first, last } = observation.bounds;
    return {
      first: observation.parseLocal(first, "00:00:00", site.timeZone).instant,
      last: observation.parseLocal(last, "23:59:59", site.timeZone).instant + 999,
    };
  }

  function openingObservation() {
    const localDate = observation.fieldValues(openedAt, place.timeZone).date;
    const { first, last } = observation.bounds;
    const date = localDate < first ? first : localDate > last ? last : localDate;
    return { date, ...observation.parseLocal(date, observation.initial.time, place.timeZone) };
  }

  function shortcutAzimuth(index) {
    const degrees = index * 90;
    return place.kind === "pole" ? view.polarBearing(degrees, place.latitude) : degrees;
  }

  function option(value, text) {
    const item = document.createElement("option");
    item.value = value;
    item.textContent = text;
    return item;
  }

  function showLocationFields() {
    regionInput.value = place.region;
    const entries = Object.values(observation.locations).filter(({ region }) => region === place.region);
    locationInput.replaceChildren(...entries.map(({ id, nameKey }) => option(id, labels.places[nameKey][0])));
    locationInput.value = place.id;
  }

  function updateLocation() {
    const names = labels.places[place.nameKey];
    const name = names.at(-1);
    const polar = place.kind === "pole";
    location.textContent = name;
    clockLocation.textContent = name;
    coordinates.textContent = labels.coordinates(place);
    canvas.setAttribute("aria-label", labels.skyLabel(name, polar));
    directionControls.setAttribute("aria-label", polar ? labels.polarDirection : labels.skyDirection);
    shortcuts.forEach((button, index) => {
      const degrees = index * 90;
      button.textContent = polar ? labels.polarShortcuts[index] : labels.cardinals[index];
      button.setAttribute("aria-label", labels.selectBearing(polar ? labels.polarLabel(degrees) : labels.cardinals[index]));
    });
    lastClockSecond = NaN;
    lastAzimuth = NaN;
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
    hold.stop("手動に切り替えました。");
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
    hold.stop("手動に切り替えました。");
    advanceTurn(performance.now());
    turn = null;
    const currentGeometry = geometry ?? measurePlot();
    if (!currentGeometry) return;
    orientation = view.drag(orientation, dx, dy, view.focalLength(currentGeometry.width, currentGeometry.height, fov));
    requestDraw();
  }

  const zoomReset = element("zoom-reset");
  function setField(value) {
    const next = view.fieldOfView(value);
    if (failed || !Number.isFinite(next) || next === fov) return;
    fov = next;
    element("fov-value").textContent = Math.round(fov) + "°";
    zoomReset.hidden = fov === view.field.wide;
    resize();
  }
  function zoomBy(factor) {
    const angle = Math.atan(Math.tan(fov * angleUnits / 2) * factor) / angleUnits * 2;
    setField(angle);
  }
  zoomReset.addEventListener("click", () => {
    setField(view.field.wide);
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener("wheel", event => {
    if (failed || !event.deltaY) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 160 : 1;
    zoomBy(Math.exp(Math.max(-160, Math.min(160, event.deltaY * unit)) * .003));
  }, { passive: false });

  function touchPosition(event) {
    touches.set(event.pointerId, [event.clientX, event.clientY]);
    if (touches.size !== 2) return 0;
    const [a, b] = touches.values();
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }

  function endDrag(event) {
    touches.delete(event.pointerId);
    if (!touches.size) pinching = false;
    if (pointer?.id !== event.pointerId) return;
    pointer = null;
    canvas.classList.remove("is-dragging");
  }

  function resize() {
    geometry = null;
    requestDraw();
  }

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (panel.isOpen()) panel.setOpen(false);
    else if (trackedTarget) clearTarget();
  });

  shortcuts.forEach((button, index) => button.addEventListener("click", () => turnTowards(shortcutAzimuth(index))));
  canvas.addEventListener("pointerdown", (event) => {
    if (failed || event.button !== 0) return;
    if (event.pointerType === "touch" && touches.size < 2) {
      pinchDistance = touchPosition(event);
      if (touches.size === 2) {
        pointer = null;
        pinching = true;
        canvas.classList.remove("is-dragging");
        canvas.setPointerCapture(event.pointerId);
        return;
      }
    }
    if (pointer || pinching) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY,
      started: performance.now(), dragging: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (touches.has(event.pointerId)) {
      const distance = touchPosition(event);
      if (pinching && distance > 6 && pinchDistance > 6) zoomBy(pinchDistance / distance);
      pinchDistance = distance;
    }
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    if (!pointer.dragging && Math.hypot(dx, dy) < 8) return;
    pointer.dragging = true;
    canvas.classList.add("is-dragging");
    moveView(dx, dy);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  canvas.addEventListener("pointerup", event => {
    if (pointer?.id === event.pointerId && !pointer.dragging && performance.now() - pointer.started < 450 &&
        Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 8) panel.toggle();
    endDrag(event);
  });
  for (const eventName of ["pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(eventName, endDrag);
  }
  canvas.addEventListener("keydown", (event) => {
    if (["Enter", " "].includes(event.key)) {
      event.preventDefault();
      if (!event.repeat) panel.toggle();
      return;
    }
    if (["+", "=", "-", "_", "0"].includes(event.key)) {
      event.preventDefault();
      if (event.key === "0") setField(view.field.wide);
      else zoomBy(event.key === "+" || event.key === "=" ? .66 : 1 / .66);
      return;
    }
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
    const initial = openingObservation();
    setMeteorPeakHold(false);
    simulatedTime = initial.instant;
    setFields(initial.date, observation.initial.time);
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
    const now = Date.now();
    const { date, time } = observation.fieldValues(now, place.timeZone);
    if (!observation.withinBounds(date)) {
      showNotice(labels.invalidDateTime, true);
      return;
    }
    meteorShow?.reset();
    setMeteorPeakHold(false);
    simulatedTime = now;
    setFields(date, time);
    setSpeed(1);
    showNotice("");
    followClock = true;
    start();
    record("now_sky_select");
  });

  tonightButton.addEventListener("click", () => {
    const { date } = observation.fieldValues(Date.now(), place.timeZone);
    const result = observation.parseLocal(date, observation.initial.time, place.timeZone);
    if (result.error) {
      showNotice(labels[result.error], true);
      return;
    }
    const now = performance.now();
    followClock = false;
    meteorShow?.reset();
    setMeteorPeakHold(false);
    simulatedTime = result.instant;
    if (runningSince !== null) runningSince = now;
    setFields(date, observation.initial.time);
    setSpeed(observation.initial.speed);
    showNotice("");
    refresh(now);
    record("tonight_sky_select");
  });

  function changeLocation(next) {
    if (!next || next === place) {
      showLocationFields();
      return;
    }
    const now = performance.now();
    const current = timeAt(now);
    const priorFields = observation.fieldValues(current, place.timeZone);
    const nextFields = followClock ? observation.fieldValues(current, next.timeZone) : priorFields;
    const result = followClock
      ? (observation.withinBounds(nextFields.date) ? { instant: current } : { error: "locationOutOfRange" })
      : observation.parseLocal(priorFields.date, priorFields.time, next.timeZone);
    if (result.error) {
      showLocationFields();
      showNotice(labels[result.error], true);
      return;
    }

    advanceTurn(now);
    if (!hold.active() && (place.kind === "pole" || next.kind === "pole")) {
      const longitude = place.kind === "pole" ? view.polarBearing(orientation.azimuth, place.latitude) : 0;
      const azimuth = next.kind === "pole" ? view.polarBearing(longitude, next.latitude) : view.initial.azimuth;
      orientation = view.orientation(azimuth, orientation.altitude);
      turn = null;
    }
    place = next;
    observer = sky.createObserver(place.latitude, place.longitude);
    timeRange = boundsFor(place);
    meteorShow?.reset();
    setMeteorPeakHold(false);
    simulatedTime = result.instant;
    if (runningSince !== null) runningSince = now;
    setFields(nextFields.date, nextFields.time);
    showLocationFields();
    updateLocation();
    observation.saveLocation(place.id);
    showNotice("");
    refresh(now);
    record("location_change");
  }

  function updateDateTime() {
    const changedDate = appliedDate !== dateInput.value;
    const changedTime = appliedTime !== normalizeTime(timeInput.value);
    const invalid = dateInput.validity?.badInput || timeInput.validity?.badInput;
    if (!changedDate && !changedTime && !invalid) {
      if (notice.dataset.error === "true") showNotice("");
      return;
    }
    const result = observation.parseLocal(dateInput.value, timeInput.value, place.timeZone);
    if (result.error || invalid) {
      showNotice(labels[result.error] || labels.fillDateTime, true);
      return;
    }
    applyDateTime(result.instant, dateInput.value, timeInput.value);
    if (changedDate) record("date_change");
    if (changedTime) record("time_change");
  }

  function applyDateTime(instant, date, time) {
    const now = performance.now();
    previewInstant = null;
    followClock = false;
    meteorShow?.reset();
    setMeteorPeakHold(false);
    simulatedTime = instant;
    if (runningSince !== null) runningSince = now;
    setFields(date, time);
    showNotice("");
    refresh(now);
  }

  regionInput.addEventListener("change", () => {
    changeLocation(Object.values(observation.locations).find(({ region }) => region === regionInput.value));
  });
  locationInput.addEventListener("change", () => {
    const id = locationInput.value;
    const next = Object.hasOwn(observation.locations, id) ? observation.locations[id] : null;
    changeLocation(next?.region === place.region ? next : null);
  });
  dateInput.addEventListener("change", updateDateTime);
  timeInput.addEventListener("change", updateDateTime);

  function syncAfterReturn() {
    meteorShow?.reset();
    if (!document.hidden && runningSince !== null) requestDraw();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hold.suspend();
    else hold.resume();
    syncAfterReturn();
  });
  window.addEventListener("pagehide", hold.suspend);
  window.addEventListener("pageshow", () => { hold.resume(); syncAfterReturn(); });

  const guideState = new Map();
  for (const input of [linesInput, constellationsInput, starsInput, bodiesInput, polesInput, radiantsInput]) {
    guideState.set(input, input.checked);
    input.addEventListener("change", () => {
      if (guideState.get(input) === input.checked) return;
      guideState.set(input, input.checked);
      refresh();
      record("guide_toggle");
    });
  }
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(resize);
    observer.observe(plot);
    observer.observe(element("command-deck"));
    observer.observe(element("observation-panel"));
  }
  window.addEventListener("resize", resize);
  function setObservationScene(instant, site = observation.locations.tokyo) {
    hold.stop("手動に切り替え、選んだ空を表示します。");
    clearTarget();
    pause();
    activeTrip = null;
    tripCaption.hidden = true;
    previewInstant = null;
    setMeteorPeakHold(false);
    place = site;
    observer = sky.createObserver(place.latitude, place.longitude);
    timeRange = boundsFor(place);
    simulatedTime = instant;
    const { date, time } = observation.fieldValues(instant, place.timeZone);
    setFields(date, time);
    showLocationFields();
    updateLocation();
    showNotice("");
    turn = null;
  }
  function visitEvent(detail, candidate) {
    if (detail.event.hold || !Number.isFinite(candidate.instant) || candidate.altitude <= 0 ||
        candidate.instant < detail.start || candidate.instant > detail.end ||
        observation.locations[candidate.site.id] !== candidate.site ||
        !observation.withinBounds(observation.fieldValues(candidate.instant, candidate.site.timeZone).date)) return false;
    setObservationScene(candidate.instant, candidate.site);
    orientation = view.orientation(candidate.azimuth, candidate.aimAltitude);
    activeTrip = { detail, site: candidate.site };
    tripCaption.textContent = detail.title;
    panel.setOpen(false);
    if (detail.shower) {
      radiantsInput.checked = true;
      guideState.set(radiantsInput, true);
      start();
    } else {
      refresh();
    }
    return true;
  }

  // These presets exist only in the isolated PR build.
  if (review) {
    const cases = review.querySelector("select");
    cases.addEventListener("change", () => {
      const sample = cases.selectedOptions[0];
      if (!sample.value) return;
      setObservationScene(Date.parse(sample.value));
      const target = bodiesAt(simulatedTime, observer).find(body => body.key === sample.dataset.body);
      const { azimuth, altitude } = sky.horizontalCoordinates(target.vector);
      panel.setOpen(false);
      orientation = view.orientation(azimuth, altitude);
      cases.selectedIndex = 0;
      refresh();
    });
  }
  if (meteorReview) {
    meteorReview.addEventListener("change", () => {
      const sample = meteorReview.selectedOptions[0];
      if (!sample.value) return;
      setObservationScene(Date.parse(sample.value));
      setMeteorPeakHold(sample.hasAttribute("data-hold"));
      orientation = view.orientation(110, 48);
      meteorReview.selectedIndex = 0;
      setSpeed(120);
      panel.setOpen(false);
      start();
    });
  }
  const cometReview = document.querySelector?.("#comet-case");
  if (cometReview && cometSky) {
    cometReview.addEventListener("change", () => {
      const sample = cometReview.selectedOptions[0];
      if (!sample.value || !Object.hasOwn(observation.locations, sample.dataset.site)) return;
      const instant = Date.parse(sample.value);
      const site = observation.locations[sample.dataset.site];
      if (!Number.isFinite(instant)) return;
      setObservationScene(instant, site);
      const target = cometSky(instant, observer).find(item => item.record.apparitionId === sample.dataset.comet);
      if (target) {
        const { azimuth, altitude } = sky.horizontalCoordinates(target.vector);
        orientation = view.orientation(azimuth, altitude);
        if (altitude <= 0) showNotice("この地点では彗星の核が地平線より下にあります。実際には観測できません。");
      }
      cometReview.selectedIndex = 0;
      panel.setOpen(false);
      refresh();
    });
  }
  regionInput.replaceChildren(...observation.regions.map((id) => option(id, labels.regions[id])));
  showLocationFields();
  setFields(opening.date, observation.initial.time);
  setSpeed(observation.initial.speed);
  updateLocation();
  for (const control of controls) control.disabled = false;
  panel.enable();
  start();
})();
