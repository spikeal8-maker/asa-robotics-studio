#!/usr/bin/env python3
"""Package revision 22 from its exact clean, tested source commit."""
import argparse
import importlib.util
import json
from pathlib import Path


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--output-dir', required=True, type=Path)
    parser.add_argument('--expected-commit', required=True)
    args = parser.parse_args()
    spec = importlib.util.spec_from_file_location('studio_release', Path(__file__).with_name('package-v17.py'))
    release = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(release)
    print(json.dumps(release.package(args.repo, args.output_dir, args.expected_commit, revision=22), ensure_ascii=False))
