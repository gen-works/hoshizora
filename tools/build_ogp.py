#!/usr/bin/env python3
"""Build the Ver.1.1 sharing image from the shipped star and constellation data."""

import argparse
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent.parent
SKY_PROJECTOR = r"""
const fs = require("node:fs");
const vm = require("node:vm");
const env = vm.createContext({});
for (const file of [
  "astronomy-engine-2.1.19.min", "hyg-v4.1-stars", "guide-data", "locations", "sky", "view", "guides",
]) vm.runInContext(fs.readFileSync("docs/assets/" + file + ".js", "utf8"), env);
const { latitude, longitude } = env.ObservationLocations.locations.tokyo;
const instant = Date.parse("2026-01-15T12:00:00Z");
const sky = env.NightSky;
const frame = sky.observingFrame(instant, sky.createObserver(latitude, longitude));
const view = env.SkyView;
const camera = view.camera(view.orientation(161, 45), 700, 630);
const data = env.SKY_GUIDE_DATA;
const stars = new Map([...env.HYG_STARS, ...data.extraStars].map((row) => {
  const star = sky.prepareStar(row);
  return [star.id, star];
}));
const vectors = new Map();
const dots = [];
const anchors = {};
for (const star of stars.values()) {
  const { x, y, z } = sky.horizontalVector(star, frame);
  vectors.set(star.id, { ...view.toCamera(x, y, z, camera), up: z });
  if (star.magnitude > 6 || z < 0) continue;
  const point = view.point(x, y, z, camera);
  if (!point) continue;
  const right = point.x + 500;
  dots.push([right, point.y, star.magnitude, star.colorIndex]);
  if ([24378, 26246, 27919, 32263].includes(star.id)) anchors[star.id] = [right, point.y];
}
const geometry = env.SkyGuides;
const groups = geometry.compile(data, stars).constellations.filter(({ code }) => ["Ori", "CMa"].includes(code));
if (groups.length !== 2 || Object.keys(anchors).length !== 4) throw Error("The winter scene must include both constellations.");
const lines = groups.map((group) => ({
  code: group.code,
  segments: geometry.projectConstellation(group, (id) => vectors.get(id), camera).segments,
}));
process.stdout.write(JSON.stringify({ dots, anchors, lines }));
"""


def geometry():
    return json.loads(subprocess.check_output(["node", "-e", SKY_PROJECTOR], cwd=ROOT))


def render(scene, font_path):
    from PIL import Image, ImageDraw, ImageFont

    width, height = 1200, 630
    scale = 2
    image = Image.new("RGB", (width, height))
    backdrop = image.load()
    for y in range(height):
        for x in range(width):
            light = max(0, 1 - ((x - 900) / 690) ** 2 - ((y - 350) / 540) ** 2)
            backdrop[x, y] = (7 + int(7 * light), 13 + int(13 * light), 28 + int(26 * light))
    image = image.resize((width * scale, height * scale))
    draw = ImageDraw.Draw(image)
    def font(size):
        return ImageFont.truetype(font_path, size * scale)
    def xy(x, y):
        return x * scale, y * scale

    for group in scene["lines"]:
        for one, two in group["segments"]:
            draw.line([xy(one["x"] + 500, one["y"]), xy(two["x"] + 500, two["y"])],
                      fill=(72, 117, 161), width=2 * scale)
    for x, y, magnitude, color in sorted(scene["dots"], key=lambda star: -star[2]):
        strength = max(0.18, min(1, (6.5 - magnitude) / 6.5))
        radius = 0.6 + strength * 4.0
        tint = (255, 206, 166) if color is not None and color > 1.0 else (200, 226, 255)
        fill = tuple(round(26 + (value - 26) * strength) for value in tint)
        if magnitude < 1:
            halo = radius + 3
            draw.ellipse([*xy(x - halo, y - halo), *xy(x + halo, y + halo)], fill=(35, 59, 91))
        draw.ellipse([*xy(x - radius, y - radius), *xy(x + radius, y + radius)], fill=fill)
    draw.line([xy(72, 172), xy(127, 172)], fill=(136, 190, 232), width=3 * scale)
    draw.text(xy(67, 202), "あの日の星空", font=font(68), fill=(246, 249, 255))
    draw.text(xy(71, 305), "生まれた日・好きな日時の", font=font(28), fill=(211, 230, 250))
    draw.text(xy(71, 345), "星空シミュレーター", font=font(32), fill=(211, 230, 250))
    draw.text(xy(71, 518), "東京  2026年1月15日  21:00", font=font(19), fill=(156, 188, 220))
    draw.text(xy(71, 555), "HYG v4.1 / Stellarium Modern   CC BY-SA 4.0", font=font(14), fill=(137, 171, 205))
    for star_id, label, dx, dy in [
        ("27919", "オリオン座", 9, -27),
        ("32263", "おおいぬ座", 17, 40),
    ]:
        x, y = scene["anchors"][star_id]
        draw.text(xy(x + dx, y + dy), label, font=font(21), fill=(181, 215, 246),
                  stroke_width=2 * scale, stroke_fill=(13, 22, 41))
    return image.resize((width, height), Image.Resampling.LANCZOS)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--font", default="/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc")
    parser.add_argument("--output", type=Path, default=ROOT / "docs/assets/ogp.jpg")
    parser.add_argument("--geometry", action="store_true", help="print the projection for numerical verification")
    args = parser.parse_args()
    scene = geometry()
    if args.geometry:
        print(json.dumps(scene))
        return
    render(scene, args.font).save(args.output, format="JPEG", quality=90, optimize=True, progressive=True)


if __name__ == "__main__":
    main()
