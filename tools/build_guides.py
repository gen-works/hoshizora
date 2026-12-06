"""Extract Stellarium Modern HIP paths and join them to HYG v4.1."""
import argparse
import csv
import hashlib
import json
from pathlib import Path

from build_catalog import SOURCE_SHA256, catalog_entry

ROOT = Path(__file__).resolve().parent
STELLARIUM_SHA256 = "1f2f5ffd6c9e25a7d0dcfdbf1f756e2db03dd3b8ed4ec016a2839b09f6b0fe1e"
HEADER = """// Stellarium team, Modern sky culture, text and data CC BY-SA 4.0.
// https://github.com/Stellarium/stellarium/tree/8149c83cd436133d50b093721e875d8027da50ad/skycultures/modern
// Only the constellation identifiers and line paths are reproduced.
// HIP endpoints are linked to HYG Database v4.1 IDs (David Nash / Astronexus, CC BY-SA 4.0).
// Two endpoint stars fainter than 6.5 are packed here using the HYG catalog schema.
// Japanese constellation names follow NAOJ; star names are HYG names in Japanese.
// https://creativecommons.org/licenses/by-sa/4.0/
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("hyg", type=Path)
    parser.add_argument("modern", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    for path, digest in [(args.hyg, SOURCE_SHA256), (args.modern, STELLARIUM_SHA256)]:
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            parser.error(f"The input does not match the pinned file: {path}")

    with args.hyg.open(newline="", encoding="utf-8") as source:
        rows = list(csv.DictReader(source))
    hip = {int(row["hip"]): row for row in rows if row["hip"]}
    modern = json.loads(args.modern.read_text(encoding="utf-8"))
    constellation_names = json.loads((ROOT / "data/constellation-names-ja.json").read_text())
    star_names = json.loads((ROOT / "data/star-names-ja.json").read_text())
    constellations = []
    extras = {}
    for constellation in modern["constellations"]:
        code = constellation["id"].split()[-1]
        paths = []
        for source_path in constellation["lines"]:
            ids = []
            for hip_id in source_path:
                row = hip[hip_id]
                star_id = int(row["id"])
                ids.append(star_id)
                if float(row["mag"]) > 6.5:
                    extras[star_id] = catalog_entry(row)
            paths.append(ids)
        constellations.append({"code": code, "name": constellation_names[code], "paths": paths})

    names = {row["proper"]: int(row["id"]) for row in rows
             if row["proper"] in star_names and float(row["mag"]) <= 6.5}
    if set(star_names) != set(names):
        parser.error(f"Names absent from the plotted HYG catalog: {set(star_names) - set(names)}")
    data = {
        "constellations": constellations,
        "extraStars": list(extras.values()),
        "starNames": {str(names[name]): japanese for name, japanese in star_names.items()},
    }
    args.output.write_text(
        HEADER + "globalThis.SKY_GUIDE_DATA = "
        + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
