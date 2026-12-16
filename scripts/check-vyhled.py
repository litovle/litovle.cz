"""Verify the imported municipal outlook in a Jekyll build."""

import argparse
import hashlib
import json
from pathlib import Path
from xml.etree import ElementTree

SECTION = "vyhled-2040"
SITEMAP_URL = f"https://litovle.cz/{SECTION}/"
SITEMAP_NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path, help="Jekyll output directory")
    parser.add_argument("--require-approval", action="store_true")
    args = parser.parse_args()
    outlook = args.site / SECTION
    manifest = json.loads((outlook / "manifest.json").read_text(encoding="utf-8"))
    expected = manifest["files"]
    actual = {
        file.relative_to(outlook).as_posix()
        for file in outlook.rglob("*")
        if file.is_file()
    } - {"manifest.json"}
    if actual != expected.keys():
        raise SystemExit(
            f"Outlook file inventory differs from manifest: "
            f"missing {sorted(expected.keys() - actual)}, extra {sorted(actual - expected.keys())}"
        )
    for name in sorted(actual):
        with (outlook / name).open("rb") as stream:
            checksum = hashlib.file_digest(stream, "sha256").hexdigest()
        if checksum != expected[name]["sha256"]:
            raise SystemExit(f"Outlook file differs from imported publication: {name}")

    home = (args.site / "index.html").read_text(encoding="utf-8")
    if f'href="/{SECTION}/"' not in home or "index.html" not in actual:
        raise SystemExit("Missing outlook entry point or homepage link")
    sitemap = ElementTree.parse(args.site / "sitemap-static.xml")
    urls = [loc.text for loc in sitemap.findall(f".//{SITEMAP_NS}loc")]
    if urls.count(SITEMAP_URL) != 1:
        raise SystemExit(f"Expected one sitemap entry for {SITEMAP_URL}")

    print(f"Verified {len(actual)} outlook files, the homepage link and the sitemap.")
    if args.require_approval:
        release = manifest.get("release") or {}
        digest = manifest.get("build_digest")
        if (
            manifest.get("status") != "approved_public_edition"
            or manifest.get("publisher_authorized") is not True
            or not digest
            or release.get("build_digest") != digest
        ):
            raise SystemExit("Owner approval is missing. Import the approved edition for this build.")


if __name__ == "__main__":
    main()
