"use strict";

(() => {
  const data = globalThis.StageAData;
  const canvas = document.getElementById("sky");
  const info = document.getElementById("info");
  const diagram = document.getElementById("diagram");
  const size = document.getElementById("size");
  const scene = document.getElementById("target");
  const infoToggle = document.getElementById("info-toggle");
  const rad = Math.PI / 180;
  const types = { G: "銀河", ClN: "星団と星雲", SNR: "超新星残骸", PN: "惑星状星雲",
    OCl: "散開星団", GCl: "球状星団", HII: "電離水素領域", Neb: "星雲" };
  const moonNames = { io: "イオ", europa: "エウロパ", ganymede: "ガニメデ", callisto: "カリスト" };
  const special = [
    { key: "DoubleCluster", label: "二重星団 h・χ", type: "散開星団" },
    { key: "Jupiter", label: "木星とガリレオ衛星", type: "惑星" },
    { key: "Saturn", label: "土星とタイタン", type: "環を持つ惑星" },
    { key: "SaturnEdge", label: "土星の環（ほぼ真横）", type: "環を持つ惑星" },
  ];
  const targets = [
    ...data.deep.map(row => ({ ...row, key: row.Name, type: types[row.Type === "Cl+N" ? "ClN" : row.Type] })),
    ...special,
    ...data.stars.map(row => ({ ...row, key: row.name, label: row.name, type: "恒星" })),
  ];
  for (const row of targets) scene.options.add(new Option(row.label, row.key));
  scene.value = "NGC1976";
  const get = () => targets.find(row => row.key === scene.value);
  let fov = 10;
  const pointers = new Map();

  function mark(ctx, x, y, radius, color) {
    ctx.beginPath(); ctx.fillStyle = color; ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  }

  function ring(ctx, r, ratio, angle, diameter, x, y) {
    const inner = r * 74658 / 136775;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    function half(front) {
      const start = front ? 0 : Math.PI;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, Math.max(.001, r * Math.abs(ratio)), 0, start, start + Math.PI);
      ctx.ellipse(0, 0, inner, Math.max(.001, inner * Math.abs(ratio)), 0, start + Math.PI, start, true);
      ctx.closePath();
      ctx.fillStyle = "#a59a82";
      ctx.fill();
    }
    if (r * Math.abs(ratio) > .35) half(ratio < 0);
    mark(ctx, 0, 0, diameter / 2, "#d4c8a9");
    if (r * Math.abs(ratio) > .35) half(ratio >= 0);
    else {
      ctx.strokeStyle = "#8c80655c";
      const width = Math.min(1, 2 * r * Math.abs(ratio));
      if (width > .01 && 2 * r > diameter) {
        ctx.lineWidth = width;
        ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(-diameter / 2, 0);
        ctx.moveTo(diameter / 2, 0); ctx.lineTo(r, 0); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function render() {
    const target = get();
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#070e1b"; ctx.fillRect(0, 0, width, height);
    const cx = width / 2, cy = height / 2;
    const focal = globalThis.SkyView.focalLength(width, height, fov);
    const angular = arcsec => focal * Math.tan(arcsec * rad / 3600);
    const diameter = arcsec => 2 * angular(arcsec / 2);
    const labels = [];
    const points = [];
    let stats = "位置と情報のみ";
    function place(name, east, north, luminance = 0, withLabel = false) {
      const x = cx - angular(east), y = cy - angular(north);
      if (x < 0 || x > width || y < 0 || y > height || points.some(p => Math.hypot(x - p.x, y - p.y) < 2)) return;
      mark(ctx, x, y, 1.1, `rgba(232,239,252,${luminance})`);
      points.push({ x, y, name });
      if (withLabel) labels.push([name, x + 5, y - 4]);
    }

    if (target.key === "DoubleCluster") {
      const [h, chi] = ["NGC0869", "NGC0884"].map(id => data.deep.find(row => row.Name === id));
      const a = h.RAdeg * rad, b = chi.RAdeg * rad, d = h.Decdeg * rad, e = chi.Decdeg * rad;
      const delta = b - a;
      const forward = Math.sin(d) * Math.sin(e) + Math.cos(d) * Math.cos(e) * Math.cos(delta);
      const east = Math.atan(Math.cos(e) * Math.sin(delta) / forward) / rad * 3600;
      const north = Math.atan((Math.cos(d) * Math.sin(e) - Math.sin(d) * Math.cos(e) * Math.cos(delta)) / forward) / rad * 3600;
      place("NGC 869", -east / 2, -north / 2, .8, true);
      place("NGC 884", east / 2, north / 2, .8, true);
      stats = `中心の間隔 ${(Math.hypot(east, north) / 60).toFixed(1)}′ · 位置の目印`;
    } else if (target.key === "Jupiter") {
      const d = diameter(data.solar.planet.diameter);
      mark(ctx, cx, cy, d / 2, "#d4c8a9");
      const moons = data.solar.jupiter.moons;
      if (fov <= 5) for (const moon of moons) {
        // Near the limb, show a status in the information panel; do not
        // put a fake bright spot on the planet or in the shadow.
        if (moon.event === "clear") place(moonNames[moon.name], moon.east, moon.north, .85, fov <= 1);
      }
      stats = `木星 ${d.toFixed(2)} px / ${data.solar.planet.diameter.toFixed(1)}″ · 表示衛星 ${points.length}/4`;
    } else if (target.key.startsWith("Saturn")) {
      const row = target.key === "Saturn" ? data.solar.saturn : data.solar.saturnEdge;
      const body = diameter(row.diameter);
      const outer = diameter(row.diameter * 136775 / 60268);
      ring(ctx, outer / 2, Math.sin(row.opening * rad), -row.poleAngle * rad, body, cx, cy);
      const titan = data.solar.titan.representative;
      if (target.key === "Saturn" && fov <= 5) place("タイタン（JPL）", titan.east, titan.north, .75, fov <= 1);
      stats = `土星 ${body.toFixed(2)} px · 環 ${outer.toFixed(2)} px · 開き ${row.opening.toFixed(2)}°`;
    } else if ("MajAx" in target) {
      const major = target.MajAx ? diameter(target.MajAx * 60) : 0;
      const minor = target.MinAx ? diameter(target.MinAx * 60) : null;
      const inherited = target.deep === "現行を継承" && target.Type === "G";
      const diffuse = target.deep === "簡易描画の候補" || inherited;
      if (diffuse && major >= 3) {
        const directional = minor !== null && minor >= 2 && target.PosAng !== null;
        const equivalent = minor ? Math.sqrt(major * minor) : major;
        const spread = major < 12 ? equivalent : directional ? major : equivalent;
        ctx.save();
        ctx.translate(cx, cy);
        if (directional && major >= 12) {
          ctx.rotate(Math.PI / 2 - target.PosAng * rad);
          ctx.scale(1, minor / major);
        }
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, spread / 2);
        glow.addColorStop(0, "rgba(192,204,220,.28)");
        glow.addColorStop(.5, "rgba(192,204,220,.11)");
        glow.addColorStop(1, "rgba(192,204,220,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(-spread / 2, -spread / 2, spread, spread);
        ctx.restore();
      }
      for (const [east, north, mag, name] of target.stars ?? []) {
        place(name, east, north, Math.max(.28, 1 - mag / 10), fov <= 5 && Boolean(name));
      }
      if (major) countBoundary(ctx, cx, cy, major);
      stats = major ? `長径 ${major.toFixed(1)} px · ${major < 3 ? "位置のみ" : diffuse ? "淡い広がりの比較" : "範囲の目安"}` : stats;
    }
    ctx.strokeStyle = "#6d92b7";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.font = "12px system-ui";
    const occupied = [];
    for (const [text, x, y] of labels) {
      const w = ctx.measureText(text).width;
      if (x + w > width || y < 28 || occupied.some(rect => Math.abs(y - rect.y) < 14 && x < rect.x + rect.w && x + w > rect.x)) continue;
      ctx.fillStyle = "#bccde0"; ctx.fillText(text, x, y);
      occupied.push({ x, y, w });
    }
    size.textContent = `${width}×${height} CSS px · ${fov.toFixed(fov % 1 ? 2 : 0)}° · ${stats}`;
  }

  function countBoundary(ctx, cx, cy, span) {
    if (span < 3 || span > ctx.canvas.width * 3) return;
    ctx.strokeStyle = "#344e665f";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx - span / 2, cy + 18); ctx.lineTo(cx + span / 2, cy + 18);
    ctx.stroke(); ctx.setLineDash([]);
  }

  function changeFov(value) {
    fov = Math.max(.5, Math.min(72, value));
    for (const button of document.querySelectorAll("[data-fov]")) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.fov) === fov));
    }
    render();
  }

  function zoom(factor) {
    changeFov(2 * Math.atan(Math.tan(fov * rad / 2) * factor) / rad);
  }

  function schematic(row) {
    const supported = row.type === "恒星" || ["OCl", "GCl", "G", "PN", "SNR", "Neb", "Cl+N", "HII"].includes(row.Type);
    diagram.hidden = !supported;
    const caption = document.getElementById("diagram-caption");
    caption.textContent = supported ? `${row.type}の模式図（対象天体の実画像ではありません）` : "";
    if (!supported) return;
    diagram.setAttribute("aria-label", caption.textContent);
    const ctx = diagram.getContext("2d");
    ctx.clearRect(0, 0, 240, 104);
    if (row.type === "恒星") {
      const color = row.bv == null ? "#d8dee7" : row.bv < .1 ? "#a9c8fb" : row.bv > .9 ? "#f4b178" : "#e5dfc3";
      mark(ctx, 120, 52, 22, color);
    } else if (["OCl", "GCl", "Cl+N"].includes(row.Type)) {
      // Shared explanatory diagram. These dots are not catalogue members.
      const clustered = row.Type === "GCl";
      for (let i = 0; i < 22; i++) {
        const angle = i * 2.39996, distance = (clustered ? i : Math.sqrt(i) * 7) + 2;
        mark(ctx, 120 + Math.cos(angle) * distance, 52 + Math.sin(angle) * distance, 1.6, "#cfddf1");
      }
    } else {
      ctx.save();
      ctx.translate(120, 52);
      if (row.Type === "G") ctx.scale(1.7, .65);
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 32);
      glow.addColorStop(0, row.Type === "PN" ? "#87a8c348" : "#9ebdda");
      if (row.Type === "PN") glow.addColorStop(.6, "#9ebdda");
      glow.addColorStop(1, "#9ebdda00");
      mark(ctx, 0, 0, 32, glow);
      ctx.restore();
    }
  }

  function updateDetails() {
    const row = get();
    document.getElementById("info-title").textContent = row.label;
    document.getElementById("info-type").textContent = row.type ?? "分類は調査中";
    schematic(row);
    const features = {
      OCl: "銀河の円盤に多い、比較的まばらな星の集まりです。視野に入る恒星には手前や奥の星も含まれます。",
      GCl: "多くの恒星が球状に密集した星団です。この視野の天体データには構成星の一覧が含まれていません。",
      G: "恒星などが集まった天体です。この試作では角直径と淡い広がりを比較します。",
      PN: "進化した恒星から放出されたガスが光る星雲です。天体ごとの輪郭は別の観測資料が必要です。",
      SNR: "爆発した恒星が残したガスなどの広がりです。",
      HII: "恒星からの紫外線で電離した水素が光る領域です。",
      "Cl+N": "星団と星雲が重なる方向です。背景の星と星団員の区別には別の資料を使います。",
      Neb: "星間のガスやちりがつくる広がりです。発光の種類は分類資料で確認します。",
    };
    const facts = document.getElementById("info-facts");
    facts.replaceChildren();
    const add = (term, value) => {
      const name = document.createElement("dt"), desc = document.createElement("dd");
      name.textContent = term; desc.textContent = value; facts.append(name, desc);
    };
    let feature, source;
    if ("MajAx" in row) {
      feature = features[row.Type]; source = "OpenNGC 固定版（CC BY-SA 4.0）";
      add("対象番号", row.key);
      add("角長径", row.MajAx == null ? "資料なし" : row.MajAx + "′");
      add("V等級", row["V-Mag"] ?? "資料なし");
      add("B等級", row["B-Mag"] ?? "資料なし");
    } else if (row.type === "恒星") {
      feature = "模式図の色はB−V色指数を参考にしています。欠損時は中立色で示します。";
      source = "HYG v4.1（CC BY-SA 4.0）";
      add("スペクトル型", row.spect ?? "資料なし");
      add("B−V色指数", row.bv ?? "資料なし");
      add("見かけの等級", row.mag);
      add("距離", row.pc == null ? "資料なし" : row.pc + " pc");
    } else if (row.key === "DoubleCluster") {
      feature = "ペルセウス座に並ぶ2つの散開星団です。天空試作では中心位置だけを示します。";
      source = "OpenNGC 固定版（CC BY-SA 4.0）";
      add("構成する星団", "NGC 869・NGC 884");
    } else {
      source = "Astronomy Engine 2.1.19 · NASA/JPL Horizons 照合";
      if (row.key === "Jupiter") {
        feature = "東京、2026年12月21日03時（JST）の角距離で配置します。";
        for (const moon of data.solar.jupiter.moons) {
          add(moonNames[moon.name], { clear: "位置を表示", eclipsed: "食・描画なし",
            occulted: "掩蔽・描画なし", transit: "通過・点表示なし" }[moon.event]);
        }
      } else {
        feature = "環は角直径と開きに沿う単純な輪です。タイタンはJPLの代表時刻の位置です。";
        if (row.key === "SaturnEdge") {
          add("基準日時", "2025-03-23 21:00 JST");
          add("観測条件", "東京では地平線下のため形状比較のみ");
        }
      }
    }
    document.getElementById("info-feature").textContent = feature ?? "";
    document.getElementById("info-source").textContent = source ?? "";
  }

  function openInfo(open) {
    info.hidden = !open;
    infoToggle.setAttribute("aria-expanded", String(open));
    if (open) {
      updateDetails();
      document.getElementById("info-close").focus();
    } else {
      infoToggle.focus();
    }
  }

  scene.addEventListener("change", () => { render(); if (!info.hidden) updateDetails(); });
  for (const button of document.querySelectorAll("[data-fov]")) {
    button.addEventListener("click", () => changeFov(Number(button.dataset.fov)));
  }
  document.getElementById("reset").addEventListener("click", () => changeFov(72));
  infoToggle.addEventListener("click", () => openInfo(info.hidden));
  document.getElementById("info-close").addEventListener("click", () => openInfo(false));
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !info.hidden) openInfo(false);
  });
  canvas.addEventListener("wheel", event => { event.preventDefault(); zoom(Math.exp(event.deltaY * .002)); }, { passive: false });
  canvas.addEventListener("keydown", event => {
    if (event.key === "+") zoom(.65);
    if (event.key === "-") zoom(1 / .65);
    if (event.key === "0") changeFov(72);
  });
  const distance = () => {
    const [a, b] = pointers.values();
    return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
  };
  canvas.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch") return;
    pointers.set(event.pointerId, event);
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (!pointers.has(event.pointerId)) return;
    const previous = distance();
    pointers.set(event.pointerId, event);
    const current = distance();
    if (previous > 10 && current > 10) zoom(previous / current);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(type, event => pointers.delete(event.pointerId));
  }
  new ResizeObserver(render).observe(canvas);
  changeFov(10);
})();
