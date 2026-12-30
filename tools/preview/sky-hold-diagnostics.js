"use strict";

(() => {
  const panel = document.getElementById("sky-hold-diagnostics");
  if (!panel || location.origin !== panel.dataset.origin || !["/", "/index.html"].includes(location.pathname)) return;
  const output = document.getElementById("sky-hold-reading");
  const types = ["deviceorientation", "deviceorientationabsolute"];
  const states = { off: "OFF", pending: "許可待ち", waiting: "取得待ち", on: "ON" };
  const bases = { earth: "地球基準（真北）", magnetic: "磁気基準（磁北）" };
  const angle = value => Number.isFinite(value) ? `${value.toFixed(1)}°` : "欠損";
  const signed = value => ((value % 360) + 360) % 360;
  const pointText = point => point ? `方位 ${angle(signed(point.azimuth))} / 高度 ${angle(point.altitude)}` : "なし";
  let permission = "未確認", state = "off", basis, stopReason, painted, calculated, accepted, lastReject, interval;
  let magneticReference, lostReference;
  const streams = new Map();
  let recording = false;

  function render() {
    const now = performance.now();
    const screenType = screen.orientation?.type || (innerHeight >= innerWidth ? "縦" : "横");
    const screenAngle = screen.orientation?.angle ?? window.orientation;
    const rows = types.flatMap(type => {
      const sample = streams.get(type);
      if (!sample) return [`${type} · 0件`];
      return [
        `${type} · ${sample.count}件 · 最終 ${((now - sample.time) / 1000).toFixed(1)}秒前`,
        `  absolute=${sample.absolute ?? "欠損"} · α=${angle(sample.alpha)} β=${angle(sample.beta)} γ=${angle(sample.gamma)}`,
        `  webkitCompassHeading（磁北）=${angle(sample.heading)} / webkitCompassAccuracy=${angle(sample.accuracy)}`,
      ];
    });
    const lastBasis = bases[accepted?.source] || "なし";
    output.textContent = [
      `状態: ${states[state]} · 許可: ${permission}`,
      `解除・失敗理由: ${stopReason || "なし"}`,
      `画面: ${screenType} / ${angle(screenAngle)}`,
      ...rows,
      `採用中: ${bases[basis] || "なし"} · 最終採用: ${lastBasis}${accepted ? (accepted.confirmed ? "（2件の姿勢が一致）" : "（追従中の姿勢と一致）") : ""}`,
      `磁北基準: ${magneticReference ? `${magneticReference.label} · 補正 ${angle(magneticReference.offset)} · 最終照合 ${((now - magneticReference.anchorTime) / 1000).toFixed(1)}秒前` : "なし"}`,
      `磁北基準を失った理由: ${lostReference || "なし"}`,
      `直近の拒否・保留: ${lastReject || "なし"}`,
      `計算視線 (${bases[calculated?.source] || "基準なし"}): ${pointText(calculated)}`,
      `最後の採用視線: ${pointText(accepted)}`,
      `描画視点 (星空の方位目盛): ${pointText(painted)}`,
    ].join("\n");
  }

  function clear() {
    streams.clear();
    stopReason = painted = calculated = accepted = lastReject = undefined;
    magneticReference = lostReference = undefined;
  }

  function schedule() {
    clearInterval(interval);
    if (!panel.open || document.hidden || panel.closest("[hidden]")) return;
    render();
    interval = setInterval(() => {
      if (panel.closest("[hidden]")) clearInterval(interval);
      else render();
    }, 300);
  }

  panel.hidden = false;
  panel.addEventListener("toggle", () => {
    if (panel.open) recording = true;
    schedule();
  });
  document.getElementById("sky-hold-clear").addEventListener("click", () => {
    clear();
    render();
  });
  document.addEventListener("visibilitychange", schedule);
  new MutationObserver(schedule).observe(panel.closest("#observation-panel"),
    { attributes: true, attributeFilter: ["hidden", "data-category"] });

  globalThis.SkyHoldDiagnostics = {
    begin() {
      if (recording) clear();
    },
    permission(message) { permission = message; },
    permissionError() { if (permission !== "拒否") permission = "許可要求エラー"; },
    state(value, message, source) {
      state = value;
      basis = source;
      if (recording && state === "off" && !stopReason) stopReason = message;
    },
    stop(reason) { if (recording) stopReason = reason; },
    receive(event, time) {
      if (!recording) return;
      const { type, absolute, alpha, beta, gamma, webkitCompassHeading: heading, webkitCompassAccuracy: accuracy } = event;
      streams.set(type, { count: (streams.get(type)?.count ?? 0) + 1, time, absolute, alpha, beta, gamma, heading, accuracy });
    },
    calculated(point) { if (recording) calculated = point; },
    accepted(point, confirmed) { if (recording) accepted = { ...point, confirmed }; },
    magnetic(reference, previous) {
      if (!recording) return;
      const label = !previous ? "確立" : reference.vertical ? "保持（姿勢から更新）"
        : previous.vertical || previous.offset !== reference.offset ? "再補正" : "照合中";
      const { offset, anchorTime } = reference;
      magneticReference = { label, offset, anchorTime };
    },
    magneticLoss(reason) {
      if (!recording) return;
      lostReference = reason;
      if (magneticReference) magneticReference.label = "喪失（最後の基準）";
    },
    reject(reason) {
      if (recording) lastReject = reason;
      return null;
    },
    painted(point) { if (recording) painted = point; },
  };
})();
