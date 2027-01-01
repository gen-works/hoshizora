"use strict";

globalThis.SkyExplore = (() => {
  const m31 = Object.freeze({
    id: "m31", name: "アンドロメダ銀河", ra: 10.6748, dec: 41.2666, magnitude: 3.4,
    radius: .6, strength: .33, aliases: ["M31", "NGC 224", "Andromeda Galaxy", "アンドロメダ星雲", "アンドロメダ大星雲"],
  });
  // RC3 via NASA HEASARC: J2000 coordinates, total B magnitude and D25 diameters.
  const clouds = [
    { id: "lmc", name: "大マゼラン雲", ra: 80.894583, dec: -69.756111, magnitude: .91, major: 10.76, minor: 9.16,
      aliases: ["LMC", "大マゼラン星雲", "マゼラン雲", "Large Magellanic Cloud"] },
    { id: "smc", name: "小マゼラン雲", ra: 13.15875, dec: -72.800278, magnitude: 2.70, major: 5.27, minor: 3.10,
      aliases: ["SMC", "小マゼラン星雲", "マゼラン雲", "Small Magellanic Cloud"] },
  ];
  const meanBrightness = item => item.magnitude + 2.5 * Math.log10(item.major * item.minor);
  const referenceBrightness = Math.min(...clouds.map(meanBrightness));
  const galaxies = Object.freeze([m31, ...clouds.map(item => Object.freeze({
    ...item,
    radius: .33 * Math.sqrt(item.major * item.minor),
    strength: .26 * 10 ** ((referenceBrightness - meanBrightness(item)) / 5),
  }))]);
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
      ...galaxies.map(galaxy => ({ label: galaxy.name, starId: galaxy.id, kind: "銀河", aliases: galaxy.aliases })),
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

  function edgeDirection(camera, vector, azimuthOffset, altitudeOffset) {
    const { x, y } = globalThis.SkyView.toCamera(vector.x, vector.y, vector.z, camera);
    // Behind the exact centre, there is no unique shortest turn. Use the same cue as the text.
    const useProjection = Math.hypot(x, y) > 1e-4;
    const right = useProjection ? x : Math.sign(azimuthOffset) || 1;
    const down = useProjection ? -y : -Math.sign(altitudeOffset);
    const halfWidth = camera.width / 2 - Math.min(64, camera.width * .12);
    const halfHeight = camera.height / 2 - Math.min(112, camera.height * .23);
    const scale = Math.min(halfWidth / Math.abs(right), halfHeight / Math.abs(down));
    return {
      x: camera.width / 2 + right * scale,
      y: camera.height / 2 + down * scale,
      angle: Math.atan2(down, right),
    };
  }

  function paintTargetArrow(context, camera, vector, azimuthOffset, altitudeOffset, obscured) {
    const { x, y, angle } = edgeDirection(camera, vector, azimuthOffset, altitudeOffset);
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.beginPath();
    context.arc(0, 0, 13, 0, 2 * Math.PI);
    context.fillStyle = "#182534";
    context.fill();
    context.beginPath();
    context.moveTo(-4, -6);
    context.lineTo(4, 0);
    context.lineTo(-4, 6);
    context.strokeStyle = obscured ? "#d0bc9d" : "#a9d6f1";
    context.lineWidth = 2;
    context.lineJoin = "round";
    context.stroke();
    context.restore();
  }

  function galaxyOpacity(altitude, sunAltitude, moon) {
    return room((altitude - 5) / 12) * room((-sunAltitude - 12) / 6) * (1 - room(moon) * .92);
  }

  const galaxyRadius = (camera, galaxy) => Math.max(2.5, camera.focal * Math.tan(galaxy.radius * Math.PI / 180));

  function paintGalaxy(context, camera, { x, y, z }, opacity, galaxy = m31) {
    if (opacity < .05) return null;
    const point = globalThis.SkyView.point(x, y, z, camera);
    if (!point) return null;
    // A restrained representation of the diffuse core; radius is an artistic parameter.
    const reach = galaxyRadius(camera, galaxy);
    const gradient = context.createRadialGradient(point.x, point.y, 0, point.x, point.y, reach);
    gradient.addColorStop(0, `rgba(189,202,223,${galaxy.strength * opacity})`);
    gradient.addColorStop(.38, `rgba(178,194,218,${galaxy.strength * .36 * opacity})`);
    gradient.addColorStop(1, "rgba(178,194,218,0)");
    context.fillStyle = gradient;
    context.fillRect(point.x - reach, point.y - reach, reach * 2, reach * 2);
    return point;
  }

  return { m31, galaxies, index, representativeDirection, paintTargetRing, edgeDirection, paintTargetArrow, galaxyOpacity, galaxyRadius, paintGalaxy };
})();
