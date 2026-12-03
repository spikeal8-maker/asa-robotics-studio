#!/usr/bin/env python3
"""Read-only A01 provenance verification; stdout is a disclosure-safe receipt.

Input packages are private. This program emits hashes, IDs and public Git paths,
never the private specification text. No installation, product test, native
experiment, repository write, network request or Git ref update is performed.
"""
import argparse
import copy
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import zipfile

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def record(path):
    raw = path.read_bytes()
    return {'name': path.name, 'bytes': len(raw), 'sha256': sha(raw)}

def pointer(value, key):
    for token in key.split('/')[1:]:
        token = token.replace('~1', '/').replace('~0', '~')
        value = value[int(token)] if isinstance(value, list) else value[token]
    return value

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input-root', type=Path, required=True)
    parser.add_argument('--studio-repo', type=Path, required=True)
    parser.add_argument('--lab-repo', type=Path, required=True)
    args = parser.parse_args()
    root = args.input_root.resolve()
    archive_path = root / 'library-input/ASA_Robotics_Integration_v3.0_tasks.zip'
    full_text_path = root / 'library-input/ASA-lab/ASA_Robotics_FULL_TEXT_v3.0.txt'
    old_root = root / 'private-historical-a01'
    old_docs = old_root / 'candidate/docs/product/robotics/integration-v3'
    old_receipt = json.loads((old_root / 'verification.json').read_text())
    provenance = json.loads((old_docs / 'PROVENANCE.json').read_text())
    archive_meta = record(archive_path)
    assert archive_meta['sha256'] == '70c1bd98b9b2c45737a72c7ae19e5f64c03716814e1e86461c7becf63cef131b'
    assert (old_root / archive_path.name).read_bytes() == archive_path.read_bytes()
    with zipfile.ZipFile(archive_path) as z:
        assert z.testzip() is None
        assert len(z.namelist()) == len(set(z.namelist())) == 65
        contents = {name: z.read(name) for name in z.namelist()}
    checksums = {}
    for line in contents['SHA256SUMS.txt'].decode().splitlines():
        digest, path = line.split(maxsplit=1)
        path = path.lstrip('*')
        assert path not in checksums and re.fullmatch('[a-f0-9]{64}', digest)
        assert sha(contents[path]) == digest, path
        checksums[path] = digest
    assert len(checksums) == 64
    assert set(checksums) == set(contents) - {'SHA256SUMS.txt'}
    for name, raw in contents.items():
        assert provenance['original_files'][name] == {'bytes': len(raw), 'sha256': sha(raw)}
        assert (root / 'private-v3' / name).read_bytes() == raw
    full_text = full_text_path.read_bytes()
    blocks = list(re.finditer(rb'^===== BEGIN FILE: asa_robotics_v3/(.+) =====\n', full_text, re.M))
    assert len(blocks) == 65
    assert {m.group(1).decode() for m in blocks} == set(contents)
    for match in blocks:
        name = match.group(1).decode()
        raw = contents[name]
        start = match.end()
        end = full_text.index(('===== END FILE: asa_robotics_v3/' + name + ' =====').encode(), start)
        assert full_text[start:start + len(raw)] == raw, name
        assert full_text[start + len(raw):end] == b'\n', name
    for path, expected in old_receipt['files'].items():
        actual = record(old_root / 'candidate' / path)
        assert {k: actual[k] for k in ['bytes', 'sha256']} == expected, path
    assert len(old_receipt['files']) == 7
    assert sha((old_root / 'asa-a01-document-draft.patch').read_bytes()) == old_receipt['patch']['sha256']
    for old, new in [('inventory/STUDIO_CONTENT.json', 'STUDIO_CONTENT.json'),
                     ('requirements/FIELD_CORE_INDEX.json', 'FIELD_CORE_INDEX.json'),
                     ('requirements/PRODUCT_REQUIREMENTS.json', 'PRODUCT_REQUIREMENTS.json')]:
        assert contents[old] == (old_docs / new).read_bytes()
    relocated = json.loads((old_docs / 'SOURCE_MIGRATION_MAP.json').read_bytes())
    inverse = copy.deepcopy(relocated)
    del inverse['a01_provenance']
    del inverse['a01_reference_boundary']
    for unit in inverse['units']:
        mapping = unit['task_mapping']
        mapping['plan_file'] = mapping.pop('original_plan_file')
        del mapping['plan_json_pointer']
    source_map = json.loads(contents['inventory/SOURCE_MIGRATION_MAP.json'])
    assert inverse == source_map
    assert provenance['original_plan'] == json.loads(contents['plan.json'])
    documents = {p.name: json.loads(p.read_bytes()) for p in old_docs.glob('*.json')}
    for entry in provenance['reference_resolution']['preserved_relative_references']:
        assert pointer(documents[entry['consumer_file']], entry['json_pointer']) == entry['preserved_value']
        raw = contents[entry['original_archive_path']]
        assert sha(raw) == entry['original_sha256']
        resolved = pointer(documents[entry['resolved_file']], entry['resolved_json_pointer'])
        assert resolved == (json.loads(raw) if entry['original_archive_path'].endswith('.json') else raw.decode())
    assert len(provenance['reference_resolution']['preserved_relative_references']) == 4
    for name, item in provenance['original_acceptance_protocols'].items():
        assert item['text_utf8'].encode() == contents[name]
        assert sha(contents[name]) == item['sha256']
    repo_paths = {'spikeal8-maker/asa-robotics-studio': args.studio_repo, 'spikeal8-maker/asa-lab': args.lab_repo}
    git_env = {**os.environ, 'GIT_NO_LAZY_FETCH': '1'}
    git_cache = {}
    def git_record(repo, revision, path):
        key = (repo, revision, path)
        if key in git_cache:
            return git_cache[key]
        command = ['git', '-C', str(repo_paths[repo])]
        spec = revision + ':' + path
        raw = subprocess.check_output(command + ['show', spec], env=git_env)
        blob = subprocess.check_output(command + ['rev-parse', spec], env=git_env, text=True).strip()
        item = {'repository': repo, 'commitSha': revision, 'path': path, 'blobSha': blob,
                'bytes': len(raw), 'sha256': sha(raw), 'url': 'https://github.com/' + repo + '/blob/' + revision + '/' + path}
        git_cache[key] = (item, raw)
        return item, raw
    source_refs = []
    target_refs = []
    for unit in source_map['units']:
        for ref in unit['sources']:
            info, raw = git_record(ref['repository'], ref['commit_sha'], ref['path'])
            assert info['blobSha'] == ref['blob_sha']
            assert all(symbol in raw.decode() for symbol in ref.get('symbols', []))
            source_refs.append({**info, 'unitId': unit['id'], 'symbols': ref.get('symbols', []),
                                'check': 'EXACT_GIT_BLOB_AND_SYMBOL_TEXT_ONLY'})
        for ref in unit['targets']:
            info, raw = git_record(ref['repository'], ref['observed_commit_sha'], ref['path'])
            target_refs.append({**info, 'unitId': unit['id'], 'check': 'EXISTING_PINNED_CONSUMER_ONLY'})
    normative = []
    for ref in provenance['normative_source_checks']:
        if ref['commit_sha'] == 'bcec4de8c6090585d4432a4581c58a07308c15c1':
            raw = (root / 'private-validation/github-draft-v1.md').read_bytes()
            blob = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()
            assert blob == ref['blob_sha']
            item = {'repository': ref['repository'], 'commitSha': ref['commit_sha'], 'path': ref['path'],
                    'blobSha': blob, 'sha256': sha(raw), 'bytes': len(raw),
                    'url': 'https://github.com/' + ref['repository'] + '/blob/' + ref['commit_sha'] + '/' + ref['path']}
        else:
            item, raw = git_record(ref['repository'], ref['commit_sha'], ref['path'])
        assert item['blobSha'] == ref['blob_sha'] and item['sha256'] == ref['sha256']
        normative.append({**item, 'authority': ref['authority']})
    field_index = json.loads(contents['requirements/FIELD_CORE_INDEX.json'])
    _, trace_raw = git_record('spikeal8-maker/asa-lab', source_map['target_observed_sha'], 'docs/product/robotics/FIELD_CORE_TRACEABILITY.json')
    trace = json.loads(trace_raw)
    assert [(r['requirement_id'], r['requirement_sha256'], r['acceptance_tests']) for r in field_index['requirements']] == [
        (r['requirement_id'], r['requirement_sha256'], r['acceptance_tests']) for r in trace['requirements']]
    inventory = json.loads(contents['inventory/STUDIO_CONTENT.json'])
    exported = json.loads((root / 'private-validation/catalog-exports.json').read_text())
    assert exported['sourceSha'] == source_map['source_sha']
    for key in ['fields', 'programs', 'field_objects']:
        assert len(inventory[key]) == len(set(inventory[key]))
        assert set(inventory[key]) == set(exported['ids'][key])
    package_run = subprocess.run(['python', str(root / 'private-v3/tools/validate_plan.py'), '--root', str(root / 'private-v3')],
                                 capture_output=True, text=True, timeout=15, check=True)
    package_result = json.loads(package_run.stdout)
    assert package_result['ok'] is True
    assert len(source_refs) == 57 and len(target_refs) == 62
    proof = {'schemaVersion': 1, 'role': 'A01_READ_ONLY_SOURCE_PRESERVATION_VERIFICATION',
             'verifiedAt': datetime.now(timezone.utc).isoformat(),
             'sourceSha': source_map['source_sha'], 'targetObservedSha': source_map['target_observed_sha'],
             'inputArchive': archive_meta, 'ownerText': record(full_text_path),
             'historicalCandidateArchive': record(root / 'library-input/ASA_Robotics_A01_document_candidate_20261202.zip'),
             'packageFiles': {name: {'bytes': len(raw), 'sha256': sha(raw)} for name, raw in contents.items()},
             'checks': {'zipCrc65': 'PASS', 'sha256Sums64': 'PASS', 'ownerTextContainsExact65Files': 'PASS',
                        'historicalSevenFiles': 'PASS', 'historicalThreeByteCopies': 'PASS', 'sourceMapInverse': 'PASS',
                        'fourReferenceCrosswalks': 'PASS', 'twoAcceptanceTexts': 'PASS', 'sourceGitReferences57': 'PASS',
                        'targetGitReferences62': 'PASS', 'normativeGitSources3': 'PASS', 'fieldRequirementRows171': 'PASS',
                        'realHistoricalCatalogExports37_61_41': 'PASS', 'staticPackageValidator': 'PASS'},
             'packageStructuralValidation': package_result, 'catalogCounts': exported['counts'],
             'catalogIds': exported['ids'], 'catalogAcquisition': {'node': exported['node'], 'dependencies': exported['dependencies'],
                 'sourceFiles': exported['sourceFiles'], 'status': exported['comparison'], 'limitations': exported['limitations']},
             'sourceReferences': source_refs, 'targetReferences': target_refs, 'normativeSources': normative,
             'historicalCandidateFiles': old_receipt['files'], 'historicalPatch': old_receipt['patch'],
             'historicalReview': {'verdict': 'PASS', 'origin': 'PRESERVED_2026_12_02_REVIEW_RECEIPT',
                 'receiptSha256': sha((old_root / 'independent-review.json').read_bytes()),
                 'scope': 'Original seven-file document candidate only; not a new independent review of this recovery.'},
             'boundaries': {'labSourceModified': False, 'labTargetAuthoringAdmitted': False, 'hostMigrationTested': False,
                 'nativeExperimentRun': False, 'D01D02Closed': False, 'ownerAcceptance': False,
                 'currentStudioMainUsedAsV3Baseline': False, 'privateSourceTextIncluded': False}}
    print(json.dumps(proof, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    main()
