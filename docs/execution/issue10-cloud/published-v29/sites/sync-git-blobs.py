#!/usr/bin/env python3
"""Copy reviewed immutable source blobs; never import Git history or publish."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import subprocess


def sha(data):
    return hashlib.sha256(data).hexdigest()


def run(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), *args])


def protected(path):
    return path.split('/')[0] in {'.git', '.openai', 'dist', 'node_modules'}


def valid_path(path):
    p = PurePosixPath(path)
    if not path or p.is_absolute() or any(v in {'', '.', '..'} for v in path.split('/')) or '\\' in path or '\x00' in path:
        raise RuntimeError('Unsafe repository path')


def tree(repo, commit):
    result = {}
    for row in run(repo, 'ls-tree', '-r', '-z', commit).split(b'\x00'):
        if not row:
            continue
        meta, name = row.split(b'\t', 1)
        mode, kind, oid = meta.decode('ascii').split(' ')
        name = name.decode('utf-8')
        valid_path(name)
        if protected(name):
            continue
        if kind != 'blob' or mode not in {'100644', '100755'}:
            raise RuntimeError('Only ordinary files may be synchronized: ' + name)
        result[name] = {'mode': mode, 'oid': oid}
    return result


class Blobs:
    def __init__(self, repo):
        self.proc = subprocess.Popen(['git', '-C', str(repo), 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def read(self, oid):
        if len(oid) != 40 or any(c not in '0123456789abcdef' for c in oid):
            raise RuntimeError('Invalid blob OID')
        self.proc.stdin.write(oid.encode() + b'\n')
        self.proc.stdin.flush()
        header = self.proc.stdout.readline().decode().strip().split(' ')
        if len(header) != 3 or header[:2] != [oid, 'blob']:
            raise RuntimeError('Cannot read exact immutable blob')
        data = self.proc.stdout.read(int(header[2]))
        if len(data) != int(header[2]) or self.proc.stdout.read(1) != b'\n':
            raise RuntimeError('Incomplete blob')
        return data

    def close(self):
        self.proc.stdin.close()
        code = self.proc.wait()
        self.proc.stdout.close()
        if code != 0:
            raise RuntimeError('Blob reader failed')


def safe_target(root, relative):
    valid_path(relative)
    if protected(relative):
        raise RuntimeError('Protected target path')
    p = root
    for part in PurePosixPath(relative).parts:
        p = p / part
        if p.is_symlink():
            raise RuntimeError('Symlink in target path: ' + relative)
    return p


def inspect(source, commit, target, base):
    for value in [commit, base]:
        if not isinstance(value, str) or len(value) != 40 or any(c not in '0123456789abcdef' for c in value):
            raise RuntimeError('Exact full source and Sites commit hashes are required')
    source, target = source.resolve(), target.resolve()
    if source == target or source in target.parents or target in source.parents:
        raise RuntimeError('Require disjoint source and Sites directories')
    source_git = Path(run(source, 'rev-parse', '--git-common-dir').decode().strip())
    target_git = Path(run(target, 'rev-parse', '--git-common-dir').decode().strip())
    source_git = (source / source_git).resolve() if not source_git.is_absolute() else source_git.resolve()
    target_git = (target / target_git).resolve() if not target_git.is_absolute() else target_git.resolve()
    if source_git == target_git:
        raise RuntimeError('Independent Git histories are required')
    if run(target, 'rev-parse', 'HEAD').decode().strip() != base or run(target, 'status', '--porcelain=v1').strip():
        raise RuntimeError('Sites base must be exact and clean before sync')
    hosting = json.loads((target / '.openai/hosting.json').read_text())
    if hosting.get('project_id') != 'appgprj_6b0aed90b114819194190656ff1f8d00' or hosting.get('static', {}).get('directory') != 'dist':
        raise RuntimeError('Existing Site identity/configuration differs')
    source_files, target_files = tree(source, commit), tree(target, base)
    reader = Blobs(source)
    records, operations = [], []
    try:
        for name, entry in sorted(source_files.items()):
            data = reader.read(entry['oid'])
            record = {'path': name, **entry, 'bytes': len(data), 'sha256': sha(data)}
            records.append(record)
            path = safe_target(target, name)
            if name not in target_files and path.exists():
                raise RuntimeError('Untracked destination exists: ' + name)
            if path.exists() and not path.is_file():
                raise RuntimeError('Destination is not a regular file: ' + name)
            before = path.read_bytes() if path.exists() else None
            old_mode = target_files.get(name, {}).get('mode')
            if before != data or old_mode != entry['mode']:
                operations.append({'action': 'write', **record, 'beforeSha256': sha(before) if before is not None else None})
        for name in sorted(set(target_files) - set(source_files)):
            path = safe_target(target, name)
            if not path.is_file():
                raise RuntimeError('Tracked destination missing: ' + name)
            operations.append({'action': 'remove', 'path': name, 'beforeSha256': sha(path.read_bytes())})
    finally:
        reader.close()
    return {'schemaVersion': 1, 'sourceRoot': str(source), 'sourceCommit': commit, 'sourceTree': run(source, 'rev-parse', commit + '^{tree}').decode().strip(), 'sitesRoot': str(target), 'sitesBase': base, 'sourceGitDir': str(source_git), 'sitesGitDir': str(target_git), 'hostingSha256': sha((target / '.openai/hosting.json').read_bytes()), 'files': records, 'operations': operations, 'preserved': ['independent .git', '.openai', 'node_modules', 'dist; regenerated by official build'], 'publication': 'NOT_PERFORMED', 'toolSha256': sha(Path(__file__).read_bytes())}


def apply(plan):
    source, target = Path(plan['sourceRoot']), Path(plan['sitesRoot'])
    fresh = inspect(source, plan['sourceCommit'], target, plan['sitesBase'])
    if fresh != plan:
        raise RuntimeError('Plan, source or destination changed before apply')
    reader = Blobs(source)
    completed = []
    try:
        for operation in plan['operations']:
            path = safe_target(target, operation['path'])
            if operation['action'] == 'remove':
                path.unlink()
            else:
                data = reader.read(operation['oid'])
                if sha(data) != operation['sha256']:
                    raise RuntimeError('Immutable blob checksum changed')
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
                os.chmod(path, 0o755 if operation['mode'] == '100755' else 0o644)
            completed.append(operation['path'])
    finally:
        reader.close()
    return {'applied': completed, 'gitOperations': 'none; only working-file writes/removals from the reviewed plan', 'verification': verify(plan)}


def verify(plan):
    target = Path(plan['sitesRoot'])
    differences = []
    for entry in plan['files']:
        path = safe_target(target, entry['path'])
        actual = sha(path.read_bytes()) if path.is_file() else None
        if actual != entry['sha256']:
            differences.append({'path': entry['path'], 'expected': entry['sha256'], 'actual': actual})
    for operation in plan['operations']:
        if operation['action'] == 'remove' and safe_target(target, operation['path']).exists():
            differences.append({'path': operation['path'], 'error': 'obsolete file remains'})
    if sha((target / '.openai/hosting.json').read_bytes()) != plan['hostingSha256']:
        differences.append({'path': '.openai/hosting.json', 'error': 'site identity changed'})
    return {'files': len(plan['files']), 'differences': differences, 'passed': not differences, 'scope': 'working-file byte parity only; full canonical manifest/build/evidence and committed parity remain separate'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['plan', 'apply', 'verify'])
    parser.add_argument('--source-root', type=Path)
    parser.add_argument('--source-commit')
    parser.add_argument('--sites-root', type=Path)
    parser.add_argument('--sites-base')
    parser.add_argument('--plan', type=Path, required=True)
    parser.add_argument('--plan-sha256')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.mode == 'plan':
        result = inspect(args.source_root, args.source_commit, args.sites_root, args.sites_base)
        args.plan.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
        print(json.dumps({'planSha256': sha(args.plan.read_bytes()), 'files': len(result['files']), 'operations': len(result['operations'])}))
        return
    data = args.plan.read_bytes()
    if sha(data) != args.plan_sha256:
        raise RuntimeError('Explicit frozen plan checksum required')
    plan = json.loads(data)
    if plan['toolSha256'] != sha(Path(__file__).read_bytes()):
        raise RuntimeError('Sync script changed after plan creation')
    result = apply(plan) if args.mode == 'apply' else verify(plan)
    if args.output:
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({key: value for key, value in result.items() if key != 'applied'}))
    if not result.get('passed', result.get('verification', {}).get('passed')):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
