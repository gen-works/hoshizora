"use strict";

globalThis.SkyExplore = (() => {
  const m31 = Object.freeze({ id: "m31", name: "アンドロメダ銀河", ra: 10.6748, dec: 41.2666, magnitude: 3.4 });
  const room = value => Math.max(0, Math.min(1, value));
  const normalize = value => value.normalize("NFKC").toLowerCase().replace(/\s/gu, "")
    .replace(/[ァ-ヶ]/gu, letter => String.fromCharCode(letter.charCodeAt(0) - 0x60));

  function index(stars, starNames, detailNames, bodyNames) {
    const items = [
      ...stars.flatMap(star => {
        const label = starNames[star.id] ?? detailNames[star.id]?.name;
        return label ? [{ label, starId: star.id, kind: "恒星", aliases: [star.name] }] : [];
      }),
      ...Object.entries(bodyNames).filter(([key]) => key !== "Earth").map(([body, label]) =>
        ({ label, body, kind: ["Sun", "Moon"].includes(body) ? "太陽・月" : "惑星", aliases: [body] })),
      { label: "すばる", starId: 17661, kind: "星団", aliases: ["プレアデス", "プレアデス星団", "M45", "Pleiades"] },
      { label: m31.name, starId: m31.id, kind: "銀河", aliases: ["M31", "NGC 224", "Andromeda Galaxy"] },
    ].map(item => ({ item, keys: [item.label, ...item.aliases].filter(Boolean).map(normalize) }));
    return value => {
      const query = normalize(value);
      if (!query) return [];
      return items.filter(({ keys }) => keys.includes(query)).concat(
        items.filter(({ keys }) => !keys.includes(query) && keys.some(key => key.includes(query))))
        .map(({ item }) => item);
    };
  }

  function galaxyOpacity(altitude, sunAltitude, moon) {
    return room((altitude - 5) / 12) * room((-sunAltitude - 12) / 6) * (1 - room(moon) * .92);
  }

  function paintGalaxy(context, camera, { x, y, z }, opacity) {
    if (opacity < .05) return null;
    const point = globalThis.SkyView.point(x, y, z, camera);
    if (!point) return null;
    // A restrained representation of the diffuse core; radius is an artistic parameter.
    const reach = Math.max(2.5, camera.focal * Math.tan(.6 * Math.PI / 180));
    const gradient = context.createRadialGradient(point.x, point.y, 0, point.x, point.y, reach);
    gradient.addColorStop(0, `rgba(189,202,223,${.33 * opacity})`);
    gradient.addColorStop(.38, `rgba(178,194,218,${.12 * opacity})`);
    gradient.addColorStop(1, "rgba(178,194,218,0)");
    context.fillStyle = gradient;
    context.fillRect(point.x - reach, point.y - reach, reach * 2, reach * 2);
    return point;
  }

  return { m31, index, galaxyOpacity, paintGalaxy };
})();
