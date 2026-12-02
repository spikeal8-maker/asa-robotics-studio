#!/usr/bin/env python3
"""Freeze this documentary scope only after the canonical source check passes."""
import datetime
import hashlib
import json
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
DOCS = ROOT / "docs/execution/issue7-cloud"
OUT = HERE / "final-transfer-handoff.json"


def load(path):
    return json.loads(path.read_text())


def bound(path):
    data = path.read_bytes()
    return {"path": path.relative_to(ROOT).as_posix(), "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}


verification = subprocess.run(["python", str(HERE / "verify-durable.py")], cwd=ROOT, capture_output=True, text=True)
if verification.returncode:
    raise SystemExit(verification.stdout + verification.stderr)
verified = json.loads(verification.stdout)
assert verified["passed"] is True
standalone = load(ROOT / "assets/validation/standalone-v17.json")
native = load(DOCS / "n6-resources/native-supplement-interpretation.json")
assert native["sourceBinding"]["currentSourceDigest"] == standalone["sourceDigest"]
copy = load(HERE / "copy-receipt.json")
verification_file = HERE / "final-read-only-verification.json"
verification_file.write_text(json.dumps({"command": "python docs/execution/issue7-cloud/n6-resources/sourceproof/verify-durable.py", "result": verified, "verificationScope": "Canonical input freshness and documentary hashes; no product test, performance rerun or native UI replay.", "sourceDigest": standalone["sourceDigest"], "htmlSha256": standalone["htmlSha256"]}, ensure_ascii=False, indent=2) + "\n")
paths = sorted([path for path in (DOCS / "n6-resources").rglob("*") if path.is_file() and path != OUT] + [DOCS / "preservation-addendum.json", DOCS / "preservation-addendum.md"], key=lambda path: path.relative_to(ROOT).as_posix())
assert not any("__pycache__" in path.parts or "snapshots" in path.parts for path in paths)
for path in paths:
    assert path.relative_to(ROOT).as_posix() not in standalone["sourceSha256"]
artifacts = [bound(path) for path in paths]
ignored = subprocess.run(["git", "check-ignore", "--stdin"], cwd=ROOT, input="\n".join(record["path"] for record in artifacts) + "\n", capture_output=True, text=True)
assert ignored.returncode in [0, 1]
result = {
    "schemaVersion": 1,
    "status": "DOCUMENTARY_PACKET_READY_FOR_CONTROLLER_GIT_SAVE_EXACT_CI_AND_RELEASE_NOT_CLAIMED",
    "recordedAtUtc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "owner": "/root/asa_lab_status",
    "scope": ["docs/execution/issue7-cloud/n6-resources/", "docs/execution/issue7-cloud/preservation-addendum.json", "docs/execution/issue7-cloud/preservation-addendum.md"],
    "artifacts": artifacts,
    "artifactCountExcludingThisHandoff": len(artifacts),
    "artifactBytesExcludingThisHandoff": sum(record["bytes"] for record in artifacts),
    "selfReferencePolicy": "This file is intentionally excluded from its own hash inventory; the enclosing Git commit records its bytes.",
    "sourceBinding": {"observedAncestorHead": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(), "htmlSha256": standalone["htmlSha256"], "sourceDigest": standalone["sourceDigest"], "payloadSha256": standalone["payloadSha256"], "sourceInputs": len(standalone["sourceSha256"]), "runtimeHtmlUnchangedFromNativeCapture": True, "qaOnlyCaptureBridge": native["sourceBinding"]["qaOnlySourceBridge"], "finalCommit": None, "finalCi": None},
    "copies": {"files": copy["files"], "bytes": copy["bytes"], "frozenN6Packet": {"files": 22, "bytes": 290407}, "additionalFixtures": {"files": 7, "bytes": 116913}, "generatedSnapshotsNotCopiedBytes": 69109256},
    "verification": verified,
    "independentReview": {"originalBoundedN6": bound(DOCS / "n6-resources/independent-review.json"), "nativeUiRaw": bound(DOCS / "n45-final-ui-review.json"), "updatedDocumentContent": "Reviewer message confirms scoped content PASS; final metadata-only freeze check is separate and must not be inferred from earlier hashes."},
    "nativeResourceLimits": ["Four single10-second windows, six known complete cycles in two groups of three; earlier interrupted50-second command has unknown uncounted partial actions.", "Closed views have no presentation; live endpoint canvas/callback counts return to baseline. No complete heap/GPU-leak proof.", "Simulation continued to the field edge, so open-window timing is not a matched-pose performance comparison. No general FPS/speedup or owner hardware claim."],
    "gitIgnoredExactPathsForController": ignored.stdout.splitlines(),
    "publication": "No Git index, commit, push, merge, Sites API or publication operation performed by this transfer task.",
    "productQaOrBuildWrites": [],
    "inputManifestUnchangedByTheseDocuments": True,
}
OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
print(json.dumps({"handoff": bound(OUT), "artifactsExcludingHandoff": len(artifacts), "bytesExcludingHandoff": result["artifactBytesExcludingThisHandoff"], "scopeFilesIncludingHandoff": len(artifacts) + 1, "scopeBytesIncludingHandoff": result["artifactBytesExcludingThisHandoff"] + OUT.stat().st_size, "sourceDigest": standalone["sourceDigest"], "finalCommit": None, "finalCi": None}, indent=2))
