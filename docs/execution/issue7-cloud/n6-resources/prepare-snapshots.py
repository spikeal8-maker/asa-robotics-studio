#!/usr/bin/env python3
"""Recreate the pinned N6 source copies; never modify a repository worktree file.

Run with --repo pointing at an existing Studio checkout containing both commits.
Only files underneath this script's snapshots/ directory may be created. Existing
different bytes fail closed. No checkout, reset, network, install, build or push.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import subprocess
import tarfile

HERE = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--repo", required=True, type=Path)
args = parser.parse_args()
repo = args.repo.resolve()
manifest = json.loads((HERE / "source-snapshots.json").read_text())
overlay = (HERE / "fixtures/original-n3-observation.js").read_bytes()
assert hashlib.sha256(overlay).hexdigest() == "7331abed9cc41c594bc20d55a37395eea6a519c4cb64748149cb8ea85f72252e"


def git(*arguments):
    return subprocess.check_output(["git", "-C", str(repo), *arguments])


def safe_path(root, name):
    parts = PurePosixPath(name)
    if parts.is_absolute() or ".." in parts.parts:
        raise ValueError(f"Unsafe snapshot path: {name}")
    target = root.joinpath(*parts.parts)
    if target.is_symlink() or any(parent.is_symlink() for parent in target.parents if parent != HERE):
        raise ValueError(f"Symlink in snapshot target: {name}")
    return target


def keep_exact(target, data):
    if target.exists():
        if not target.is_file() or target.read_bytes() != data:
            raise RuntimeError(f"Refuse to replace differing existing snapshot: {target}")
    else:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)


counts = {}
for label, specification in manifest["snapshots"].items():
    if label not in {"baseline", "candidate"}:
        raise ValueError("Unknown snapshot label")
    commit = specification["commit"]
    if git("rev-parse", commit).decode().strip() != commit:
        raise ValueError("Snapshot requires an exact existing commit")
    if git("rev-parse", commit + ":src").decode().strip() != specification["tree"]:
        raise ValueError("Source tree does not match the recorded commit")
    root = HERE / "snapshots" / label
    archive = git("archive", commit, "src", "qa/dom-harness-v16.mjs", "package.json")
    if hashlib.sha256(archive).hexdigest() != specification["archiveSha256"]:
        raise ValueError("Git archive bytes differ; inspect before proceeding")
    files = {}
    with tarfile.open(fileobj=io.BytesIO(archive)) as bundle:
        for entry in bundle.getmembers():
            if entry.isdir():
                continue
            if not entry.isfile():
                raise ValueError("Only regular Git files are permitted")
            safe_path(root, entry.name)
            files[entry.name] = bundle.extractfile(entry).read()
    if label == "baseline":
        files["src/observation-preissue7.mjs"] = files["src/observation-panels-v23.js"]
        files["src/observation-panels-v23.js"] = overlay
    for name, blob_id in specification["supplementalGitBlobs"].items():
        if git("rev-parse", commit + ":" + name).decode().strip() != blob_id:
            raise ValueError("Supplemental blob does not match")
        files[name] = git("show", commit + ":" + name)
    if set(files) != set(specification["files"]):
        raise ValueError("Manifest inventory mismatch")
    for name, data in files.items():
        expected = specification["files"][name]
        if len(data) != expected["bytes"] or hashlib.sha256(data).hexdigest() != expected["sha256"]:
            raise ValueError(f"Manifest bytes mismatch: {label}/{name}")
        keep_exact(safe_path(root, name), data)
    counts[label] = len(files)
print(json.dumps({"preparedOrVerified": counts, "repositoryMutations": False, "network": False}, indent=2))
