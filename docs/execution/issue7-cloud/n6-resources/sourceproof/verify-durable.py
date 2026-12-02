#!/usr/bin/env python3
"""Read-only validation of the durable N6 copy and updated N7 map."""
import hashlib
import json
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
DOCS = ROOT / "docs/execution/issue7-cloud"


def load(p):
    return json.loads(p.read_text())


def check(path, expected):
    data = path.read_bytes()
    assert len(data) == expected["bytes"], str(path)
    assert hashlib.sha256(data).hexdigest() == expected["sha256"], str(path)


transfer = load(HERE / "copy-receipt.json")
assert transfer["files"] == len(transfer["copiedExact"]) == 29
assert transfer["bytes"] == 407320
for record in transfer["copiedExact"]:
    target = ROOT / record["path"]
    check(target, record)
    original = Path(record["origin"])
    if original.exists():
        assert target.read_bytes() == original.read_bytes(), str(target)
packet = load(DOCS / "n6-resources/handoff.json")
for name, record in packet["artifactFiles"].items():
    check(DOCS / "n6-resources" / name, record)
assert len(packet["artifactFiles"]) == 21
assert not (DOCS / "n6-resources/snapshots").exists()
review = load(DOCS / "n6-resources/independent-review.json")
assert review["origin"] == "reviewer-message"
assert review["packet"]["handoffSha256"] == hashlib.sha256((DOCS / "n6-resources/handoff.json").read_bytes()).hexdigest()

before = load(HERE / "before-preservation-addendum.json")
current = load(DOCS / "preservation-addendum.json")
proof = load(HERE / "addendum-update-proof.json")
for key in ["sourceSnapshots", "inheritedBaseline", "programContract", "controllerBrowserObservation"]:
    assert current[key] == before[key], key
for row in before["preservationMap"]:
    updated = next(item for item in current["preservationMap"] if item["id"] == row["id"])
    assert updated.get("historicalStatus", updated["status"]) == row["status"]
assert len(current["preservationMap"]) == 16
assert current["binding"]["integrationCommit"] is None
assert current["binding"]["integrationCi"] is None
standalone = load(ROOT / "assets/validation/standalone-v17.json")
actual_inputs = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", "import {sourceManifest} from './scripts/workflow-lib.mjs'; process.stdout.write(JSON.stringify(sourceManifest()));"], cwd=ROOT, text=True))
assert actual_inputs["files"] == standalone["sourceSha256"], "Canonical source manifest changed after the recorded standalone build; await controller final source freeze."
assert actual_inputs["digest"] == standalone["sourceDigest"]
assert current["binding"]["integrationSourceDigest"] == standalone["sourceDigest"]
assert current["binding"]["integrationHtmlSha256"] == standalone["htmlSha256"]
assert len(standalone["sourceSha256"]) == current["integratedSnapshot"]["sourceCount"] == 721
check(ROOT / "main.html", current["integratedSnapshot"]["html"])
for row in current["integratedSnapshot"]["sources"]:
    check(ROOT / row["path"], row)
    assert standalone["sourceSha256"][row["path"]] == row["sha256"]
for row in current["integratedSnapshot"]["evidence"]:
    check(ROOT / row["path"], row)
for row in proof["documents"]:
    check(ROOT / row["path"], row)
check(ROOT / proof["script"]["path"], proof["script"])
assert proof["historicalSourceSnapshotsUnchanged"] is True
assert proof["inheritedBaselineUnchanged"] is True
assert proof["programContractUnchanged"] is True
assert proof["sourceDrift"] == []
native = load(DOCS / "n6-resources/native-supplement-interpretation.json")
check(ROOT / native["raw"]["path"], native["raw"])
check(ROOT / native["analysisScript"]["path"], native["analysisScript"])
raw_native = load(ROOT / native["raw"]["path"])
assert len(raw_native["records"]) == len(native["windows"]) == 4
assert native["cycles"]["knownCompleted"] == raw_native["knownCycles"] == 6
assert native["cycles"]["completionBatches"] == [3, 3]
assert native["cycles"]["unknownPartialActionsExcluded"] is True
assert native["findings"]["performanceBeforeAfterDirectlyComparable"] is False
assert native["findings"]["resourceLeakGloballyProvenAbsent"] is False
assert native["sourceBinding"]["currentSourceDigest"] == standalone["sourceDigest"]
assert native["sourceBinding"]["canonicalHtml"] == current["integratedSnapshot"]["html"]
bridge = native["sourceBinding"]["qaOnlySourceBridge"]
assert current["qaOnlyCaptureBridge"] == bridge
assert bridge["inverseDigestMatchesCapture"] is True
assert bridge["runtimeInputsChanged"] == []
for observed, derived in zip(raw_native["records"], native["windows"]):
    assert observed["interiorRafFrameBatchesCpu"] == derived["interiorRafBatchWork"]
    assert observed["rafSchedulingIntervals"] == derived["rafSchedulingCadence"]
    assert observed["metadata"]["originalHtmlSha256"] == native["sourceBinding"]["servedHttpSha256"]
    assert derived["canvasPresentationCalls"] == sum(item["cpu"]["count"] for item in observed["canvasCalls"] if item["kind"] == "2d-presentation-call")
assert [item["canvasPresentationCalls"] for item in native["windows"]] == [0, 116, 0, 130]
assert [item["scheduledPending"]["end"] for item in native["windows"]] == [3, 3, 1, 3]
assert len(current["controllerFinalUiSupplement"]["longArmExactTextChecks"]) == 4
assert current["controllerFinalUiSupplement"]["layoutReset"]["exactSourceBeforeAfter"] is True
for path in (DOCS / "n6-resources").rglob("*"):
    if path.is_file():
        assert path.relative_to(ROOT).as_posix() not in standalone["sourceSha256"]
provenance = load(DOCS / "n5-public-links-provenance.json")
assert len(current["confirmedSettingsUrls"]) == 13
for key, url in provenance["links"].items():
    assert current["confirmedSettingsUrls"][key] == url
assert "social" not in current["unconfiguredSettingsUrls"]
markdown = (DOCS / "preservation-addendum.md").read_text()
assert "Социальные и донатные URL неизвестны" not in markdown
assert "Социальные и донатные URL не предоставлены" not in markdown
for url in provenance["links"].values():
    assert url in markdown
links = re.findall(r"\]\(([^)]+)\)", markdown)
for target in links:
    if not target.startswith(("https:", "http:", "#")):
        assert (DOCS / target.split("#", 1)[0]).exists(), target

print(json.dumps({"passed": True, "exactCopies": 29, "frozenN6ArtifactBindings": 21, "sourceBindings": len(current["integratedSnapshot"]["sources"]), "evidenceBindings": len(current["integratedSnapshot"]["evidence"]), "preservationRows": 16, "additionalOwnerUrls": 8, "historicalSectionsRetained": 4, "markdownLinks": len(links), "finalCommit": None, "finalCi": None, "productOrQaWrites": [], "snapshotsCopied": False}, ensure_ascii=False, indent=2))
