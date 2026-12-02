#!/usr/bin/env python3
"""Read-only check of the actual package browser contract and observed geometry."""
import ast
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
REPORT = "qa/responsive-layout-v24.json"
PIN = "5a9f22aebb917eceff6c454fc4ab648a164566bb"
EXPECTED_RAW = "00f65325f762ed2e983711aea59523f737cb7c5b5c050bb3d14866c5763e503c"
EXPECTED_SOURCE = "522784856a801d849c6ed95d033961ab6e7f9f0f1dfc5f203c78af6f899a3af2"
EXPECTED_HTML = "8ad907cf54970f3a51bf614c8d6766543c04a78525c4066841230bbbf023ef72"
EXPECTED_MAIN = "dbd4d30395fd49fe58a5df457a80f66e35870b20945f9877dafc86ce0e664d1d"
EXPECTED_HTTP = "bf9626146d06aa1642435e964e08da0b4f738a40c1d9ba17cd38f4cd2c24cb99"
EXPECTED_PACKAGER = "1b8b4d72eb2efdf31cc2cfc9285a146bb8d38cb3fbbbca74e75ecbe6e76a3992"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_json(path):
    return json.loads(path.read_text())


def source_manifest():
    program = "import {sourceManifest} from './scripts/workflow-lib.mjs'; process.stdout.write(JSON.stringify(sourceManifest()));"
    return json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", program], cwd=ROOT))


def assigned_name(node, name):
    return isinstance(node, ast.Assign) and any(
        isinstance(target, ast.Name) and target.id == name for target in node.targets)


def positive_number(value):
    return type(value) in (int, float) and math.isfinite(value) and value > 0


def valid_rect(rect):
    assert set(["left", "right", "top", "bottom", "width", "height"]).issubset(rect)
    assert all(type(rect[key]) in (int, float) and math.isfinite(rect[key])
               for key in ["left", "right", "top", "bottom", "width", "height"])
    assert positive_number(rect["width"]) and positive_number(rect["height"])
    assert abs(rect["right"] - rect["left"] - rect["width"]) < 0.000001
    assert abs(rect["bottom"] - rect["top"] - rect["height"]) < 0.000001


def main():
    report_bytes = (ROOT / REPORT).read_bytes()
    report = json.loads(report_bytes)
    raw_bytes = (HERE / "raw-cases.json").read_bytes()
    assert sha(raw_bytes) == EXPECTED_RAW
    raw = json.loads(raw_bytes)
    assert len(raw) == len(report["cases"]) == report["checks"] == report["passed"] == 11
    assert report["failed"] == 0
    assert report["physicalDeviceTest"] is False and report["gpuMeasurement"] is False
    current = source_manifest()
    assert current["digest"] == report["sourceDigest"] == EXPECTED_SOURCE
    assert current["files"] == report["sourceSha256"] and len(current["files"]) == 710
    plan = read_json(ROOT / "docs/execution/issue5-cloud/sites-final-preparation/plan-5a9f22a-readonly.json")
    assert plan["material"]["sourceCommit"] == PIN
    assert plan["material"]["sourceManifest"] == current["files"]

    # Execute only the unchanged nested provenance helper and the exact browser
    # section of the real packager. No packaging, product tests or Git writes.
    packager_path = ROOT / "qa/package-v17.py"
    packager_bytes = packager_path.read_bytes()
    assert sha(packager_bytes) == EXPECTED_PACKAGER
    module = ast.parse(packager_bytes, filename=str(packager_path))
    package = next(node for node in module.body
                   if isinstance(node, ast.FunctionDef) and node.name == "package")
    hashes_function = next(node for node in package.body
                           if isinstance(node, ast.FunctionDef) and node.name == "hashes")
    start = next(index for index, node in enumerate(package.body)
                 if assigned_name(node, "browser"))
    stop = next(index for index, node in enumerate(package.body[start:], start)
                if assigned_name(node, "spec"))
    actual_nodes = [hashes_function] + package.body[start:stop]
    assert len(package.body[start:stop]) == 5
    actual_contract = ast.Module(body=actual_nodes, type_ignores=[])

    def blob(path):
        assert path == REPORT or path in report["sourceSha256"]
        full = (ROOT / path).resolve()
        assert full.is_relative_to(ROOT)
        return full.read_bytes()

    context = {"blob": blob, "sha": sha, "re": re, "json": json, "revision": 24}
    exec(compile(ast.fix_missing_locations(actual_contract),
                 str(packager_path) + ":actual-browser-contract", "exec"), context)

    controls = 0
    gallery_cards = 0
    galleries = []
    for index, (case, observed) in enumerate(zip(report["cases"], raw)):
        assert case["rawCaseIndex"] == index
        restored = {key: value for key, value in case.items()
                    if key not in {"rawCaseIndex", "withinViewportScope"}}
        assert restored == observed, "Raw observation changed"
        view = case["viewport"]
        assert positive_number(view["width"]) and positive_number(view["height"])
        assert case["bodyScrollWidth"] <= view["width"]
        assert case["documentScrollWidth"] <= view["width"]
        assert case["horizontalPageOverflow"] is False and case["withinViewport"] is True
        if "cards" in case:
            assert len(case["cards"]) == 37
            assert len({card["label"] for card in case["cards"]}) == 37
            rows = {}
            for card in case["cards"]:
                rect = card["rect"]
                valid_rect(rect)
                assert rect["left"] >= 0 and rect["right"] <= view["width"]
                rows.setdefault(rect["top"], []).append(rect["left"])
            expected_columns = 4 if view["width"] == 1280 else 2
            assert case["columns"] == max(map(len, rows.values())) == expected_columns
            assert "horizontally" in case["withinViewportScope"]
            assert any(card["rect"]["bottom"] > view["height"] for card in case["cards"])
            gallery_cards += len(case["cards"])
            galleries.append({"kind": case["kind"], "cards": 37,
                              "columns": expected_columns,
                              "withinViewportScope": "horizontal-card-bounds"})
        else:
            assert [item["label"] for item in case["nav"]] == [
                "Поле", "Робот", "Электроника", "Программа"]
            assert [item["label"] for item in case["actions"]] == [
                "Сохранить", "Запуск", "Пауза", "Сброс"]
            widths = [item["rect"]["width"] for item in case["nav"]]
            assert max(widths) - min(widths) < 0.000001
            for item in case["nav"] + case["actions"]:
                rect = item["rect"]
                valid_rect(rect)
                assert rect["left"] >= 0 and rect["right"] <= view["width"]
                assert rect["top"] >= 0 and rect["bottom"] <= view["height"]
            assert "fully" in case["withinViewportScope"]
            controls += len(case["nav"]) + len(case["actions"])
    assert controls == 64 and gallery_cards == 111 and len(galleries) == 3

    history_path = HERE / "historical-responsive-layout-v24-5a9f22a.json"
    history_bytes = history_path.read_bytes()
    committed_history = subprocess.check_output(
        ["git", "show", PIN + ":" + REPORT], cwd=ROOT)
    assert history_bytes == committed_history
    assert sha(history_bytes) == "4814088607d2ef614b66118dc0ce6847badb129ff56511c868a175f759dd3fbb"
    historical = json.loads(history_bytes)
    assert historical["checks"] == 111 and historical["buildSha256"] != EXPECTED_HTML

    binding = read_json(HERE / "source-binding.json")
    assert binding["canonicalSourceDigest"] == EXPECTED_SOURCE
    assert binding["runtimeInputChanges"] == []
    browser_manifest_path = ROOT / binding["browserLoadedManifest"]["file"]
    browser_manifest_bytes = browser_manifest_path.read_bytes()
    assert sha(browser_manifest_bytes) == binding["browserLoadedManifest"]["sha256"]
    browser_manifest = json.loads(browser_manifest_bytes)
    assert browser_manifest["digest"] == binding["browserLoadedManifest"]["digest"]
    recomputed_changes = [{"path": path,
                           "browserBuild": browser_manifest["files"].get(path),
                           "current": current["files"].get(path)}
                          for path in sorted(set(browser_manifest["files"]) | set(current["files"]))
                          if browser_manifest["files"].get(path) != current["files"].get(path)]
    assert recomputed_changes == binding["manifestChangesSinceBrowserBuild"]
    assert all(row["path"].startswith("qa/")
               for row in binding["manifestChangesSinceBrowserBuild"])
    build_bytes = (HERE / "current-build-record.json").read_bytes()
    assert build_bytes == (ROOT / "assets/validation/standalone-v17.json").read_bytes()
    build = json.loads(build_bytes)
    assert build["sourceSha256"] == current["files"]
    assert build["sourceDigest"] == current["digest"]
    html = (ROOT / "main.html").read_bytes()
    assert sha(html) == build["htmlSha256"] == report["buildSha256"] == EXPECTED_HTML
    assert sha((ROOT / "src/main.js").read_bytes()) == EXPECTED_MAIN
    suffix = (HERE / "live-server-suffix.txt").read_bytes()
    assert sha(suffix) == binding["previewInjection"]["sha256"]
    close = html.rfind(b"</body>")
    assert close >= 0 and suffix.endswith(html[close:])
    response = html[:close] + suffix
    assert sha(response) == binding["servedHtml"]["sha256"] == EXPECTED_HTTP
    assert len(response) - len(html) == binding["previewInjection"]["addedBytes"] == 1212

    screenshots = read_json(HERE / "screenshot-manifest.json")
    assert len(screenshots["images"]) == 9
    for row in screenshots["images"]:
        data = (ROOT / row["storedPath"]).read_bytes()
        assert sha(data) == row["sha256"] and len(data) == row["bytes"]
        assert data[:3] == b"\xff\xd8\xff" and row["format"] == "JPEG"
        assert row["renamedWithoutReencoding"] is True
    ax_bytes = (HERE / "results-presence.ax.txt").read_bytes()
    assert sha(ax_bytes) == report["resultsPresence"]["sha256"]
    assert all(text in ax_bytes.decode() for text in report["resultsPresence"]["text"])
    assert report["resultsPresence"]["bounds"].startswith("NOT_MEASURED")
    assert source_manifest() == current, "Source drift during validation"
    assert (ROOT / REPORT).read_bytes() == report_bytes, "Report changed during validation"

    print(json.dumps({
        "status": "BROWSER_SCHEMA_SOURCE_GEOMETRY_PASS",
        "report": REPORT, "reportSha256": sha(report_bytes),
        "rawCasesSha256": sha(raw_bytes), "cases": 11,
        "viewports": sorted({(case["viewport"]["width"], case["viewport"]["height"])
                             for case in report["cases"]}),
        "actualPackagerBrowserContract": "PASS",
        "packagerSha256": EXPECTED_PACKAGER,
        "sourceFreshness": {"inputs": 710, "digest": current["digest"], "status": "PASS"},
        "measuredControlRectangles": controls, "measuredGalleryCardRectangles": gallery_cards,
        "galleries": galleries, "historicalBytesPreserved": True,
        "screenshots": 9, "results": "AX presence only; bounds not measured",
        "servedResponseReconstruction": "PASS",
        "completePackageRun": "NOT_RUN",
        "productTests": "NOT_RUN",
        "physicalDeviceTest": False, "gpuMeasurement": False,
        "meaning": "Preparation validation only; clean committed packaging, complete UI acceptance, CI and release remain separate."
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
