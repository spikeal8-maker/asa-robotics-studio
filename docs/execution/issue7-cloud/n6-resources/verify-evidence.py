#!/usr/bin/env python3
"""Read-only arithmetic, provenance and bounded-resource validation for N6."""
import hashlib
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
repo = HERE.parents[2]


def load(name):
    return json.loads((HERE / name).read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def near(actual, expected):
    assert math.isclose(actual, expected, rel_tol=1e-12, abs_tol=1e-10), (actual, expected)


def distribution(values):
    ordered = sorted(values)
    return dict(n=len(values), min=min(values), median=ordered[math.ceil(.5 * len(values)) - 1], p95=ordered[math.ceil(.95 * len(values)) - 1], max=max(values), mean=sum(values) / len(values))


manifest = load("source-snapshots.json")
source_count = 0
for label, snapshot in manifest["snapshots"].items():
    for name, binding in snapshot["files"].items():
        path = HERE / "snapshots" / label / name
        assert path.stat().st_size == binding["bytes"]
        assert digest(path) == binding["sha256"], str(path)
        source_count += 1
preservation = load("initial-preservation.json")
for name, expected in preservation["preserve"].items():
    assert digest(repo / name) == expected, name

result = load("resource-qa-result.json")
assert result["harnessSha256"] == digest(HERE / "run-resource-qa.mjs")
assert result["sourceSnapshotsSha256"] == digest(HERE / "source-snapshots.json")
assert result["passed"] == len(result["checks"]) == 11 and result["failed"] == 0
assert all(check["passed"] for check in result["checks"])
assert result["checks"][-1]["evidence"] == {"snapshotFiles": source_count, "preservedWorkingFiles": len(preservation["preserve"]), "drift": []}
assert result["checks"][0]["evidence"]["facts"] == 21
assert result["checks"][2]["evidence"]["hiddenSummaryStillUpdated"] is True
assert len(result["hudMeasurements"]) == 4
for measurement in result["hudMeasurements"]:
    assert len(measurement["raw"]) == 27
    assert measurement["measurementBatches"] == 9 and measurement["updatesPerBatch"] == 60
    for label, recorded in measurement["summary"].items():
        rows = [r for r in measurement["raw"] if r["label"] == label]
        assert sorted(r["batch"] for r in rows) == list(range(9))
        for row in rows:
            assert row["updates"] == 60
            near(row["perUpdateElapsedMs"], row["elapsedMs"] / 60)
            near(row["perUpdateProcessCpuMs"], row["processCpuMs"] / 60)
        for metric in ["perUpdateElapsedMs", "perUpdateProcessCpuMs"]:
            expected = distribution([row[metric] for row in rows])
            for key, value in expected.items():
                near(recorded[metric][key], value)

assert len(result["sceneResources"]) == 4
for resource in result["sceneResources"]:
    for hidden in resource.get("visibility", []):
        assert hidden["hiddenFrames"] == hidden["hiddenPoseUpdates"] == 0
        assert hidden["hiddenSetStateCalls"] == 80
        assert hidden["resumedFrames"] == hidden["pendingAfterResume"] == 1
    if "repeatCycles" in resource:
        assert len(resource["repeatCycles"]) == 16
        for cycle in resource["repeatCycles"]:
            assert all(value == 0 for value in cycle["disposed"].values())
            assert cycle["active"]["pendingRaf"] == 1
for measurement in result["sceneMeasurements"]:
    assert len(measurement["raw"]) == 10
    for label, recorded in measurement["summary"].items():
        rows = [r for r in measurement["raw"] if r["label"] == label]
        assert len(rows) == 5
        for row in rows:
            assert row["frames"] == 4 and row["renderer"] == "canvas3d"
            near(row["perFrameElapsedMs"], row["elapsedMs"] / 4)
            near(row["perFrameProcessCpuMs"], row["processCpuMs"] / 4)
        for metric in ["perFrameElapsedMs", "perFrameProcessCpuMs"]:
            for key, value in distribution([row[metric] for row in rows]).items():
                near(recorded[metric][key], value)

isolated = load("isolated-top-result.json")
assert isolated["scriptSha256"] == digest(HERE / "isolated-top-probe.mjs")
assert isolated["sourceManifestSha256"] == digest(HERE / "source-snapshots.json")
assert len(isolated["pairs"]) == 2 and len(isolated["runs"]) == 4
for pair in isolated["pairs"]:
    before = next(run for run in isolated["runs"] if run["pair"] == pair["pair"] and run["label"] == "baseline")
    after = next(run for run in isolated["runs"] if run["pair"] == pair["pair"] and run["label"] == "candidate")
    for run in [before, after]:
        assert run["warmupFrames"] == run["timedFrames"] == len(run["raw"]) == 8
        near(run["meanElapsedMs"], sum(row["elapsedMs"] for row in run["raw"]) / 8)
        near(run["meanProcessCpuMs"], sum(row["processCpuMs"] for row in run["raw"]) / 8)
        assert run["pendingAfterDispose"] == 0
    for a, b in zip(before["raw"], after["raw"]):
        for key in ["pixelsSha256", "canvas", "triangles", "calls", "cameraPosition", "cameraTarget", "renderer"]:
            assert a[key] == b[key], key
    assert pair["pixelsAndGeometryIdentical"]
    near(pair["elapsedChangePercent"], (after["meanElapsedMs"] / before["meanElapsedMs"] - 1) * 100)
for row in load("source-equivalence.json")["unchanged"]:
    for label in ["baseline", "candidate"]:
        assert manifest["snapshots"][label]["files"][row["path"]]["sha256"] == row["sha256"]

print(json.dumps({"passed": True, "sourceFiles": source_count, "preservedFiles": len(preservation["preserve"]), "checks": 11, "hudBatches": 108, "jointSceneBatches": 20, "isolatedPairs": 2, "nativeBrowserRun": False, "writes": False}, indent=2))
