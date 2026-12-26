"""Check release HTML, sharing image, schema and source snapshots."""
import argparse
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
BASE = "https://gen-works.github.io/hoshizora/"
IMAGE = BASE + "assets/ogp.jpg"
SCHEMAS = ("WebSite", "WebApplication", "AboutPage", "Offer", "Person")
ARCHIVES = {
    "cities500": "0ba5b3422be6d918327cd12d517acff2b224ddde0157fa6f5f8a4226522e24d9",
    "NZ": "ac6b4bca198750b735967648c5fb1faa875cb3c16d4d6373e3586def636d1e27",
}


class Page(HTMLParser):
    def __init__(self, file):
        super().__init__()
        self.file = DOCS / file
        self.tags = []
        self.html = self.file.read_text(encoding="utf-8")
        self.feed(self.html)

    def handle_starttag(self, tag, attributes):
        self.tags.append((tag, dict(attributes)))

    def attributes(self, tag):
        return [attributes for name, attributes in self.tags if name == tag]

    def meta(self, **target):
        return [attributes["content"] for attributes in self.attributes("meta")
                if all(attributes.get(key) == value for key, value in target.items())]


def verify_pages():
    top, about, privacy = (Page(file) for file in ("index.html", "about/index.html", "privacy.html"))
    for page, url in [(top, BASE), (about, BASE + "about/")]:
        assert page.attributes("html") == [{"lang": "ja"}]
        assert len(page.attributes("h1")) == 1
        links = page.attributes("link")
        assert [a["href"] for a in links if a.get("rel") == "canonical"] == [url]
        assert len([a for a in links if a.get("rel") == "icon"]) == 2
        assert page.meta(property="og:url") == [url]
        assert page.meta(property="og:image") == [IMAGE]
        assert page.meta(property="og:image:width") == ["1200"]
        assert page.meta(property="og:image:height") == ["630"]
        assert page.meta(property="og:image:alt")
        assert page.meta(name="twitter:card") == ["summary_large_image"]
        description, = page.meta(name="description")
        assert page.meta(property="og:description") == [description]
        assert set(page.meta(itemprop="description")) == {description}
        title, = re.findall(r"<title>([^<]+)</title>", page.html)
        assert title.startswith("あの日の星空") and page.meta(property="og:title") == [title]
        assert all(word in description for word in ("生まれた日", "流星", "彗星"))
        assert not any(a.get("itemprop") in {"review", "aggregateRating"} for _, a in page.tags)
        assert all("noindex" not in value for value in page.meta(name="robots"))
        assert page.meta(name="referrer") == ["no-referrer"]
        for tag, attributes in page.tags:
            if tag not in {"a", "link", "script"}:
                continue
            target = attributes.get("href") or attributes["src"]
            parts = urlsplit(target)
            if not parts.scheme:
                assert (page.file.parent / parts.path).exists(), (page.file, target)
            else:
                assert parts.scheme in {"https", "mailto"}, (page.file, target)
    assert "無料シミュレーター</title>" in top.html
    assert 'id="time-travel"' in about.html
    assert not (DOCS / "_headers").exists()
    assert not (DOCS / "tools").exists()
    assert 'id="panel-review"' not in top.html and 'id="preview-controls"' not in top.html
    assert all("G-HBPGF5HYFC" not in file.read_text(encoding="utf-8")
               for file in DOCS.rglob("*") if file.suffix in {".js", ".html"})
    assert any(a.get("href") == "about/index.html" for a in top.attributes("a"))
    assert any(a.get("href") == "../index.html" for a in about.attributes("a"))
    verification, = top.meta(name="google-site-verification")
    assert verification.strip()
    assert 'name="google-site-verification"' in top.html.partition("</head>")[0]
    assert not about.attributes("script") and "gtag" not in about.html
    assert not privacy.attributes("script") and "gtag" not in privacy.html
    for page in (about, privacy):
        policy, = page.meta(**{"http-equiv": "Content-Security-Policy"})
        for directive in ("default-src", "script-src", "connect-src", "form-action", "frame-src"):
            assert f"{directive} 'none'" in policy
    assert not (DOCS / "robots.txt").exists()
    assert "<time datetime=\"2026-12-06\">2026年12月6日</time>" in privacy.html

    root = ET.parse(DOCS / "sitemap.xml").getroot()
    locations = [tag.text for tag in root.findall("{*}url/{*}loc")]
    assert locations == [BASE, BASE + "about/"], locations
    with Image.open(DOCS / "assets/ogp.jpg") as image:
        assert image.size == (1200, 630)
        image.verify()
    assert (DOCS / "assets/ogp.jpg").stat().st_size <= 300_000
    assert (DOCS / ".nojekyll").is_file()
    return top, about


def verify_schema(top, about, vocabulary):
    import extruct

    schema_url = "https://schema.org/"
    entries = {key for page in (top, about) for _, attrs in page.tags if (key := attrs.get("itemtype"))}
    assert entries == {schema_url + name for name in SCHEMAS}
    known = {entry["@id"] for entry in json.loads(vocabulary.read_bytes())["@graph"] if "@id" in entry}
    assert all("schema:" + name in known or schema_url + name in known for name in SCHEMAS)
    website, = extruct.extract(top.html, base_url=BASE, syntaxes=["microdata"])["microdata"]
    introduction, = extruct.extract(about.html, base_url=BASE + "about/", syntaxes=["microdata"])["microdata"]
    assert website["type"] == schema_url + "WebSite"
    assert introduction["type"] == schema_url + "AboutPage"
    for entry, url in [(website, BASE), (introduction, BASE + "about/")]:
        props = entry["properties"]
        assert props["name"] and props["description"] and props["url"] == url
        assert props["inLanguage"] == "ja"
        assert props["publisher"]["properties"]["name"] == "gen-works"
    app = website["properties"]["mainEntity"]
    assert app["type"] == schema_url + "WebApplication"
    assert app["properties"]["name"] == "あの日の星空"
    assert app["properties"]["url"] == BASE
    assert app["properties"]["offers"]["properties"] == {"price": "0", "priceCurrency": "JPY"}
    print("PASS: extracted WebSite, WebApplication and AboutPage against the Schema.org vocabulary.")


def geonames_location_id(source):
    try:
        url = urlsplit(source)
    except ValueError:
        return None
    # Reject extra URL components and characters silently stripped by urlsplit.
    if (
        url.scheme != "https"
        or url.hostname != "www.geonames.org"
        or url.netloc.lower() != url.hostname
        or source != f"https://{url.netloc}{url.path}"
    ):
        return None
    match = re.fullmatch(r"/([1-9][0-9]*)", url.path)
    return match.group(1) if match else None


def verify_geonames_urls():
    assert geonames_location_id("https://www.geonames.org/2188526") == "2188526"
    assert geonames_location_id("https://WWW.GeoNames.ORG/1") == "1"
    for source in (
        "http://www.geonames.org/2188526",
        "//www.geonames.org/2188526",
        "https://geonames.org/2188526",
        "https://www.geonames.org.example/2188526",
        "https://example.invalid/www.geonames.org/2188526",
        "https://www.geonames.org@example.invalid/2188526",
        "https://guest@www.geonames.org/2188526",
        "https://www.geonames.org:443/2188526",
        "https://www.geonames.org",
        "https://www.geonames.org/places/2188526",
        "https://www.geonames.org/2188526/",
        "https://www.geonames.org/0",
        "https://www.geonames.org/02188526",
        "https://www.geonames.org/2188526x",
        "https://www.geonames.org/２１８８５２６",
        "https://www.geonames.org/%32",
        "https://www.geonames.org/2188526?name=tekapo",
        "https://www.geonames.org/2188526?",
        "https://www.geonames.org/2188526#top",
        "https://www.geonames.org/2188526#",
        "https://www.geonames.org/218\t8526",
        "https://[www.geonames.org/2188526",
    ):
        assert geonames_location_id(source) is None, repr(source)
    print("PASS: GeoNames URLs require HTTPS, the exact host and a positive decimal place ID.")


def verify_sources(directory):
    raw = subprocess.check_output(["node", "-e",
        'require("./docs/assets/locations.js"); console.log(JSON.stringify(ObservationLocations.locations));'],
        cwd=ROOT)
    sites = json.loads(raw)
    geonames = {}
    for site in sites.values():
        if site["region"] in {"japan", "polar"}:
            continue
        location_id = geonames_location_id(site["source"])
        if location_id is None or location_id in geonames:
            raise ValueError(f"Invalid or duplicate GeoNames source for {site['id']}")
        geonames[location_id] = site
    verified = set()
    for archive_id, digest in ARCHIVES.items():
        file = directory / f"{archive_id}.zip"
        assert sha256(file.read_bytes()).hexdigest() == digest
        with ZipFile(file) as archive, archive.open(f"{archive_id}.txt") as raw_rows:
            for line in raw_rows:
                row = line.decode("utf-8").rstrip("\n").split("\t")
                if row[0] not in geonames or (archive_id == "NZ" and row[0] != "2188526"):
                    continue
                site = geonames[row[0]]
                assert site["latitude"] == float(row[4]) and site["longitude"] == float(row[5])
                assert row[6] == "P" and site["timeZone"] == row[17]
                assert site["elevation"] == (int(row[15]) if row[15] else None)
                verified.add(row[0])
    assert len(verified) == len(geonames) == 16
    for site in sites.values():
        if site["region"] == "japan":
            assert json.loads((directory / f'{site["id"]}.json').read_bytes())["elevation"] == site["elevation"]
    print("PASS: fixed GeoNames sources, 16 populated places, elevation column and five GSI results.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path)
    parser.add_argument("--schema-vocabulary", type=Path, help="Local Schema.org JSON-LD vocabulary, requires extruct")
    args = parser.parse_args()
    top, about = verify_pages()
    print("PASS: local links, canonical and OGP metadata, script-free about, CSP and sitemap.")
    verify_geonames_urls()
    if args.schema_vocabulary:
        verify_schema(top, about, args.schema_vocabulary)
    if args.source_dir:
        verify_sources(args.source_dir)


if __name__ == "__main__":
    main()
