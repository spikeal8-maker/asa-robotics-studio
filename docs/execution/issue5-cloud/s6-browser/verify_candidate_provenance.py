#!/usr/bin/env python3
"""Read Studio inputs; write only the S6 provenance observations in this folder."""
import base64
import datetime
import gzip
import hashlib
import json
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
EXPECTED_HTTP = "bf9626146d06aa1642435e964e08da0b4f738a40c1d9ba17cd38f4cd2c24cb99"
EXPECTED_DISK = "8ad907cf54970f3a51bf614c8d6766543c04a78525c4066841230bbbf023ef72"
EXPECTED_MAIN = "dbd4d30395fd49fe58a5df457a80f66e35870b20945f9877dafc86ce0e664d1d"
EXPECTED_RAW = "e613e9ac89f25ef19274d0895c05b9565c63b38f5685d74c022ce5f19bca351e"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def source_manifest():
    code = "import {sourceManifest} from './scripts/workflow-lib.mjs'; process.stdout.write(JSON.stringify(sourceManifest()));"
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", code], cwd=ROOT))


def main():
    raw_bytes = (HERE / "candidate-final.json").read_bytes()
    assert sha(raw_bytes) == EXPECTED_RAW
    raw = json.loads(raw_bytes)
    assert len(raw) == 24
    records = {(r["metadata"]["originalHtmlSha256"], r["metadata"]["originalHtmlBytes"]) for r in raw}
    assert records == {(EXPECTED_HTTP, 11558857)}
    files = ["main.html", "dist/index.html", "dist/ASA-Robotics-Studio.html", "dist/ASA-Robotics-Studio-v24.html"]
    html = (ROOT / files[0]).read_bytes()
    assert sha(html) == EXPECTED_DISK and len(html) == 11557645
    assert all((ROOT / path).read_bytes() == html for path in files)
    assert sha((ROOT / "src/main.js").read_bytes()) == EXPECTED_MAIN
    suffix = (HERE / "candidate-live-server-suffix.txt").read_bytes()
    assert sha(suffix) == "0c3f0d2ef9db6c6e9578eab3ec38d159d9e4fc17b8de8cd20ea2cc38aa703359"
    close = html.rfind(b"</body>")
    assert close >= 0 and suffix.endswith(html[close:])
    injection = suffix[:-len(html[close:])]
    response = html[:close] + suffix
    assert len(injection) == 1212 and sha(response) == EXPECTED_HTTP and len(response) == 11558857
    scripts = re.findall(rb"<script\b([^>]*)>(.*?)</script\s*>", html, re.I | re.S)
    payloads = [(a, t) for a, t in scripts if b'id="asa-payload-v15"' in a]
    assert len(payloads) == 1
    attrs, encoded = payloads[0]
    payload = gzip.decompress(base64.b64decode(encoded.strip(), validate=True))
    checksum = re.search(rb'data-sha256="([a-f0-9]{64})"', attrs)
    assert checksum and checksum[1].decode() == sha(payload)
    old_bytes = (HERE / "candidate-browser-source-manifest.json").read_bytes()
    old = json.loads(old_bytes)
    assert old["digest"] == "f583ea60f4e98a5568fe7d68752b44aca91ee6dd2183882ebbf74d8bfc3c9f18"
    current = source_manifest()
    build_bytes = (ROOT / "assets/validation/standalone-v17.json").read_bytes()
    build = json.loads(build_bytes)
    assert build["htmlSha256"] == EXPECTED_DISK and build["htmlBytes"] == len(html)
    assert build["payloadSha256"] == sha(payload)
    assert build["sourceDigest"] == current["digest"] and build["sourceSha256"] == current["files"]
    changed = [{"path": path, "browserBuild": old["files"].get(path), "current": current["files"].get(path)}
               for path in sorted(set(old["files"]) | set(current["files"])) if old["files"].get(path) != current["files"].get(path)]
    runtime_changes = [row for row in changed if row["path"].startswith(("src/", "assets/")) or row["path"] in ("build.mjs", "package.json", "package-lock.json")]
    assert not runtime_changes, runtime_changes
    assert source_manifest() == current, "Source changed while observing provenance"
    assert all((ROOT / path).read_bytes() == html for path in files), "HTML changed during provenance check"
    assert (ROOT / "assets/validation/standalone-v17.json").read_bytes() == build_bytes, "Build evidence changed during observation"
    report = {"schemaVersion": 1, "observedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
              "status": "BROWSER_HTML_AND_RUNTIME_PROVENANCE_PASS", "rawSha256": EXPECTED_RAW, "windows": 24,
              "disk": {"sha256": EXPECTED_DISK, "bytes": len(html), "copies": files, "allCopiesByteIdentical": True},
              "http": {"sha256": sha(response), "bytes": len(response), "matchesEveryRawWindow": True},
              "injection": {"suffixFile": "candidate-live-server-suffix.txt", "suffixBytes": len(suffix), "suffixSha256": sha(suffix),
                            "addedBytes": len(injection), "addedSha256": sha(injection), "method": "Unchanged disk prefix before final </body> plus exact observed live-server suffix including original closing tags"},
              "applicationPayload": {"bytes": len(payload), "sha256": sha(payload), "checksumValid": True, "unchangedByLiveServer": True},
              "source": {"mainSha256": EXPECTED_MAIN, "browserBuildSourceDigest": old["digest"], "currentSourceDigest": current["digest"],
                         "currentSourceFileCount": len(current["files"]), "fullManifestChanges": changed, "runtimeInputChanges": runtime_changes,
                         "currentBuildMatchesCompleteCurrentManifest": True, "sourceStableDuringObservation": True},
              "buildEvidenceSnapshot": {"file": "candidate-current-build-record.json", "sha256": sha(build_bytes)},
              "oldSourceManifestSha256": sha(old_bytes), "verificationScriptSha256": sha(Path(__file__).read_bytes()),
              "localEnclosingCommit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
              "finalCandidateCommit": None, "finalCi": None,
              "limits": ["Local enclosing Git HEAD does not identify modified working-tree source; controller binds final committed candidate separately.",
                         "Source digest can change for QA-only edits while the exact HTML and all runtime inputs remain identical.",
                         "This verifies browser/build provenance; it does not rerun or grant repository gate, CI, user acceptance or publication."]}
    (HERE / "candidate-current-build-record.json").write_bytes(build_bytes)
    (HERE / "candidate-current-source-manifest.json").write_text(json.dumps(current, ensure_ascii=False, indent=2) + "\n")
    (HERE / "candidate-provenance.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"status": report["status"], "currentSourceDigest": current["digest"], "changedPaths": [r["path"] for r in changed], "runtimeChanges": len(runtime_changes), "httpSha256": sha(response)}))


if __name__ == "__main__":
    main()
