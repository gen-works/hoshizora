"use strict";

globalThis.Observation = (() => {
  if (!globalThis.ObservationLocations) return undefined;
  const { regions, locations } = globalThis.ObservationLocations;
  const initial = Object.freeze({ location: "tokyo", time: "21:00", speed: 60 });
  const locationStorageKey = "hoshizora.observation.location.v1";
  const bounds = Object.freeze({ first: "1900-01-01", last: "2100-12-31" });
  const speeds = Object.freeze([1, 10, 30, 60, 120]);
  const day = 24 * 60 * 60 * 1000;
  const formatters = new Map();

  function localParts(instant, timeZone) {
    if (!formatters.has(timeZone)) {
      formatters.set(timeZone, new Intl.DateTimeFormat("en-GB", {
        timeZone, calendar: "gregory", numberingSystem: "latn", hourCycle: "h23",
        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
      }));
    }
    const entries = formatters.get(timeZone).formatToParts(instant)
      .filter(({ type }) => type !== "literal").map(({ type, value }) => [type, value]);
    return Object.fromEntries(entries);
  }

  function partsAsUtc({ year, month, day, hour, minute, second }) {
    return Date.UTC(year, month - 1, day, hour, minute, second);
  }

  function clockText({ hour, minute, second }) {
    return `${hour}:${minute}:${second}`;
  }

  function fieldValues(instant, timeZone) {
    const parts = localParts(instant, timeZone);
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: clockText(parts) };
  }

  function offsetLabel(instant, timeZone, parts = localParts(instant, timeZone)) {
    const wholeSecond = Math.floor(instant / 1000) * 1000;
    const offset = partsAsUtc(parts) - wholeSecond;
    if (offset === 0) return "UTC";
    const minutes = Math.round(Math.abs(offset) / 60000);
    const format = (number) => String(number).padStart(2, "0");
    return `UTC${offset < 0 ? "−" : "+"}${format(Math.floor(minutes / 60))}:${format(minutes % 60)}`;
  }

  function clockParts(instant, timeZone) {
    const parts = localParts(instant, timeZone);
    return { parts, time: clockText(parts), offset: offsetLabel(instant, timeZone, parts) };
  }

  function withinBounds(date) {
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= bounds.first && date <= bounds.last;
  }

  function parseLocal(date, time, timeZone) {
    if (!withinBounds(date) ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)) {
      return { error: "invalidDateTime" };
    }
    const clock = time.length === 5 ? `${time}:00` : time;
    const wallTime = Date.parse(`${date}T${clock}Z`);
    if (!Number.isFinite(wallTime) || new Date(wallTime).toISOString().slice(0, 10) !== date) {
      return { error: "invalidDate" };
    }

    // An offset on either side of the day covers both sides of a summer-time transition.
    const candidates = [-day, day].map((offset) => {
      const sample = wallTime + offset;
      return wallTime - (partsAsUtc(localParts(sample, timeZone)) - sample);
    }).filter((instant) => partsAsUtc(localParts(instant, timeZone)) === wallTime);
    return candidates.length ? { instant: Math.min(...candidates) }
      : { error: "missingWallTime" };
  }

  function readLocation() {
    try {
      const id = globalThis.localStorage.getItem(locationStorageKey);
      if (Object.hasOwn(locations, id)) return locations[id];
    } catch {
      // The simulator also works when browser storage is blocked.
    }
    return locations[initial.location];
  }

  function saveLocation(id) {
    if (!Object.hasOwn(locations, id)) return;
    try {
      globalThis.localStorage.setItem(locationStorageKey, id);
    } catch {
      // A failed save does not change the observation in this session.
    }
  }

  return { regions, locations, initial, bounds, speeds, fieldValues, clockParts,
    withinBounds, parseLocal, readLocation, saveLocation };
})();
