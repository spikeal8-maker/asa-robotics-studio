#!/usr/bin/env python3
"""Package a committed ASA v12 release without changing the checkout.

Run only after the final build, validation, and final git commit:
  python qa/package-v12.py --repo . --output-dir ../asa-v12-deliverables --expected-commit "$(git rev-parse HEAD)"

This targets the Sites checkout, where both main.html and dist are committed;
the public GitHub sync excludes the generated dist directory. The final HTML is
read from that commit, not rebuilt. The source archive is `git archive` of the
same commit. Fabrication files are explicitly whitelisted.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

DEFAULT_REPO = Path('/workspace/sites/asa-robotics-studio/.sites-checkout')
DEFAULT_OUTPUT = Path('/workspace/scratch/11f9f966e5f8/asa-v12-deliverables')
AUTHOR_DIR = 'assets/user-chassis/'
ROUND_DIR = 'assets/round-v9/'
WHEEL_DIR = 'assets/wheels-v6/'
AUTHOR_IDS = {
    'chassis-user-platform-wide', 'topPlate-user-wide-copy', 'mount-user-tt',
    'caster-riser-user', 'board-spacer-4-v7', 'range-eye-holder-hcsr04-v7',
    'range-eye-holder-ping-v7', 'pusher-arm-v6',
}
ROUND_FILES = {
    'round-160-plate-v9.stl', 'round-160-plate-v9.dxf', 'round-160-plate-v9.svg',
    'round-n20-clamp-v9.stl', 'round-caster-riser-v9.stl',
    'round-wheel-42-solid-v9.stl', 'round-wheel-42-hub-v9.stl',
    'round-wheel-42-tyre-v9.stl', 'round-d3-fit-coupon-v9.stl',
}


def git(repo: Path, *args: str) -> bytes:
    return subprocess.run(['git', '-C', str(repo), *args], check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def json_bytes(value: object) -> bytes:
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def clean_head(repo: Path, expected: str) -> str:
    head = git(repo, 'rev-parse', 'HEAD').decode().strip()
    if head != expected:
        raise RuntimeError('HEAD отличается от --expected-commit; сначала выберите финальную ревизию.')
    changes = git(repo, 'status', '--porcelain=v1', '--untracked-files=normal').decode()
    if changes.strip():
        raise RuntimeError('Checkout содержит незакоммиченные файлы. Финальная сборка и документы должны быть в HEAD:\n' + changes)
    return head


def run(repo: Path, output: Path, expected: str) -> dict:
    repo = repo.resolve()
    output = output.resolve()
    if output == repo or output.is_relative_to(repo):
        raise RuntimeError('Каталог выдачи должен находиться вне git checkout.')
    top = Path(git(repo, 'rev-parse', '--show-toplevel').decode().strip()).resolve()
    if top != repo:
        raise RuntimeError('Укажите корень checkout .sites-checkout через --repo.')
    head = clean_head(repo, expected)
    committed_paths = set(git(repo, 'ls-tree', '-r', '--name-only', head).decode().splitlines())
    if any(path.startswith('dist/__qa-') for path in committed_paths):
        raise RuntimeError('В коммит попала временная браузерная QA-страница; повторите финальную сборку.')
    blob_cache: dict[str, bytes] = {}

    def blob(path: str) -> bytes:
        if path not in committed_paths:
            raise RuntimeError(f'В финальном HEAD отсутствует обязательный файл: {path}')
        if path not in blob_cache:
            blob_cache[path] = git(repo, 'show', f'{head}:{path}')
        return blob_cache[path]

    def document(path: str) -> dict:
        return json.loads(blob(path))

    def check_report(path: str, failure_keys: tuple[str, ...], sources: bool = True) -> dict:
        report = document(path)
        expected_revision = 9 if 'round-v9' in path else 8
        if report.get('revision') != expected_revision:
            raise RuntimeError(f'{path}: требуется отчёт revision {expected_revision}.')
        for key in failure_keys:
            if report.get(key):
                raise RuntimeError(f'{path}: остались ошибки в {key}.')
        if report.get('staleSources'):
            raise RuntimeError(f'{path}: отчёт помечен устаревшим.')
        if sources:
            for source, recorded in report.get('sourceSha256', {}).items():
                if digest(blob(source)) != recorded:
                    raise RuntimeError(f'{path}: SHA не совпадает с финальным HEAD для {source}. Повторите геометрический отчёт.')
        return report

    author_report = check_report('qa/mechanics-v8-report.json', ('failed', 'unclosedBodies'))
    round_report = check_report('qa/round-v9-report.json', ('failures', 'unresolvedOpenSourcePairs'))
    inner_checks = round_report.get('internalGeometryChecks', [])
    if len(inner_checks) < 5 or any(q.get('overlapMm3', 1) > .001 for q in inner_checks):
        raise RuntimeError('Не подтверждён внутренний зазор шара и корпуса круглой опоры.')
    fabrication_report = document('qa/round-v9-fabrication-report.json')
    for row in fabrication_report.get('files', []):
        if not row.get('sha256Matches'):
            raise RuntimeError('Есть несоответствие SHA в изготовительном отчёте круглой платформы.')
        if row['filename'].endswith('.stl') and not (row.get('watertight') and row.get('positiveVolume') and row.get('connectedBodies') == 1):
            raise RuntimeError('STL круглой платформы не прошёл проверку целостности.')
    field_report = document('assets/validation/field-v9.json')
    if field_report.get('passed', 0) < 24:
        raise RuntimeError('Отчёт поля не содержит 24 пройденных проверок v9.')
    for validation_path in ('assets/validation/field-v9.json','assets/validation/pusher-v9.json'):
        validation = document(validation_path)
        if validation.get('revision') != 9 or validation.get('passed',0) < (24 if 'field-' in validation_path else 10):
            raise RuntimeError('Недостаточный итоговый отчёт: '+validation_path)
        for source, recorded in validation.get('sourceSha256',{}).items():
            if digest(blob(source)) != recorded:
                raise RuntimeError('Устаревший отчёт '+validation_path+': '+source)
    def validate_field_aggregate(path: str, revision: int, required: set[str]) -> dict:
        report = document(path)
        if report.get('revision') != revision or report.get('failed') != 0:
            raise RuntimeError(f'{path}: требуется успешный цифровой отчёт revision {revision}.')
        suites = report.get('suites', [])
        if not isinstance(suites, list) or {row.get('name') for row in suites} != required:
            raise RuntimeError(f'{path}: отсутствует обязательный набор проверок.')
        if any(row.get('failed') != 0 or type(row.get('passed')) is not int or row['passed'] <= 0 for row in suites):
            raise RuntimeError(f'{path}: не все обязательные наборы прошли проверку.')
        for suite in suites:
            checks = suite.get('checks', [])
            if len(checks) != suite['passed'] or not all(
                (isinstance(item, str) and item.strip()) or
                (isinstance(item, dict) and item.get('passed') is True and item.get('name'))
                for item in checks
            ):
                raise RuntimeError(f'{path}: число проверок не подтверждено их результатами.')
        if report.get('passed') != sum(row['passed'] for row in suites):
            raise RuntimeError(f'{path}: итоговое число проверок не совпадает с наборами.')
        if not report.get('sourceSha256'):
            raise RuntimeError(f'{path}: отсутствуют хэши проверенных исходников.')
        for source, recorded in report['sourceSha256'].items():
            if digest(blob(source)) != recorded:
                raise RuntimeError(f'{path}: устаревший отчёт для {source}.')
        return report

    previous_field_report = validate_field_aggregate('assets/validation/field-v10.json', 10, {'interaction', 'properties', 'editor'})
    interaction_report = validate_field_aggregate('assets/validation/field-v12.json', 12, {'fields', 'physics', 'render', 'editor', 'audio'})
    browser_report = document('qa/responsive-layout-v12.json')
    if browser_report.get('revision') != 12 or len(browser_report.get('cases', [])) < 4:
        raise RuntimeError('Недостаточно фактических браузерных случаев v12.')
    for case in browser_report['cases']:
        if case.get('horizontalPageOverflow') or not case.get('withinViewport') or (case.get('kind')=='object-panel' and not case.get('sizeCellsShareOneRow')):
            raise RuntimeError('Браузерный отчёт содержит незакрытую проблему компоновки.')
    for source, recorded in browser_report.get('sourceSha256', {}).items():
        if digest(blob(source)) != recorded:
            raise RuntimeError('Устаревший браузерный отчёт v12: '+source)
    if not round_report.get('mountChecks') or not all(item.get('matched') for item in round_report['mountChecks']):
        raise RuntimeError('В круглом отчёте есть несовпадения монтажных осей.')

    html_path = 'dist/ASA-Robotics-Studio-v12.html'
    html = blob(html_path)
    if blob('main.html') != html:
        raise RuntimeError('Корневой main.html отличается от окончательного HTML v12.')
    if len(html)>25*1024*1024:
        raise RuntimeError('HTML превышает лимит одного статического файла 25 MiB.')
    if len(html) < 1_000_000 or b'<html' not in html.lower():
        raise RuntimeError('Зафиксированный HTML не похож на полную автономную сборку.')
    for marker in (b'custom-import-file', b'chassis-round-160', b'user-platform-200x148x4-v8', b'round-160-plate-v9', b'fu-detail-panel', b'battery-2x18650-longmount', b'editLocked', b'massMode', b'fu-preset-head', b'fu-material-cell', b'fu-course-hud', b'continuous-arch', b'football-32-panels', b'ASA-Robotics-Field', b'fm-gallery', b'fu-header-mass', b'stopAtFinish'):
        if marker not in html:
            raise RuntimeError(f'Зафиксированный HTML не содержит обязательную функциональность: {marker.decode()}')
    if re.search(rb'<script\b[^>]*\bsrc\s*=', html, re.I):
        raise RuntimeError('HTML содержит внешний script src; ожидается автономный файл.')

    author_manifest = document(AUTHOR_DIR + 'manifest-v8.json')
    if author_manifest.get('formatVersion') != 8:
        raise RuntimeError('Манифест авторской платформы не версии 8.')
    selected_author_models = [m for m in author_manifest['models'] if m.get('id') in AUTHOR_IDS]
    found_ids = {m['id'] for m in selected_author_models}
    if not {'chassis-user-platform-wide', 'mount-user-tt', 'caster-riser-user', 'board-spacer-4-v7',
            'range-eye-holder-hcsr04-v7', 'range-eye-holder-ping-v7', 'pusher-arm-v6'}.issubset(found_ids):
        raise RuntimeError('В манифесте отсутствует часть текущих авторских деталей.')
    filtered_author = {**author_manifest, 'models': selected_author_models,
        'profiles': {k:v for k,v in author_manifest.get('profiles', {}).items() if k == 'chassis-user-platform-wide'},
        'laser': {k:v for k,v in author_manifest.get('laser', {}).items() if k == 'chassis-user-platform-wide'},
        'plateOperations': {k:v for k,v in author_manifest.get('plateOperations', {}).items() if k == 'chassis-user-platform-wide'},
        'selectionNote': 'Изготовительный комплект выпуска v12 (геометрия v8/v9): только широкая авторская пластина и актуальные крепления. Полный исходный манифест находится в source ZIP.',
        'sourceManifestSha256': digest(blob(AUTHOR_DIR + 'manifest-v8.json')),
    }
    round_manifest = document(ROUND_DIR + 'manifest.json')
    if round_manifest.get('revision') != 9 or {f['filename'] for f in round_manifest['files']} != ROUND_FILES:
        raise RuntimeError('Состав круглого изготовительного манифеста изменился; проверьте whitelist упаковщика.')

    payload: dict[str, bytes] = {}
    entries: list[dict] = []

    def add(path: str, role: str, quantity: int | None = None, alternative: str | None = None,
            content: bytes | None = None) -> None:
        if path in payload:
            return
        data = blob(path) if content is None else content
        payload[path] = data
        entry = {'path': path, 'bytes': len(data), 'sha256': digest(data), 'role': role}
        if quantity is not None:
            entry['quantityPerRobot'] = quantity
        if alternative:
            entry['alternative'] = alternative
        entries.append(entry)

    for filename in ('FABRICATION-v9.txt', 'VALIDATION-v9.md', 'VALIDATION-v10.md', 'VALIDATION-v11.md', 'VALIDATION-v12.md'):
        add(filename, 'Инструкция / проверка')
    for suffix in ('stl', 'dxf', 'svg'):
        add(AUTHOR_DIR + 'user-platform-200x148x4-v8.' + suffix,
            'Два одинаковых цельных яруса авторского TT-робота', 2,
            'STL для печати либо DXF/SVG для резки с отдельной обработкой карманов и зенковок')
    add(AUTHOR_DIR + 'user-tt-bracket.stl', 'Щёки крепления двух TT', 4)
    add(AUTHOR_DIR + 'user-caster-spacer-10.stl', 'Проставки заднего колеса авторской сборки', 4)
    for stem, quantity, role in (
        ('board-spacer-4-v7', 4, 'Изолирующие проставки L298N; обе сборки'),
        ('range-eye-holder-hcsr04-v7', 1, 'Кронштейн HC-SR04; обе сборки'),
        ('range-eye-holder-ping-v7', 1, 'Кронштейн PING; обе сборки'),
        ('pusher-arm-70-v6', 1, 'Планка SG90; только авторская сборка'),
    ):
        for suffix in ('stl', 'step'):
            add(AUTHOR_DIR + stem + '.' + suffix, role, quantity,
                'STL для печати; STEP для редактирования. Кронштейн выбирается под установленный датчик.')
    add(AUTHOR_DIR + 'manifest-v8.json', 'Отобранный манифест текущих авторских деталей', content=json_bytes(filtered_author))
    add(AUTHOR_DIR + 'mounting-validation-v8.json', 'Исходные операции и контрольные суммы пользовательских оригиналов')

    for model in selected_author_models:
        for record in model.get('downloadFiles', []):
            path = AUTHOR_DIR + record['filename']
            if path in payload and record.get('sha256') and digest(payload[path]) != record['sha256']:
                raise RuntimeError(f'Файл не совпадает с авторским манифестом: {path}')

    for record in round_manifest['files']:
        name = record['filename']
        path = ROUND_DIR + name
        if digest(blob(path)) != record['sha256']:
            raise RuntimeError(f'Файл не совпадает с круглым манифестом: {path}')
        quantity = 2 if ('plate' in name or 'clamp' in name or 'wheel' in name) else 1
        add(path, record.get('label', name), quantity,
            'Цельное колесо либо диск + гибкая шина; STL либо DXF/SVG для пластины')
    for filename in ('README.md', 'manifest.json', 'mounting-map.json', 'generate.py'):
        add(ROUND_DIR + filename, 'Круглая сборка: инструкция / геометрия / отверстия')

    for filename in ('TT65-whole-wheel.stl', 'TT65-hub.stl', 'TT65-TPU-tyre.stl', 'TT-shaft-fit-coupon.stl'):
        add(WHEEL_DIR + filename, 'Печатный аналог TT65 или пробник DD',
            1 if 'coupon' in filename else 2, 'Цельное колесо либо диск + гибкая шина; сначала пробник')
    add('assets/ATTRIBUTION.md', 'Источники и авторство')
    for path in sorted(p for p in committed_paths if p.startswith('assets/licenses/')):
        add(path, 'Лицензия исходной модели')
    for path in ('qa/mechanics-v8-report.json', 'qa/round-v9-report.json', 'qa/round-v9-fabrication-report.json', 'assets/validation/field-v9.json', 'assets/validation/pusher-v9.json', 'assets/validation/field-v10.json', 'assets/validation/field-v12.json', 'assets/validation/fields-v12.json', 'assets/validation/physics-v12.json', 'assets/validation/render-v12.json', 'assets/validation/editor-v12.json', 'assets/validation/audio-v12.json', 'qa/responsive-layout-v12.json'):
        add(path, 'Машиночитаемая цифровая проверка; физического испытания нет')

    manifest = {
        'revision': 12, 'sourceCommit': head, 'units': 'mm', 'scale': '1:1',
        'geometryRevision': {'authorChassis': 8, 'roundChassis': 9},
        'physicallyAssembled': False,
        'scope': 'Только широкая авторская TT65 и авторская круглая N20/42; электроника и крепёж покупные.',
        'excludedHistoricalVariants': ['narrow 138 mm', 'oval chassis', 'TT60', 'old battery/breadboard trays'],
        'notes': [
            'Количество относится к одной выбранной сборке, не к двум одновременно.',
            'STL/DXF/SVG пластины и цельное/составное колесо — альтернативные способы изготовления.',
            'Требуются сверка покупных деталей, посадочный пробник и пробная физическая сборка.',
            'Оригинальные CAD, полная история и скрипты доступны в source ZIP из того же git commit.',
        ],
        'authorValidation': {k: author_report[k] for k in ('cases', 'pairChecks', 'booleanPairs')},
        'roundValidation': {k: round_report[k] for k in ('cases', 'pairChecks', 'booleanPairs')},
        'files': entries,
    }
    payload['PACKING-LIST-v12.json'] = json_bytes(manifest)
    epoch = int(git(repo, 'show', '-s', '--format=%ct', head).decode().strip())
    stamp = datetime.fromtimestamp(max(epoch, 315532800), timezone.utc).timetuple()[:6]
    output.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix='asa-v12-package-', dir=output.parent) as temporary:
        stage = Path(temporary)
        html_out = stage / 'ASA-Robotics-Studio-v12.html'
        html_out.write_bytes(html)
        fabrication_out = stage / 'ASA-Robotics-Fabrication-v12.zip'
        with zipfile.ZipFile(fabrication_out, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            archive.comment = ('ASA Robotics Studio v12; CAD v8/v9; git ' + head).encode()
            for path, data in sorted(payload.items()):
                info = zipfile.ZipInfo(path, stamp)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o100644 << 16
                archive.writestr(info, data, compresslevel=9)
        with zipfile.ZipFile(fabrication_out) as archive:
            if archive.testzip() is not None:
                raise RuntimeError('Ошибка CRC в изготовительном ZIP.')
            for path, data in payload.items():
                if digest(archive.read(path)) != digest(data):
                    raise RuntimeError(f'Ошибка упаковки {path}')

        source_out = stage / 'ASA-Robotics-Studio-v12-source.zip'
        subprocess.run(['git', '-C', str(repo), 'archive', '--format=zip',
                        '--prefix=ASA-Robotics-Studio-v12-source/', f'--output={source_out}', head], check=True)
        with zipfile.ZipFile(source_out) as archive:
            if archive.comment.decode() != head:
                raise RuntimeError('Git commit в source ZIP не совпадает с финальным HEAD.')
            archived_html = archive.read('ASA-Robotics-Studio-v12-source/' + html_path)
            if digest(archived_html) != digest(html):
                raise RuntimeError('HTML и source ZIP относятся к разным данным.')
            if archive.read('ASA-Robotics-Studio-v12-source/main.html') != html:
                raise RuntimeError('Корневой main.html в source ZIP отличается от HTML выпуска.')
        clean_head(repo, expected)
        release = {
            'revision': 12, 'commit': head,
            'packagedAtUtc': datetime.now(timezone.utc).isoformat(),
            'sourceArchiveMethod': 'git archive --format=zip of clean final HEAD',
            'htmlMethod': 'Exact committed main.html = dist/ASA-Robotics-Studio-v12.html; not rebuilt by packaging',
            'fabricationFiles': len(payload),
            'validation': {'revision10Checks': previous_field_report['passed'], 'revision12Checks': interaction_report['passed'], 'browserLayoutCases': len(browser_report['cases']), 'revision12Suites': [{k: row[k] for k in ('name', 'passed', 'failed')} for row in interaction_report['suites']]},
            'files': [{'filename': p.name, 'bytes': p.stat().st_size, 'sha256': digest(p.read_bytes())}
                      for p in (html_out, fabrication_out, source_out)],
        }
        release_out = stage / 'ASA-Robotics-Studio-v12-release.json'
        release_out.write_bytes(json_bytes(release))
        output.mkdir(parents=True, exist_ok=True)
        for path in (html_out, fabrication_out, source_out, release_out):
            os.replace(path, output / path.name)
    return {'outputDirectory': str(output), **release}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=DEFAULT_REPO)
    parser.add_argument('--output-dir', type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument('--expected-commit', required=True, help='Полный SHA финального чистого HEAD после build и commit')
    args = parser.parse_args()
    if not re.fullmatch(r'[0-9a-f]{40}', args.expected_commit):
        parser.error('--expected-commit должен быть полным SHA-1 git commit из 40 строчных hex-символов')
    try:
        result = run(args.repo, args.output_dir, args.expected_commit)
    except (RuntimeError, subprocess.CalledProcessError, OSError, ValueError, KeyError) as error:
        parser.exit(1, f'Упаковка остановлена: {error}\n')
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
