#!/usr/bin/env python3
"""Derive a bounded descriptive report; --check is read-only and reruns no browser."""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BASELINE = "c35eaab34f22d5e8e91525e6a32016f8fada0854025b9ffb6781bbe5e7ebf629"
CANDIDATE = "c4c308fa21e1b40e486e52a34b5e011f8d0d228a03564c6dd617cb277f70beba"
FIELDS = ["2.4x1.2", "5x5", "10x10"]
STATES = ["idle", "idleClosed", "running"]
ACTIONS = ["orbit", "hideObservers", "openObservers", "code", "input", "run", "pause", "twice"]


def load(name):
    return json.loads((ROOT / name).read_text())


def sha(data):
    return hashlib.sha256(data).hexdigest()


def delta(before, after):
    return {"beforeMs": round(before, 3), "afterMs": round(after, 3),
            "differenceMs": round(after - before, 3),
            "changePercent": round((after / before - 1) * 100, 3)}


def build():
    before = load("perf-v28-final-env.json")
    after = load("perf-v29-exact-final.json")
    assert before["fileHash"] == BASELINE and after["fileHash"] == CANDIDATE
    assert before["viewport"] == after["viewport"] == [1280, 800]
    assert before["dpr"] == after["dpr"] == 1
    assert before["browser"] == after["browser"] == "158.0.8127.0"
    assert [s["size"] for s in before["scenes"]] == [s["size"] for s in after["scenes"]] == FIELDS
    windows, actions = [], []
    for a, b in zip(before["scenes"], after["scenes"]):
        assert not a["errors"] and not b["errors"]
        assert a["renderer"] == b["renderer"] and "SwiftShader" in a["renderer"]
        assert list(a["actions"]) == list(b["actions"]) == ACTIONS
        for state in STATES:
            assert a[state]["n"] == b[state]["n"] == 25
            windows.append({"field": a["size"], "state": state, "samplesEach": 25,
                            "p50": delta(a[state]["median"], b[state]["median"]),
                            "p95": delta(a[state]["p95"], b[state]["p95"])})
        for action in ACTIONS:
            actions.append({"field": a["size"], "action": action,
                            **delta(a["actions"][action], b["actions"][action])})

    startup = load("startup-v29-exact-final.json")
    assert startup["html"] == CANDIDATE and startup["passed"] and not startup["errors"]
    first, cycle1, cycle5 = startup["snapshots"]
    assert [s["label"] for s in startup["snapshots"]] == ["first field", "return to field 1", "return to field 5"]
    startup_delta = {"listeners": cycle5["dom"]["jsEventListeners"] - cycle1["dom"]["jsEventListeners"],
                     "documents": cycle5["dom"]["documents"] - cycle1["dom"]["documents"],
                     "nodes": cycle5["dom"]["nodes"] - cycle1["dom"]["nodes"],
                     "usedHeapBytes": cycle5["heap"]["usedSize"] - cycle1["heap"]["usedSize"],
                     "visibleCanvases": cycle5["visibleCanvases"] - cycle1["visibleCanvases"]}
    historical_startup = load("startup-v28-historical.json")
    assert historical_startup["html"] == BASELINE

    drag = load("drag-v29-exact-final.json")
    assert drag["html"] == CANDIDATE
    assert [s["size"] for s in drag["cases"]] == ["empty", "5m", "campus"]
    exports = []
    for case, dimensions, count in zip(drag["cases"], [[1.2, 2.4], [5, 5], [10, 10]], [0, 0, 58]):
        assert case["passed"] and not case["errors"] and case["field"] == dimensions
        assert case["initialObjects"] == count and case["finalObjects"] == count + 1
        docs = []
        for state in ["before", "after"]:
            binding = case[state]
            assert Path(binding["path"]).name == binding["path"]
            data = (ROOT / binding["path"]).read_bytes()
            assert len(data) == binding["bytes"] and sha(data) == binding["sha256"]
            docs.append(json.loads(data))
            exports.append(binding)
        previous, current = docs
        assert [previous["field"]["width"], previous["field"]["depth"]] == dimensions
        assert previous["field"] == current["field"]
        old_ids = {item["id"] for item in previous["objects"]}
        added = [item for item in current["objects"] if item["id"] not in old_ids]
        assert len(added) == 1 and len(current["objects"]) == len(previous["objects"]) + 1
        item = added[0]
        assert item["id"] == case["objectId"] and item["variantId"] == case["variantId"] == "ball-pool-50"
        assert item["type"] == "ball" and item["radius"] == case["radius"] == .025
        assert [item["x"], item["y"], item["z"]] == case["pose"]

    bridge = load("historical-drag-source-bridge.json")
    assert bridge["currentHtmlSha256"] == CANDIDATE and bridge["allSelectedPathsByteEqual"]
    assert len(bridge["rendererAndInteractionBindings"]) == 18
    assert all(row["byteEqual"] and row["baselineBlob"] == row["candidateBlob"] for row in bridge["rendererAndInteractionBindings"])
    return {
        "schemaVersion": 1,
        "status": "DESCRIPTIVE_NATIVE_OBSERVATION_COMPLETE",
        "baselineHtmlSha256": BASELINE,
        "candidateHtmlSha256": CANDIDATE,
        "environment": {"browser": before["browser"], "viewport": before["viewport"], "dpr": before["dpr"],
                        "renderer": before["scenes"][0]["renderer"], "hardwareGpuClaim": False},
        "pairedRafCadenceWindows": windows,
        "pairedActionLatencies": actions,
        "startupCandidate": {"millisecondsToCanvas": startup["millisecondsToCanvas"], "snapshots": startup["snapshots"],
                             "cycle1To5Delta": startup_delta,
                             "listenerGrowthNotObservedInThisWindow": startup_delta["listeners"] == 0,
                             "allResourceLeaksRuledOut": False},
        "freshCandidateDrag": {"cases": drag["cases"], "exportsVerified": exports,
                               "directRatioToHistoricalDragValid": False},
        "historicalStartup": {"source": "startup-v28-historical.json", "sameRestoredEnvironment": False,
                              "timingSpeedupComparisonValid": False,
                              "cycle1Listeners": historical_startup["snapshots"][1]["dom"]["jsEventListeners"],
                              "cycle5Listeners": historical_startup["snapshots"][2]["dom"]["jsEventListeners"]},
        "historicalDrag": {"sources": ["historical-drag-v28.json", "historical-drag-v29.json"],
                           "bridge": "historical-drag-source-bridge.json", "equalSelectedSourceFiles": 18,
                           "retaggedAsFinalCandidate": False},
        "completed": ["Nine 25-sample RAF windows per version and 24 timed UI actions per version on all three requested fields",
                      "Exact final HTML startup and five complete Program/Robot/Electronics/Field cycles",
                      "Exact final HTML native catalog drag on all three fields, with six actual UI-exported field documents"],
        "limitations": ["One sequential A then B observation per field/state; canonical gate shares the cloud CPU and no statistical confidence interval is available",
                        "RAF cadence is not callback CPU work, GPU completion or measured presentation throughput; no general FPS or hardware claim",
                        "Quantiles are the original runner's 25-sample summaries; individual timestamps were not retained and are not reconstructed",
                        "Each action is one elapsed automation operation plus two RAFs; no p95 action latency is available; input uses whole-text fill",
                        "Idle is measured without added warm-up; initial view layouts and scene/camera geometry are not separately normalized",
                        "Some candidate timings are worse, including small-field closed-view RAF cadence and small-field orbit/hide/code/run",
                        "Native startup historical baseline predates restored environment; startup timing comparison is not paired",
                        "DOM counters include browser internals; stable listeners do not rule out other retained nodes, heap or GPU resources",
                        "Fresh final drag records its exact gesture; old drag trajectory/hold were unavailable, so old/new drag timing ratios are not claimed",
                        "No physical touch, owner's GPU, stable 30/60 FPS target or broad speedup is established"]
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = build()
    payload = (json.dumps(result, ensure_ascii=False, indent=2) + "\n").encode()
    output = ROOT / "comparison.json"
    if args.check:
        assert output.read_bytes() == payload, "comparison.json differs from deterministic recomputation"
        manifest_path = ROOT / "artifact-manifest.json"
        if manifest_path.exists():
            manifest = load(manifest_path.name)
            for binding in manifest["artifactFiles"]:
                data = (ROOT / binding["path"]).read_bytes()
                assert len(data) == binding["bytes"] and sha(data) == binding["sha256"], binding["path"]
    else:
        output.write_bytes(payload)
    print(json.dumps({"status": "PASS", "readOnly": args.check, "pairedWindows": len(result["pairedRafCadenceWindows"]),
                      "pairedActions": len(result["pairedActionLatencies"]), "exportedFieldFiles": 6,
                      "candidateDragCases": 3, "comparisonSha256": sha(payload)}))


if __name__ == "__main__":
    main()
