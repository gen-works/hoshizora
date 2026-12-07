"use strict";

globalThis.Observation = (() => {
  const cities = Object.freeze({
    naha: { name: "沖縄県那覇市", latitude: 26 + 12 / 60 + 44 / 3600,
      longitude: 127 + 40 / 60 + 44 / 3600, timeZone: "Asia/Tokyo" },
    tokyo: { name: "東京都新宿区", latitude: 35.68944, longitude: 139.69167, timeZone: "Asia/Tokyo" },
    sapporo: { name: "北海道札幌市", latitude: 43.06417, longitude: 141.34694, timeZone: "Asia/Tokyo" },
    osaka: { name: "大阪府大阪市", latitude: 34.68639, longitude: 135.52000, timeZone: "Asia/Tokyo" },
    fukuoka: { name: "福岡県福岡市", latitude: 33.60639, longitude: 130.41806, timeZone: "Asia/Tokyo" },
  });
  const initial = Object.freeze({ city: "naha", time: "21:00", speed: 60 });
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

  function fieldValues(instant, timeZone) {
    const { year, month, day, hour, minute } = localParts(instant, timeZone);
    return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
  }

  function clockParts(instant, timeZone) {
    const parts = localParts(instant, timeZone);
    const offset = Math.round((partsAsUtc(parts) - instant) / (60 * 60 * 1000));
    return {
      date: `${parts.year}年${Number(parts.month)}月${Number(parts.day)}日`,
      time: `${parts.hour}:${parts.minute}:${parts.second}`,
      timeZone: offset === 10 ? "JDT" : "JST",
    };
  }

  function parseLocal(date, time, timeZone) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < bounds.first || date > bounds.last ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)) {
      return { error: "1900〜2100年の有効な日付と時刻を入力してください。" };
    }
    const clock = time.length === 5 ? `${time}:00` : time;
    const wallTime = Date.parse(`${date}T${clock}Z`);
    if (!Number.isFinite(wallTime) || new Date(wallTime).toISOString().slice(0, 10) !== date) {
      return { error: "実在する日付を入力してください。" };
    }

    // An offset on either side of the day covers both sides of a summer-time transition.
    const candidates = [-day, day].map((offset) => {
      const sample = wallTime + offset;
      return wallTime - (partsAsUtc(localParts(sample, timeZone)) - sample);
    }).filter((instant) => partsAsUtc(localParts(instant, timeZone)) === wallTime);
    return candidates.length ? { instant: Math.min(...candidates) }
      : { error: "この時刻は当時の夏時間の切り替えで存在しません。別の時刻を指定してください。" };
  }

  return { cities, initial, bounds, speeds, fieldValues, clockParts, parseLocal };
})();
