#!/usr/bin/env python3
"""Bounded independent repositories; never opens the actual Studio or Site."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('blob_sync', Path(__file__).with_name('sync-git-blobs.py'))
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', *args], stderr=subprocess.DEVNULL)


def write(repo, name, data):
    path = repo / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def commit(repo):
    git(repo, 'add', '-A')
    git(repo, 'commit', '-qm', 'Fixture')
    return git(repo, 'rev-parse', 'HEAD').decode().strip()


class SyncTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='studio-blob-fixture-')
        self.root = Path(self.tmp.name)
        self.source, self.target = self.root / 'source', self.root / 'site'
        for repo in [self.source, self.target]:
            repo.mkdir()
            git(repo, 'init', '-q', '--initial-branch=main')
            write(repo, 'src/shared.js', b'old\n')
            write(repo, 'obsolete.txt', b'old-only\n')
            write(repo, '.openai/hosting.json', json.dumps({'project_id': 'appgprj_6b0aed90b114819194190656ff1f8d00', 'static': {'directory': 'dist'}}).encode())
            write(repo, 'dist/index.html', b'previous generated\n')
            commit(repo)
        self.base = git(self.target, 'rev-parse', 'HEAD').decode().strip()
        write(self.source, 'src/shared.js', b'new exact\n')
        write(self.source, 'src/new.bin', bytes(range(256)))
        write(self.source, '.openai/hosting.json', b'{"doNotTransfer":true}\n')
        (self.source / 'obsolete.txt').unlink()
        self.head = commit(self.source)

    def tearDown(self):
        self.tmp.cleanup()

    def plan(self):
        return sync.inspect(self.source, self.head, self.target, self.base)

    def test_exact_blobs_with_delete_and_identity_preservation(self):
        plan = self.plan()
        self.assertEqual(len(plan['operations']), 3)
        before = (self.target / '.openai/hosting.json').read_bytes()
        self.assertTrue(sync.apply(plan)['verification']['passed'])
        self.assertEqual((self.target / 'src/shared.js').read_bytes(), b'new exact\n')
        self.assertEqual((self.target / 'src/new.bin').read_bytes(), bytes(range(256)))
        self.assertFalse((self.target / 'obsolete.txt').exists())
        self.assertEqual((self.target / '.openai/hosting.json').read_bytes(), before)
        self.assertEqual((self.target / 'dist/index.html').read_bytes(), b'previous generated\n')
        self.assertEqual(git(self.target, 'rev-parse', 'HEAD').decode().strip(), self.base)

    def test_immutable_commit_ignores_later_working_source(self):
        write(self.source, 'src/shared.js', b'uncommitted do not transfer\n')
        plan = self.plan()
        sync.apply(plan)
        self.assertEqual((self.target / 'src/shared.js').read_bytes(), b'new exact\n')

    def test_dirty_target_refuses_before_mutation(self):
        plan = self.plan()
        write(self.target, 'src/shared.js', b'other author\n')
        with self.assertRaises(RuntimeError):
            sync.apply(plan)
        self.assertEqual((self.target / 'src/shared.js').read_bytes(), b'other author\n')
        self.assertFalse((self.target / 'src/new.bin').exists())

    def test_untracked_ignored_destination_is_not_overwritten(self):
        write(self.target, '.git/info/exclude', b'src/new.bin\n')
        write(self.target, 'src/new.bin', b'private existing\n')
        with self.assertRaises(RuntimeError):
            self.plan()

    def test_source_symlink_rejected(self):
        (self.source / 'src/link').symlink_to('shared.js')
        self.head = commit(self.source)
        with self.assertRaises(RuntimeError):
            self.plan()

    def test_target_symbolic_parent_rejected(self):
        (self.target / 'src').rename(self.target / 'stored-src')
        (self.target / 'src').symlink_to(self.target / 'stored-src', target_is_directory=True)
        with self.assertRaises(RuntimeError):
            self.plan()

    def test_same_repository_and_abbreviated_pin_rejected(self):
        with self.assertRaises(RuntimeError):
            sync.inspect(self.source, self.head, self.source, self.head)
        with self.assertRaises(RuntimeError):
            sync.inspect(self.source, self.head[:7], self.target, self.base)


if __name__ == '__main__':
    unittest.main()
