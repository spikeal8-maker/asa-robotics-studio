#!/usr/bin/env python3
"""Release the exact tested commit; never rebuild or modify the checkout."""
import argparse
import base64
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import zipfile


def sha(data):
    return hashlib.sha256(data).hexdigest()


def git(repo, *args):
    return subprocess.run(['git', '-C', str(repo), *args], check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


def validate_foam_catalog(catalog):
    """Check actual exported variants, including computed catalog IDs."""
    if not isinstance(catalog, list):
        raise RuntimeError('Field catalog did not export an array')
    checked = []
    for variant_id, size in [('foam-20', 0.02), ('foam-50', 0.05)]:
        matches = [row for row in catalog
                   if isinstance(row, dict) and row.get('id') == variant_id]
        if len(matches) != 1:
            raise RuntimeError('Require exactly one field variant: ' + variant_id)
        variant = matches[0]
        if variant.get('type') != 'block' or variant.get('material') != 'foam':
            raise RuntimeError('Invalid foam cube type/material: ' + variant_id)
        dimensions = {key: variant.get(key) for key in ['width', 'depth', 'height']}
        if any(type(value) not in (int, float) or value != size
               for value in dimensions.values()):
            raise RuntimeError('Invalid foam cube dimensions: ' + variant_id)
        if variant.get('suctionSurface') != 'sealed-top':
            raise RuntimeError('Foam cube lacks a sealed top: ' + variant_id)
        checked.append({'id': variant_id, 'type': 'block', 'material': 'foam',
                        'dimensionsMetres': dimensions, 'sealedTop': True})
    return {'passed': True, 'variants': checked}


def inspect_foam_catalog(repo):
    exported = subprocess.run(
        ['node', '--input-type=module', '-e',
         "import {FIELD_OBJECT_CATALOG} from './src/field-catalog-v9.js';"
         "process.stdout.write(JSON.stringify(FIELD_OBJECT_CATALOG));"],
        cwd=repo, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return validate_foam_catalog(json.loads(exported.stdout))


def package(repo, destination, expected, revision=17):
    repo, destination = repo.resolve(), destination.resolve()
    if destination == repo or destination.is_relative_to(repo):
        raise RuntimeError('Release destination must be outside the source checkout')
    head = git(repo, 'rev-parse', 'HEAD').decode().strip()
    if head != expected or git(repo, 'status', '--porcelain=v1').strip():
        raise RuntimeError('Require a clean checkout at the exact tested commit')
    paths = set(git(repo, 'ls-tree', '-r', '--name-only', head).decode().splitlines())
    if any(p.startswith('dist/__qa-') for p in paths):
        raise RuntimeError('Temporary browser harness must not ship')
    cache = {}

    def blob(path):
        if path not in paths:
            raise RuntimeError('Missing committed file: ' + path)
        if path not in cache:
            cache[path] = git(repo, 'show', head + ':' + path)
        return cache[path]

    def hashes(report, key='sourceSha256'):
        entries = report.get(key)
        if not isinstance(entries, dict) or not entries:
            raise RuntimeError('A check has no source provenance')
        for path, recorded in entries.items():
            if not isinstance(recorded, str) or not re.fullmatch('[a-f0-9]{64}', recorded) or sha(blob(path)) != recorded:
                raise RuntimeError('Stale validation: ' + path)

    aggregate = json.loads(blob('assets/validation/field-v17.json'))
    if aggregate.get('revision') != 17 or aggregate.get('failed') != 0:
        raise RuntimeError('v17 checks did not pass')
    suites = aggregate.get('suites', [])
    if {r['name'] for r in suites} != {'field-ui', 'program-ui', 'physics', 'line-follow', 'render-quality', 'editor-recovery', 'text-runtime', 'diagnostics'}:
        raise RuntimeError('A v17 suite is missing')
    hashes(aggregate)
    for suite in suites:
        report = json.loads(blob(suite['report']))
        if report.get('failed') != 0 or report.get('passed') != suite['passed'] or not report.get('passed'):
            raise RuntimeError('Suite failure: ' + suite['report'])
        hashes(report)
    if aggregate.get('passed') != sum(s['passed'] for s in suites):
        raise RuntimeError('Inconsistent check counts')

    gates = json.loads(blob('docs/delivery/gates.json'))
    additional_suites = []
    for path in gates['requiredEvidence']:
        evidence = json.loads(blob(path))
        passed = evidence.get('passed')
        successful = (passed is True or
                      type(passed) is int and passed > 0 and evidence.get('failed') == 0 or
                      evidence.get('gates', {}).get('passed') is True)
        if evidence.get('failed', 0) != 0 or evidence.get('gates', {}).get('passed') is False or not successful:
            raise RuntimeError('Required release evidence failed: ' + path)
        hashes(evidence, 'sourceSha256' if evidence.get('sourceSha256') else 'sourceHashes')
        if revision > 17 and evidence.get('revision') == revision and type(passed) is int and evidence.get('suite'):
            additional_suites.append({'name': evidence['suite'], 'passed': passed, 'failed': 0})

    browser = json.loads(blob(f'qa/responsive-layout-v{revision}.json'))
    if browser.get('revision') != revision or len(browser.get('cases', [])) < 6:
        raise RuntimeError('Actual browser layout cases are missing')
    hashes(browser)
    for case in browser['cases']:
        if not case.get('kind') or case.get('horizontalPageOverflow') is not False or case.get('withinViewport') is not True:
            raise RuntimeError('An unresolved browser layout case remains')
        viewport = case.get('viewport', {})
        if any(type(viewport.get(key)) not in (int, float) or viewport[key] <= 0 for key in ['width', 'height']):
            raise RuntimeError('A browser viewport was not measured')
    if not {320, 390}.issubset({c['viewport']['width'] for c in browser['cases']}):
        raise RuntimeError('Both narrow viewports must be checked')

    spec = importlib.util.spec_from_file_location('legacy_gpu_gate', repo/'qa/package-v16.py')
    legacy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(legacy)
    gpu = legacy.validate_gpu_depth_report(json.loads(blob('assets/validation/gpu-depth-v16.json')), blob)
    html = blob('main.html')
    for path in ['dist/index.html', 'dist/ASA-Robotics-Studio.html', f'dist/ASA-Robotics-Studio-v{revision}.html']:
        if blob(path) != html:
            raise RuntimeError('HTML copies differ: ' + path)
    if not 1_000_000 < len(html) < 25*1024*1024:
        raise RuntimeError('Unexpected standalone HTML size')
    matches = re.findall(rb'<script\b([^>]*)>(.*?)</script\s*>', html, re.I | re.S)
    payload = [(a, t) for a, t in matches if b'id="asa-payload-v15"' in a]
    if len(payload) != 1:
        raise RuntimeError('Standalone payload missing or duplicated')
    attrs, encoded = payload[0]
    script = gzip.decompress(base64.b64decode(encoded.strip(), validate=True))
    checksum = re.search(rb'data-sha256="([a-f0-9]{64})"', attrs)
    if not checksum or sha(script) != checksum[1].decode():
        raise RuntimeError('Payload checksum mismatch')
    build = json.loads(blob('assets/validation/standalone-v17.json'))
    if build.get('htmlSha256') != sha(html) or build.get('htmlBytes') != len(html) or build.get('payloadSha256') != sha(script):
        raise RuntimeError('HTML differs from the source-bound standalone build')
    current_inputs = json.loads(subprocess.run(
        ['node', '--input-type=module', '-e',
         "import {sourceManifest} from './scripts/workflow-lib.mjs'; process.stdout.write(JSON.stringify(sourceManifest()));"],
        cwd=repo, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout)
    if build.get('sourceDigest') != current_inputs['digest'] or build.get('sourceSha256') != current_inputs['files']:
        raise RuntimeError('Standalone build does not cover the complete current source manifest')
    if re.search(rb'<script\b[^>]*\bsrc\s*=', html, re.I):
        raise RuntimeError('Standalone file depends on an external script')
    for marker in [b'checkpointNumbers', b'robot_reflectance', b'foam-', b'sealed-top', b'codeDrafts', b'editorLayout', b'ps-scratch', b'arm-suction-cup']:
        if marker not in script:
            raise RuntimeError('Missing bundled feature: ' + marker.decode())
    # This checkout has already passed exact-commit, complete source-manifest,
    # HTML and payload checks. Inspect its real catalog instead of requiring
    # constant-folded ID strings in a minifier's output.
    foam_catalog = inspect_foam_catalog(repo)
    if git(repo, 'rev-parse', 'HEAD').decode().strip() != head or git(repo, 'status', '--porcelain=v1').strip():
        raise RuntimeError('Source changed during field catalog verification')
    foam_catalog.update({
        'method': 'Node import of the actual FIELD_OBJECT_CATALOG from the exact clean source commit',
        'commit': head, 'sourceDigest': build['sourceDigest'],
        'sourceSha256': {'src/field-catalog-v9.js': sha(blob('src/field-catalog-v9.js'))},
    })
    for marker in [b'three/LICENSE', b'cannon-es/LICENSE', b'scratch-blocks/LICENSE', b'fflate/LICENSE', b'Blockly 12.5.1', b'AGPL-3.0-only', b'The Regents of the University of California']:
        if marker not in html:
            raise RuntimeError('Missing bundled license: ' + marker.decode())

    destination.mkdir(parents=True, exist_ok=True)
    html_name = f'ASA-Robotics-Studio-v{revision}.html'
    source_name = f'ASA-Robotics-Studio-v{revision}-source.zip'
    (destination/html_name).write_bytes(html)
    git(repo, 'archive', '--format=zip', f'--prefix=ASA-Robotics-Studio-v{revision}-source/',
        '--output=' + str(destination/source_name), head)
    with zipfile.ZipFile(destination/source_name) as archive:
        if archive.read(f'ASA-Robotics-Studio-v{revision}-source/main.html') != html:
            raise RuntimeError('Source archive contains a different application')
    result = {
        'revision': revision, 'commit': head, 'checks': aggregate['passed'] + sum(row['passed'] for row in additional_suites),
        'checkScope': 'v17 field aggregate and required revision-specific suites; full historical gate is recorded separately',
        'suites': [{k: row[k] for k in ['name', 'passed', 'failed']} for row in suites] + additional_suites,
        'browserCases': len(browser['cases']), 'physicalDeviceTest': False,
        'foamCatalog': foam_catalog,
        'gpu': {'api': gpu['api'], 'renderer': gpu['renderer'], 'browserWebGL': False},
        'method': 'Exact committed main.html and git archive of the same clean commit; no rebuild',
        'files': [{'name': name, 'bytes': (destination/name).stat().st_size,
                   'sha256': sha((destination/name).read_bytes())} for name in [html_name, source_name]],
    }
    (destination/f'ASA-Robotics-Studio-v{revision}-release.json').write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n')
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--output-dir', required=True, type=Path)
    parser.add_argument('--expected-commit', required=True)
    args = parser.parse_args()
    print(json.dumps(package(args.repo, args.output_dir, args.expected_commit), ensure_ascii=False))
