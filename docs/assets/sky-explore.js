"use strict";

globalThis.SkyExplore = (() => {
  const m31 = Object.freeze({ id: "m31", name: "アンドロメダ銀河", ra: 10.6748, dec: 41.2666, magnitude: 3.4 });
  const room = value => Math.max(0, Math.min(1, value));
  const normalize = value => value.normalize("NFKC").toLowerCase().replace(/\s/gu, "")
    .replace(/[ァ-ヶ]/gu, letter => String.fromCharCode(letter.charCodeAt(0) - 0x60));

  function index(stars, starNames, detailNames, bodyNames, constellations = []) {
    const items = [
      ...stars.flatMap(star => {
        const label = starNames[star.id] ?? detailNames[star.id]?.name;
        return label ? [{ label, starId: star.id, kind: "恒星", aliases: [star.name] }] : [];
      }),
      ...Object.entries(bodyNames).filter(([key]) => key !== "Earth").map(([body, label]) =>
        ({ label, body, kind: ["Sun", "Moon"].includes(body) ? "太陽・月" : "惑星", aliases: [body] })),
      { label: "すばる", starId: 17661, kind: "星団", aliases: ["プレアデス", "プレアデス星団", "M45", "Pleiades"] },
      { label: m31.name, starId: m31.id, kind: "銀河", aliases: ["M31", "NGC 224", "Andromeda Galaxy", "アンドロメダ星雲", "アンドロメダ大星雲"] },
      ...constellations.map(constellation => ({
        label: constellation.name, constellation, kind: "星座",
        aliases: constellation.code === "Tuc" ? ["きょうしちょう座"] : [],
      })),
    ].map(item => ({ item, keys: [item.label, ...item.aliases].filter(Boolean).map(normalize) }));
    return value => {
      const query = normalize(value);
      if (!query) return [];
      return items.filter(({ keys }) => keys.includes(query)).concat(
        items.filter(({ keys }) => !keys.includes(query) && keys.some(key => key.includes(query))))
        .map(({ item }) => item);
    };
  }

  function representativeDirection(vectors) {
    let x = 0, y = 0, z = 0;
    for (const vector of vectors) {
      const length = Math.hypot(vector.x, vector.y, vector.z);
      x += vector.x / length;
      y += vector.y / length;
      z += vector.z / length;
    }
    const length = Math.hypot(x, y, z);
    return length < 1e-8 ? vectors[0] : { x: x / length, y: y / length, z: z / length };
  }

  function paintTargetRing(context, point, radius, obscured) {
    context.save();
    context.beginPath();
    context.arc(point.x, point.y, radius, 0, 2 * Math.PI);
    context.strokeStyle = "#a9d6f1";
    context.lineWidth = 1.25;
    context.globalAlpha = obscured ? .62 : .9;
    if (obscured) context.setLineDash([3, 3]);
    context.stroke();
    context.restore();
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

  return { m31, index, representativeDirection, paintTargetRing, galaxyOpacity, paintGalaxy };
})();
