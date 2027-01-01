"use strict";

globalThis.ObservationPanel = (() => {
  const minute = 60000;
  const colors = { day: "#77b8e9", civil: "#eca982", nautical: "#a483ae",
    astronomical: "#53759b", night: "#253b60" };

  function create({ redraw, previewTime, commitTime, openCategory }) {
    const get = id => document.getElementById(id);
    const panel = get("observation-panel");
    const title = get("settings-title"), content = panel.querySelector(".observation-panel-content");
    const slider = get("day-time"), readout = get("day-time-label"), band = get("time-band");
    const buttons = [...get("observation-nav").querySelectorAll("[data-panel]")];
    let active = buttons[0], cached, dragging = false;

    function cancel() {
      if (!dragging) return;
      dragging = false;
      previewTime(null);
    }

    function setOpen(open, button = active, explicit = false) {
      if (button.disabled || (panel.hidden === !open && button === active)) return;
      const returnFocus = !open && panel.contains(document.activeElement);
      cancel();
      active = button;
      panel.hidden = !open;
      panel.dataset.category = active.dataset.panel;
      title.textContent = active.dataset.title || active.querySelector("span").textContent;
      for (const item of buttons) {
        item.setAttribute("aria-expanded", String(open && item === active));
        get(item.dataset.panel).hidden = item !== active;
      }
      get("observation-group").hidden = !["date-controls", "place-controls"].includes(active.dataset.panel);
      if (open) {
        content.scrollTop = 0;
        openCategory?.(active.dataset.panel, explicit);
      }
      if (returnFocus) active.focus();
      redraw();
    }

    for (const button of buttons) {
      button.addEventListener("click", event => {
        const open = panel.hidden || button !== active;
        setOpen(open, button, true);
        if (open && event.detail === 0) get("close-panel").focus();
      });
    }
    get("close-panel").addEventListener("click", () => setOpen(false));
    const toggle = () => setOpen(panel.hidden);

    const viewport = window.visualViewport;
    function fitKeyboard() {
      const editing = ["date", "local-time", "travel-year", "sky-query"].includes(document.activeElement?.id) && !panel.hidden;
      const inset = viewport && editing && viewport.scale === 1
        ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      get("layout").style.setProperty("--keyboard-inset", inset > 100 ? `${inset}px` : "0px");
      panel.classList.toggle("keyboard-open", inset > 100);
      redraw();
    }
    if (viewport) {
      viewport.addEventListener("resize", fitKeyboard);
      panel.addEventListener("focusin", fitKeyboard);
      panel.addEventListener("focusout", () => window.requestAnimationFrame(fitKeyboard));
    }

    function label(instant) {
      const { time, offset } = globalThis.Observation.clockParts(instant, cached.zone);
      readout.textContent = time.slice(0, 5) + " " + offset;
      slider.setAttribute("aria-valuetext", readout.textContent);
    }
    function timeFromSlider() {
      return cached.start + Number(slider.value) * minute;
    }
    slider.addEventListener("input", () => {
      if (!cached) return;
      dragging = true;
      const instant = timeFromSlider();
      label(instant);
      previewTime(instant);
    });
    slider.addEventListener("change", () => {
      if (!cached) return;
      dragging = false;
      commitTime(timeFromSlider());
    });
    slider.addEventListener("pointercancel", cancel);

    function sync(instant, date, site, observer, appliedTime) {
      if (panel.hidden || active.dataset.panel !== "date-controls" || dragging || !date) return;
      const observation = globalThis.Observation, conditions = globalThis.SkyConditions;
      const changed = cached?.date !== date || cached.site !== site;
      if (changed) {
        const reference = observation.parseLocal(date, appliedTime, site.timeZone);
        if (reference.error) return;
        const [start, end] = conditions.dayBounds(reference.instant, site.timeZone);
        cached = { date, site, start, end, appliedTime, fallback: reference.instant, zone: site.timeZone };
        slider.max = String(Math.ceil((end - start) / minute) - 1);
        const paint = band.getContext("2d");
        if (paint) {
          // The local day can be shorter or longer than 24 hours.
          for (let i = 0; i < band.width; i++) {
            const t = start + (i + 0.5) / band.width * (end - start);
            paint.fillStyle = colors[conditions.twilight(conditions.sunHeight(t, observer))];
            paint.fillRect(i, 0, 1, band.height);
          }
        }
      }
      if (!changed && cached.appliedTime !== appliedTime) {
        cached.appliedTime = appliedTime;
        const reference = observation.parseLocal(date, appliedTime, site.timeZone);
        if (!reference.error) cached.fallback = reference.instant;
      }
      if (instant < cached.start || instant >= cached.end) instant = cached.fallback;
      const value = String(Math.floor((instant - cached.start) / minute));
      if (!changed && slider.value === value && readout.textContent) return;
      slider.value = value;
      label(timeFromSlider());
    }

    return { isOpen: () => !panel.hidden, toggle, setOpen, sync, enable() { for (const button of buttons) button.disabled = false; } };
  }

  return { create };
})();
