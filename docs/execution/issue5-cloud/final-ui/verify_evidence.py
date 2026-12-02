#!/usr/bin/env python3
"""Read-only integrity and consistency checks for preserved controller UI evidence."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read(path):
    return json.loads(path.read_text())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--compare-originals", action="store_true")
    args = parser.parse_args()
    copies = read(HERE / "copy-manifest.json")
    assert copies["counts"] == {"copiedFiles": 80, "axSnapshots": 65,
                                "screenshots": 11, "frozenJson": 3,
                                "diagnosticHarness": 1}
    stored_paths = set()
    for row in copies["files"]:
        assert re.fullmatch(r"[A-Za-z0-9._/-]+", row["storedPath"])
        path = (ROOT / row["storedPath"]).resolve()
        assert path.is_relative_to(HERE) and path not in stored_paths
        stored_paths.add(path)
        data = path.read_bytes()
        assert sha(data) == row["sha256"] and len(data) == row["bytes"]
        if args.compare_originals:
            assert Path(row["sourcePath"]).read_bytes() == data
        if row["kind"] == "controller-actual-ui-screenshot":
            assert row["format"] == "JPEG" and data[:3] == b"\xff\xd8\xff"
    assert len(stored_paths) == 80
    for row in copies["existingReferences"]:
        data = (ROOT / row["storedPath"]).read_bytes()
        assert sha(data) == row["sha256"] and len(data) == row["bytes"]

    journeys = read(HERE / "journeys.raw.json")
    assert sha((HERE / "journeys.raw.json").read_bytes()) == "6f757ce2c24a3661f1fa92b22f6ec6041bfe5795551e59c9ac5aeb25c1d156e7"
    field = journeys["fieldOnlyRegression"]
    assert field["before"] == field["after"] and field["equal"] is True
    assert field["runNotInvoked"] is True
    result = journeys["narrowResults"]
    rect, view = result["rect"], result["viewport"]
    assert 0 <= rect["left"] < rect["right"] <= view["width"]
    assert 0 <= rect["top"] < rect["bottom"] <= view["height"]
    assert view == {"height": 844, "width": 390}

    bank = read(HERE / "program-bank-markers.json")
    assert bank["count"] == len(bank["observations"]) == 16
    contexts = set()
    for row in bank["observations"]:
        data = (ROOT / row["file"]).read_bytes()
        assert sha(data) == row["sha256"]
        assert row["visibleSourceAx"] in data.decode()
        assert "text entry area" in row["visibleSourceAx"]
        assert row["marker"] in row["visibleSourceAx"]
        contexts.add((row["family"], row["control"], row["language"]))
    expected = {(family, control, language)
                for family in ["mobile", "arm-articulated", "arm-parallel", "arm-articulated-long"]
                for control in ["simple", "arduino"] for language in ["python", "cpp"]}
    assert contexts == expected

    startup = read(HERE / "new-project.raw.json")
    assert sha((HERE / "new-project.raw.json").read_bytes()) == "ec7e43606ea147c6fc1e0eaf5771ebd03c28914ca89c23a6d587ab80a67f47ad"
    assert startup["field"]["dimensionsM"] == [1.2, 2.4]
    assert startup["field"]["gridM"] == 0.3 and startup["field"]["objects"] == 0
    text_sources = startup["sources"][:4]
    assert {row["mode"] for row in text_sources} == {
        "Python · простое", "C++ · простое", "Python · Arduino", "C++ · Arduino"}
    assert all(row["fields"] and all(field["value"] == "" for field in row["fields"])
               for row in text_sources)
    # No cardinality inference from duplicated palette/workspace Arduino labels.
    book = read(HERE / "book-journey.json")
    original_book = read(HERE / "book-journey.raw.json")
    assert sha((HERE / "book-journey.raw.json").read_bytes()) == "f98ff28eec9936fc75fda827de626bb5457af77481846d91b7495062add08cfc"
    assert set(book["checks"]) == set(original_book["checks"]) and len(book["checks"]) == 8
    for row in book["checks"].values():
        assert row["observed"] is True and row["origin"]
        for evidence in row["evidence"]:
            assert sha((ROOT / evidence["file"]).read_bytes()) == evidence["sha256"]
    assert book["dimensionsAndMass"]["observedPhases"] == ["drag", "Undo", "rotation"]

    source = read(HERE / "source-binding.json")
    program = "import {sourceManifest} from './scripts/workflow-lib.mjs'; process.stdout.write(JSON.stringify(sourceManifest()));"
    current = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", program], cwd=ROOT))
    assert current["digest"] == source["canonicalSourceDigest"] == "522784856a801d849c6ed95d033961ab6e7f9f0f1dfc5f203c78af6f899a3af2"
    assert len(current["files"]) == source["canonicalSourceInputs"] == 710
    build = read(ROOT / "assets/validation/standalone-v17.json")
    assert build["sourceSha256"] == current["files"] and build["sourceDigest"] == current["digest"]
    assert sha((ROOT / "src/main.js").read_bytes()) == source["mainSourceSha256"]
    html = (ROOT / "main.html").read_bytes()
    assert sha(html) == source["diskHtml"]["sha256"] == journeys["buildSha256"] == startup["buildSha256"]
    for key in ["fullSourceAndHtmlBinding", "currentBuildEvidence", "historicalBoundaries", "qaGuard", "imageInput"]:
        row = source[key]
        assert sha((ROOT / row["file"]).read_bytes()) == row["sha256"]
    assert source["qaGuard"]["measurementButtonUsed"] is False
    assert source["qaGuard"]["productSourceChanged"] is False
    history = read(HERE / "historical-evidence.json")
    for row in history["historicalUiEvidence"]:
        assert sha((ROOT / row["file"]).read_bytes()) == row["sha256"]
    bridge = history["s5ToCurrent"]
    patch = subprocess.check_output(
        ["git", "diff", "--binary", bridge["fromCommit"], bridge["toSourceCommit"],
         "--", "src/main.js", "src/project-saved-state-v25.js", "package.json"], cwd=ROOT)
    assert patch == (ROOT / bridge["patchFile"]).read_bytes()
    assert sha(patch) == bridge["patchSha256"]
    for row in bridge["unchangedSafetyModules"]:
        before = subprocess.check_output(["git", "show", bridge["fromCommit"] + ":" + row["file"]], cwd=ROOT)
        after = (ROOT / row["file"]).read_bytes()
        assert before == after and sha(after) == row["sha256"]

    print(json.dumps({
        "status": "BUNDLE_INTEGRITY_AND_OBSERVATION_CONSISTENCY_PASS",
        "copiedFiles": 80, "axSnapshots": 65, "screenshots": 11,
        "originalBytesCompared": args.compare_originals,
        "visibleBankContexts": 16, "emptyStartupTextSources": 4,
        "narrowResultsMeasuredBounds": "within390x844",
        "sourceInputs": 710, "sourceDigest": current["digest"],
        "historicalS3S5ReceiptsUnchanged": True,
        "bookOriginQualifications": "present for all8; no hidden pose assertion",
        "productTests": "NOT_RUN", "browserActionsByThisScript": "NONE",
        "gitWrites": "NONE", "ciMainAndPublication": "Separate controller stages"
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
