"""Extract the HYG v4.1 rows used by the browser. Run with Python 3."""
import argparse
import csv
import hashlib
import json
from pathlib import Path

SOURCE_SHA256 = "d9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd"
HEADER = """// Derived from HYG Database v4.1 by David Nash / Astronexus.
// CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/
// https://github.com/astronexus/HYG-Database/tree/c7f7f883fe678cc7680169a50ccd7dcc49b060ce/hyg/CURRENT
// Changes: selected stars at visual magnitude <= 6.5, excluded the Sun,
// selected columns, rounded angles, and converted unavailable distances to null.
// Fields: HYG id, RA and Dec (rad), proper motions (rad/year),
// distance (pc), visual magnitude, B-V color index, proper name.
globalThis.HYG_STARS = [\n"""


def catalog_entry(row):
    distance = float(row["dist"])
    return [
        int(row["id"]), round(float(row["rarad"]), 10), round(float(row["decrad"]), 10),
        round(float(row["pmrarad"]), 13), round(float(row["pmdecrad"]), 13),
        distance if distance < 100000 else None, float(row["mag"]),
        float(row["ci"]) if row["ci"] else None, row["proper"] or None,
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    if hashlib.sha256(args.source.read_bytes()).hexdigest() != SOURCE_SHA256:
        parser.error("The input does not match the pinned HYG v4.1 CSV.")

    with args.source.open(newline="", encoding="utf-8") as source:
        with args.output.open("w", encoding="utf-8", newline="\n") as output:
            output.write(HEADER)
            for row in csv.DictReader(source):
                if row["id"] == "0" or not row["mag"] or float(row["mag"]) > 6.5:
                    continue
                entry = catalog_entry(row)
                output.write(f"  {json.dumps(entry, ensure_ascii=False, separators=(',', ':'))},\n")
            output.write("];\n")


if __name__ == "__main__":
    main()
