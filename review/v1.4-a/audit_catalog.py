"""Build a Stage A-only inventory from fixed OpenNGC and HYG files."""
from argparse import ArgumentParser
from collections import Counter
import csv
import gzip
import hashlib
import json
from math import acos, atan, cos, degrees, radians, sin, tan
from pathlib import Path
import re

from lxml import html

OPENNGC = {
    "NGC.csv": "e78523ee0cf278d6e6baa74ea967b2e128f5a4567912d7be56620f860b93f63c",
    "addendum.csv": "c93f983dda6780b76b7b2e9271a856a892627710148a982ee98101a54c642fdd",
}
HYG = "d9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd"
FIELDS = ["Name", "Type", "RA", "Dec", "Const", "MajAx", "MinAx", "PosAng", "B-Mag", "V-Mag", "SurfBr"]
REPRESENTATIVE = {"NGC1952": "M1", "NGC6523": "M8", "NGC6205": "M13", "NGC0224": "M31",
                  "NGC1976": "M42", "NGC2632": "M44", "Mel022": "M45", "NGC6720": "M57",
                  "NGC0869": "二重星団 h", "NGC0884": "二重星団 χ", "NGC3372": "エータ・カリーナ星雲",
                  "NGC5139": "オメガ・ケンタウリ", "NGC0104": "きょしちょう座47",
                  "NGC2237": "ばら星雲", "NGC2239": "ばら星雲の中心星団",
                  "NGC2254": "NGC 2254", "ESO056-115": "大マゼラン雲", "NGC0292": "小マゼラン雲"}
LEGACY = {"NGC0224", "Mel022", "ESO056-115", "NGC0292"}
DIFFUSE_PILOT = {"NGC1952", "NGC6523", "NGC1976", "NGC6720", "NGC3372", "NGC6205", "NGC5139", "NGC0104"}
SPECT = re.compile(r"^([OBAFGKM])([0-9](?:\.[0-9])?)(Iab|Ia\+|Ia|Ib|VII|VI|IV|III|II|V)$", re.I)

def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()

def ensure(file, expected):
    assert digest(file) == expected, file

def num(text):
    return float(text) if text else None

def sexagesimal(text, scale):
    a, b, c = text.lstrip("+-").split(":")
    return (-1 if text.startswith("-") else 1) * (int(a) + int(b) / 60 + float(c) / 3600) * scale

def first_fov(size, pixels=3, short=390):
    return degrees(2 * atan(short * tan(radians(size / 120)) / pixels)) if size else None

def pixels(size, fov, short=390):
    return short * tan(radians(size / 120)) / tan(radians(fov / 2)) if size else None

def add_designations(caldwell_html):
    table, = [table for table in html.parse(str(caldwell_html)).xpath("//table")
              if "Caldwell number" in " ".join(table.xpath("./tbody/tr[1]//text()"))]
    designations = {}
    for row in table.xpath(".//tr"):
        cells = [" ".join(cell.text_content().split()) for cell in row.xpath("./td")]
        if not cells or not re.fullmatch(r"C\d+", cells[0]):
            continue
        matches = re.findall(r"(NGC|IC|Mel)\s+(\d+)", cells[1])
        designations[int(cells[0][1:])] = [f"{prefix}{int(n):0{3 if prefix == 'Mel' else 4}d}" for prefix, n in matches]
    assert len(designations) == 109
    assert designations[14] == ["NGC0869", "NGC0884"]
    assert designations[9] == designations[99] == []
    designations[9] = ["C009"]
    designations[99] = ["C099"]
    return designations

def main(opengnc, hyg, caldwell, out):
    out.mkdir(parents=True, exist_ok=True)
    source = {}
    for table, fingerprint in OPENNGC.items():
        file = opengnc / "database_files" / table
        ensure(file, fingerprint)
        for row in csv.DictReader(file.open(), delimiter=";"):
            source[row["Name"]] = dict(row, file=table)
    # Keep the unmatched Hyades entry in the review inventory; its astrometry
    # and size need a separate source before search is enabled.
    assert "Mel025" not in source
    source["Mel025"] = dict.fromkeys((*FIELDS, "NGC", "IC", "M", "Common names", "Sources"), "")
    source["Mel025"].update(Name="Mel025", Type="OCl", file="Caldwell crosswalk only", **{"Common names": "Hyades"})

    def resolve(code):
        row = source[code]
        if row["Type"] == "Dup":
            others = [f"{catalog}{name.strip().zfill(4)}" for catalog in ("NGC", "IC")
                      for name in row[catalog].split(",") if name.strip()]
            resolved = [name for name in others if name in source and source[name]["Type"] != "Dup"]
            assert len(resolved) == 1, (code, others)
            return resolved[0]
        return code

    messier = {}
    for row in source.values():
        if row["M"] and row["Name"] != "M102":
            n = int(row["M"])
            messier.setdefault(n, set()).add(resolve(row["Name"]))
    absent_messier = sorted(set(range(1, 111)) - messier.keys())
    # NASA's modern Messier catalogue identifies M102 as NGC 5866. Its
    # historical identification is disputed; record this as a proposed alias.
    assert absent_messier == [102]
    messier[102] = {"NGC5866"}
    caldwell_ids = add_designations(caldwell)
    identifiers = {}
    for prefix, numbers in [("M", messier), ("C", caldwell_ids)]:
        for n, names in sorted(numbers.items()):
            for name in sorted(names):
                actual = resolve(name)
                identifiers.setdefault(actual, set()).update({f"{prefix}{n}", name, actual})
    for code in REPRESENTATIVE:
        identifiers.setdefault(code, set()).add(code)

    selected = []
    for key, aliases in sorted(identifiers.items()):
        row = source[key]
        number_aliases = {f"{system}{name.strip().zfill(4)}" for system in ("NGC", "IC")
                          for name in row[system].split(",") if name.strip()}
        record = {field: row[field] or None for field in FIELDS}
        for field in ("MajAx", "MinAx", "PosAng", "B-Mag", "V-Mag", "SurfBr"):
            record[field] = num(row[field])
        has_position = bool(row["RA"] and row["Dec"] and row["Type"] not in ("NonEx", "Dup", "Other"))
        record.update(label=REPRESENTATIVE.get(key), aliases=sorted(aliases | number_aliases),
                      commonNames=row["Common names"].split(",") if row["Common names"] else [],
                      source=row["file"], notes=("NASA convention; historic identification disputed" if key == "NGC5866" else ""),
                      RAdeg=sexagesimal(row["RA"], 15) if row["RA"] else None,
                      Decdeg=sexagesimal(row["Dec"], 1) if row["Dec"] else None,
                      search=True, positionGuide=has_position, normal="Ver.1.3のみ" if key in LEGACY else "なし",
                      deep=("現行を継承" if key in LEGACY else "簡易描画の候補" if key in DIFFUSE_PILOT
                            else "情報・位置のみ" if has_position else "情報のみ"),
                      extra=("構成星ID/光度が必要" if row["Type"] in ("OCl", "GCl", "Cl+N") and key != "Mel022"
                             else "形や空の描画を確定する資料不足" if not record["MajAx"] else None),
                      fov3px=first_fov(record["MajAx"]), fov12px=first_fov(record["MajAx"], 12),
                      pixels=[pixels(record["MajAx"], fov) for fov in (72, 10, 5, 1, .5)],
                      sources="|".join(item for item in row["Sources"].split("|")
                                       if item.split(":")[0] in {*FIELDS, "RA", "Dec"}))
        selected.append(record)

    ensure(hyg, HYG)
    stars = []
    with hyg.open() as stream:
        for row in csv.DictReader(stream):
            if row["id"] == "0" or not row["mag"]:
                continue
            stars.append(row)
    standard = [s for s in stars if float(s["mag"]) <= 6.5]

    def coverage(rows):
        strict = [m for s in rows if (m := SPECT.fullmatch(s["spect"].strip()))]
        return {"count": len(rows), "distance": sum(0 < float(s["dist"]) < 100000 for s in rows),
                "ci": sum(bool(s["ci"]) for s in rows), "spectralText": sum(bool(s["spect"].strip()) for s in rows),
                "explicitSimpleMK": len(strict), "simpleMKs": dict(Counter(m[1] for m in strict)),
                "properNames": sum(bool(s["proper"]) for s in rows)}

    examples = [r for r in selected if r["label"]]
    apertures = {}
    for r in examples:
        if r["Type"] not in ("OCl", "GCl", "Cl+N") or not r["MajAx"]:
            continue
        ra, dec = radians(r["RAdeg"]), radians(r["Decdeg"])
        limit = cos(radians(r["MajAx"] / 120))
        stars_in_circle = []
        for s in stars:
            v = float(s["decrad"])
            if sin(v) * sin(dec) + cos(v) * cos(dec) * cos(float(s["rarad"]) - ra) >= limit:
                stars_in_circle.append(float(s["mag"]))
        apertures[r["Name"]] = [sum(m <= threshold for m in stars_in_circle) for threshold in (6.5, 8, 10, 12)]

    def valid_bright_diffuse(r):
        if not (r["MajAx"] and r["MinAx"] and r["MajAx"] >= r["MinAx"] > 0):
            return False
        bright = r["V-Mag"] is not None and r["V-Mag"] <= 11
        surface = r["Type"] == "G" and r["SurfBr"] is not None and r["SurfBr"] <= 23
        return r["Type"] in {"G", "PN", "SNR", "HII", "EmN", "RfN", "Neb", "Cl+N", "GCl"} and (bright or surface)

    def size(value):
        content = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()
        return [len(content), len(gzip.compress(content, mtime=0))]

    cols = ["Name", "label", "Type", "aliases", "commonNames", "RA", "Dec", "Const", "V-Mag", "B-Mag", "SurfBr",
            "MajAx", "MinAx", "PosAng", "search", "positionGuide", "normal", "deep", "fov3px", "fov12px", "extra",
            "source", "sources", "notes"]
    with (out / "candidates.csv").open("w", newline="", encoding="utf8") as f:
        writer = csv.DictWriter(f, cols, lineterminator="\n")
        writer.writeheader()
        for row in selected:
            values = {field: row[field] for field in cols}
            values["aliases"] = " ".join(values["aliases"])
            values["commonNames"] = " | ".join(values["commonNames"])
            for col in ("fov3px", "fov12px"):
                if values[col] is not None:
                    values[col] = round(values[col], 2)
            writer.writerow(values)

    info = {"sourceCounts": dict(Counter(row["file"] for row in source.values())),
            "sourceTypes": dict(Counter(row["Type"] for row in source.values())), "caldwellSourceSHA": digest(caldwell),
            "caldwellPhysicalRecords": sum(map(len, caldwell_ids.values())), "missingMessierBeforeSupplement": absent_messier,
            "messierWithMultiple": {n: sorted(items) for n, items in messier.items() if len(items) > 1},
            "canonicalCandidates": len(selected), "candidateTypes": dict(Counter(r["Type"] for r in selected)),
            "locationGuideHeld": [r["Name"] for r in selected if not r["positionGuide"]],
            "southernCandidates": sum(r["Decdeg"] is not None and r["Decdeg"] < 0 for r in selected),
            "missingFields": {field: sum(r[field] is None for r in selected)
                              for field in ("MajAx", "MinAx", "PosAng", "V-Mag", "B-Mag", "SurfBr")},
            "pilotCount": len(DIFFUSE_PILOT), "broadDiffuseCounts": dict(Counter(r["Type"] for r in selected if valid_bright_diffuse(r))),
            "hygSource": coverage(stars), "hygPublished": coverage(standard), "apertureCounts": apertures,
            "dataBytes": {"minimalNamedIndex": size([[r["Name"], r["aliases"], r["Type"], r["RAdeg"], r["Decdeg"], r["commonNames"]]
                                                    for r in selected]),
                          "coreMetadata": size([[r[key] for key in (*FIELDS, "sources")] for r in selected]),
                          "HYGPublishedSpectStrings": size([[int(s["id"]), s["spect"]] for s in standard if s["spect"]]),
                          "HYGNamedSpectStrings": size([[int(s["id"]), s["spect"]] for s in standard if s["proper"] and s["spect"]])},
            "representative": examples}
    (out / "catalog.json").write_text(json.dumps(info, ensure_ascii=False, indent=2) + "\n")
    print(f"{len(selected)} unique candidate records; {len(examples)} representative. Saved to {out}.")

if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    for name in ("opengnc", "hyg", "caldwell", "out"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    main(args.opengnc, args.hyg, args.caldwell, args.out)
