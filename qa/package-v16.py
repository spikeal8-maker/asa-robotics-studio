#!/usr/bin/env python3
"""Package a committed ASA v16 release without changing the checkout.

Run only after the final build, validation, and final git commit:
  python qa/package-v16.py --repo . --output-dir ../asa-v16-deliverables --expected-commit "$(git rev-parse HEAD)"

This targets the Sites checkout, where both main.html and dist are committed;
the public GitHub sync excludes the generated dist directory. The final HTML is
read from that commit, not rebuilt. The source archive is `git archive` of the
same commit. Fabrication files are explicitly whitelisted.
"""
from __future__ import annotations

import argparse
import base64
from datetime import datetime, timezone
import hashlib
import gzip
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile
import zipfile

DEFAULT_REPO = Path('/workspace/sites/asa-robotics-studio/.sites-checkout')
DEFAULT_OUTPUT = Path('/workspace/scratch/11f9f966e5f8/asa-v16-deliverables')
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


def validate_gpu_depth_report(report: dict, read_blob) -> dict:
    """Require executed native GLES evidence, without calling it browser GPU QA."""
    if report.get('passed') is not True or report.get('browserWebGL') is not False:
        raise RuntimeError('GPU depth: требуется успешная фактическая проверка EGL/GLES, отдельно от браузера.')
    if (not isinstance(report.get('api'), str) or not report['api'].startswith('OpenGL ES 3.') or
            not isinstance(report.get('renderer'), str) or not report['renderer'].strip() or
            report.get('depthBits') != 24):
        raise RuntimeError('GPU depth: не подтверждены API, растеризатор и 24-битный depth buffer.')
    cases = report.get('cases')
    if (not isinstance(cases, list) or len(cases) != 4 or
            not all(isinstance(case, dict) for case in cases) or
            {case.get('view') for case in cases} != {'top', 'oblique', 'low', 'far'}):
        raise RuntimeError('GPU depth: необходимы четыре разных фактических ракурса.')
    for case in cases:
        for key in ('inkPixels', 'missingBefore', 'missingAfter', 'bodyPixels', 'bodyPixelsChangedByDecals'):
            if type(case.get(key)) is not int or case[key] < 0:
                raise RuntimeError('GPU depth: отсутствует фактическое число пикселей ' + key)
        if case['inkPixels'] <= 80 or case['bodyPixels'] <= 0:
            raise RuntimeError('GPU depth: ракурс не содержит видимой линии или корпуса.')
        if case['missingAfter'] != 0 or case['bodyPixelsChangedByDecals'] != 0:
            raise RuntimeError('GPU depth: остались пропуски разметки или она перекрывает корпус.')
        if case['missingBefore'] > case['inkPixels']:
            raise RuntimeError('GPU depth: число пропущенных пикселей превышает саму линию.')
    if sum(case['missingBefore'] for case in cases) <= 30:
        raise RuntimeError('GPU depth: исходная ошибка не воспроизведена контрольным вариантом.')
    sources = report.get('sourceHashes')
    required = {'src/field-decals-v16.js', 'src/scene.js', 'src/field-feedback-v12.js',
                'src/field-image-surface-v13.js', 'qa/export-ground-gpu-v16.mjs', 'qa/gpu-depth-v16.py'}
    if not isinstance(sources, dict) or not required.issubset(sources):
        raise RuntimeError('GPU depth: отсутствуют хэши производственной геометрии и исполняемого harness.')
    for source, recorded in sources.items():
        if (not isinstance(source, str) or not source or not isinstance(recorded, str) or
                not re.fullmatch(r'[a-f0-9]{64}', recorded) or digest(read_blob(source)) != recorded):
            raise RuntimeError('GPU depth: устаревшая проверка исходника ' + str(source))
    return report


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
        if not isinstance(suites, list) or len(suites) != len(required) or {row.get('name') for row in suites} != required:
            raise RuntimeError(f'{path}: отсутствует обязательный набор проверок.')
        if any(row.get('failed') != 0 or type(row.get('passed')) is not int or row['passed'] <= 0 for row in suites):
            raise RuntimeError(f'{path}: не все обязательные наборы прошли проверку.')
        for suite in suites:
            checks = suite.get('checks', [])
            if not isinstance(checks, list) or len(checks) != suite['passed'] or not all(
                (isinstance(item, str) and item.strip()) or
                (isinstance(item, dict) and item.get('passed') is True and isinstance(item.get('name'), str) and item['name'].strip())
                for item in checks
            ):
                raise RuntimeError(f'{path}: число проверок не подтверждено их результатами.')
            names = [item if isinstance(item, str) else item['name'] for item in checks]
            if len(set(names)) != len(names):
                raise RuntimeError(f'{path}: одна проверка посчитана несколько раз.')
            child_path = suite.get('report')
            if not isinstance(child_path, str) or not child_path:
                raise RuntimeError(f'{path}: отсутствует исходный отчёт набора.')
            child = document(child_path)
            if child.get('revision') != revision or child.get('failed', 0) != 0 or child.get('passed') != suite['passed'] or child.get('checks') != checks:
                raise RuntimeError(f'{path}: итог не совпадает с исходным отчётом {child_path}.')
            if revision == 14 and child.get('failed') != 0:
                raise RuntimeError(f'{child_path}: требуется явный failed: 0 для итогового набора v14.')
            if child.get('staleSources') or child.get('failures'):
                raise RuntimeError(f'{child_path}: есть ошибки или устаревшие исходники.')
            child_sources = child.get('sourceSha256')
            if not isinstance(child_sources, dict) or not child_sources:
                raise RuntimeError(f'{child_path}: отсутствуют хэши проверенных исходников.')
            for source, recorded in child_sources.items():
                if not isinstance(recorded, str) or not re.fullmatch(r'[a-f0-9]{64}', recorded) or digest(blob(source)) != recorded:
                    raise RuntimeError(f'{child_path}: SHA исходника не совпадает с финальным HEAD для {source}.')
                if report.get('sourceSha256', {}).get(source) != recorded:
                    raise RuntimeError(f'{path}: хэш исходника {source} не подтверждён итоговым отчётом.')
            if report.get('sourceSha256', {}).get(child_path) != digest(blob(child_path)):
                raise RuntimeError(f'{path}: не подтверждён хэш исходного отчёта {child_path}.')
        if report.get('passed') != sum(row['passed'] for row in suites):
            raise RuntimeError(f'{path}: итоговое число проверок не совпадает с наборами.')
        if not isinstance(report.get('sourceSha256'), dict) or not report['sourceSha256']:
            raise RuntimeError(f'{path}: отсутствуют хэши проверенных исходников.')
        for source, recorded in report['sourceSha256'].items():
            if not isinstance(recorded, str) or not re.fullmatch(r'[a-f0-9]{64}', recorded) or digest(blob(source)) != recorded:
                raise RuntimeError(f'{path}: устаревший отчёт для {source}.')
        return report

    previous_field_report = validate_field_aggregate('assets/validation/field-v10.json', 10, {'interaction', 'properties', 'editor'})
    legacy_field_report = validate_field_aggregate('assets/validation/field-v12.json', 12, {'fields', 'physics', 'render', 'editor', 'audio'})
    reference_field_report = validate_field_aggregate('assets/validation/field-v13.json', 13, {'courses', 'field-image', 'editor-images', 'image-sensors', 'reference-drive'})
    current_field_report = validate_field_aggregate('assets/validation/field-v14.json', 14, {'field-world', 'previews', 'program', 'controls'})
    browser_report = document('qa/responsive-layout-v16.json')
    if browser_report.get('revision') != 16 or not isinstance(browser_report.get('cases'), list) or len(browser_report['cases']) < 4:
        raise RuntimeError('Недостаточно фактических браузерных случаев v16.')
    for case in browser_report['cases']:
        viewport = case.get('viewport', {})
        if not case.get('kind') or any(type(viewport.get(key)) not in (int, float) or not 0 < viewport[key] < 10000 for key in ('width', 'height')):
            raise RuntimeError('В браузерном отчёте отсутствует измеренный размер окна.')
        if case.get('horizontalPageOverflow') is not False or case.get('withinViewport') is not True or (case.get('kind')=='object-panel' and case.get('sizeCellsShareOneRow') is not True):
            raise RuntimeError('Браузерный отчёт содержит незакрытую проблему компоновки.')
    if not isinstance(browser_report.get('sourceSha256'), dict) or not browser_report['sourceSha256']:
        raise RuntimeError('В браузерном отчёте v16 отсутствуют хэши проверенных исходников.')
    for source, recorded in browser_report['sourceSha256'].items():
        if not isinstance(recorded, str) or not re.fullmatch(r'[a-f0-9]{64}', recorded) or digest(blob(source)) != recorded:
            raise RuntimeError('Устаревший браузерный отчёт v16: '+source)
    if not round_report.get('mountChecks') or not all(item.get('matched') for item in round_report['mountChecks']):
        raise RuntimeError('В круглом отчёте есть несовпадения монтажных осей.')

    html_path = 'dist/ASA-Robotics-Studio-v16.html'
    html = blob(html_path)
    if blob('main.html') != html:
        raise RuntimeError('Корневой main.html отличается от окончательного HTML v16.')
    if len(html)>25*1024*1024:
        raise RuntimeError('HTML превышает лимит одного статического файла 25 MiB.')
    if len(html) < 1_000_000 or b'<html' not in html.lower():
        raise RuntimeError('Зафиксированный HTML не похож на полную автономную сборку.')
    # The v16 application retains the established v15 gzip container ID;
    # changing a release number does not change that standalone file protocol.
    payload_matches = re.findall(rb'<script\b([^>]*)>(.*?)</script\s*>', html, re.I | re.S)
    payload_rows = [(attrs, content) for attrs, content in payload_matches
                    if re.search(rb'\bid\s*=\s*["\']asa-payload-v15["\']', attrs, re.I)]
    if len(payload_rows) != 1:
        raise RuntimeError('HTML должен содержать ровно один встроенный gzip payload v15.')
    attrs, encoded = payload_rows[0]
    if not re.search(rb'\btype\s*=\s*["\']application/gzip-base64["\']', attrs, re.I):
        raise RuntimeError('Не указан автономный формат application/gzip-base64.')
    checksum = re.search(rb'\bdata-sha256\s*=\s*["\']([a-f0-9]{64})["\']', attrs)
    if not checksum:
        raise RuntimeError('Для payload отсутствует SHA-256 распакованного кода.')
    compressed = base64.b64decode(encoded.strip(), validate=True)
    script = gzip.decompress(compressed)
    if not 1_000_000 < len(script) < 64 * 1024 * 1024 or digest(script) != checksum.group(1).decode():
        raise RuntimeError('Размер или SHA-256 распакованного payload не совпадает с зафиксированным HTML.')
    script.decode('utf-8')
    functionality = html + b'\n' + script
    for marker in (b'custom-import-file', b'chassis-round-160', b'user-platform-200x148x4-v8', b'round-160-plate-v9', b'fu-detail-panel', b'battery-2x18650-longmount', b'editLocked', b'massMode', b'fu-preset-head', b'fu-material-cell', b'fu-course-hud', b'continuous-arch', b'football-32-panels', b'ASA-Robotics-Field', b'fm-gallery', b'fu-header-mass', b'stopAtFinish', b'fu-image-section', b'fu-image-sensing', b'pixelWidth', b'short-track', b'modular-course', b'line-network', b'ps-scratch', b'ps-code', b'circuit-v14-caption', b'cu-ready-robots', b'coffee-cup-handle', b'grid-wall'):
        if marker not in functionality:
            raise RuntimeError(f'Зафиксированный HTML не содержит обязательную функциональность: {marker.decode()}')
    for marker in (b'asa_robot_joint_set', b'asa_robot_gripper', b'ROBOT_CREATE_VARIABLE', b'asa-robot-program', b'blocklyFlyout', b'arm-articulated', b'arm-parallel'):
        if marker not in script:
            raise RuntimeError('Распакованная программа не содержит компонент v15: ' + marker.decode())
    for marker in (b'robot_start', b'robot_forever', b'robot_motor_stop', b'data-control-value',
                   b'asa_robot_tool', b'asa_robot_tool_active', b'arm-tool-picker',
                   b'arm-suction-cup', b'arm-pen-tip'):
        if marker not in script:
            raise RuntimeError('Распакованная программа не содержит компонент v16: ' + marker.decode())
    executable_scripts = [content for attributes, content in payload_matches if (attributes, content) not in payload_rows]
    bootstrap = b'\n'.join(executable_scripts)
    if b'DecompressionStream' not in bootstrap or b'asa-payload-v15' not in bootstrap:
        raise RuntimeError('Отсутствует загрузчик автономного gzip payload.')
    build_source = blob('build.mjs')
    for marker in (b"from 'fflate'", b'gunzipSync(data)', b"new DecompressionStream('gzip')"):
        if marker not in build_source:
            raise RuntimeError('Загрузчик должен сохранять встроенный fflate fallback: ' + marker.decode())
    for marker in (b'Third-party licenses', b'three/LICENSE', b'cannon-es/LICENSE', b'scratch-blocks/LICENSE', b'fflate/LICENSE', b'Apache License', b'Copyright (c) 2023 Arjun Barrett', b'Blockly 12.5.1'):
        if marker not in html:
            raise RuntimeError('Автономный HTML потерял обязательную лицензию: ' + marker.decode())

    if re.search(rb'<script\b[^>]*\bsrc\s*=', html, re.I):
        raise RuntimeError('HTML содержит внешний script src; ожидается автономный файл.')

    for path in ('VALIDATION-v16.md', 'docs/manipulators-v16.md', 'docs/programming-v16.md',
                 'qa/manipulator-v16.test.mjs', 'qa/program-simple-v16.test.mjs',
                 'qa/physics-v16.test.mjs', 'qa/rendering-v16.test.mjs', 'qa/basketball-v16.test.mjs',
                 'assets/validation/basketball-v16.png',
                 'qa/export-ground-gpu-v16.mjs', 'qa/gpu-depth-v16.py',
                 'qa/collect-field-v16.mjs', 'qa/package-v16.py', 'VALIDATION-v15.md', 'VALIDATION-v14.md', 'docs/scratch-editor-v15.md', 'docs/fields-v14.md', 'docs/asa-lab-integration-v14.md',
                 'qa/program-scratch-v15.test.mjs', 'qa/build-scratch-assets-v15.mjs',
                 'qa/program-v14.test.mjs', 'qa/previews-v14.test.mjs',
                 'qa/render-robot-presets-v14.mjs', 'qa/field-world-v14.test.mjs'):
        if not blob(path).strip():
            raise RuntimeError(f'Обязательный документ или тест пуст: {path}')

    # Reused electronics are original immutable ASA Lab assets. Adaptations have
    # separate records; their executed QA hashes bind the final local bytes.
    electronics_root = 'assets/asa-lab-v14/'
    electronics_provenance = document(electronics_root + 'provenance.json')
    if electronics_provenance.get('repository') != 'spikeal8-maker/asa-lab' or not re.fullmatch(r'[a-f0-9]{40}', electronics_provenance.get('ref', '')):
        raise RuntimeError('Не указан точный исходный Git commit SVG и блоков ASA Lab.')
    def provenance_path(relative: str) -> str:
        if not isinstance(relative, str) or not relative or '\\' in relative or PurePosixPath(relative).is_absolute() or '..' in PurePosixPath(relative).parts:
            raise RuntimeError('Недопустимый путь в provenance ASA Lab.')
        return electronics_root + relative
    def git_blob_digest(data: bytes) -> str:
        return hashlib.sha1(b'blob ' + str(len(data)).encode('ascii') + b'\0' + data).hexdigest()
    original_svg = electronics_provenance.get('files', [])
    adaptations = electronics_provenance.get('adaptations', [])
    if not original_svg or {r.get('path') for r in adaptations} != {'battery-2x18650.svg', 'line-sensor-ky033.svg'}:
        raise RuntimeError('Неполный provenance оригинальных SVG и двух адаптаций.')
    declared_svg = set()
    for row in original_svg:
        path = provenance_path(row.get('path'))
        data = blob(path)
        if b'<svg' not in data or digest(data) != row.get('sha256') or git_blob_digest(data) != row.get('gitBlob'):
            raise RuntimeError('SVG отличается от оригинала ASA Lab: ' + path)
        if path in declared_svg:
            raise RuntimeError('SVG дважды указан в provenance: ' + path)
        declared_svg.add(path)
    for row in adaptations:
        path = provenance_path(row.get('path'))
        if b'<svg' not in blob(path) or not row.get('source') or not row.get('changes'):
            raise RuntimeError('Не описана адаптация SVG: ' + path)
        if current_field_report['sourceSha256'].get(path) != digest(blob(path)):
            raise RuntimeError('Адаптация SVG не привязана к выполненным проверкам: ' + path)
        declared_svg.add(path)
    actual_svg = {path for path in committed_paths if path.startswith(electronics_root) and path.endswith('.svg')}
    if declared_svg != actual_svg:
        raise RuntimeError('Состав SVG в HEAD отличается от provenance ASA Lab.')
    block_sources = electronics_provenance.get('blockSources', [])
    if len(block_sources) < 3:
        raise RuntimeError('Отсутствуют исходные определения, схема или оформление блоков ASA Lab.')
    for row in block_sources:
        path = provenance_path(row.get('path'))
        if git_blob_digest(blob(path)) != row.get('gitBlob'):
            raise RuntimeError('Исходный файл блоков отличается от ASA Lab: ' + path)

    # V15 gates add to, rather than replace, the historical physics/CAD suites.
    v15_reports = {}
    for name, minimum in (('physics', 14), ('rendering', 8), ('program-scratch', 12), ('manipulator', 14), ('electronics', 4)):
        report_path = f'assets/validation/{name}-v15.json'
        report = document(report_path)
        checks = report.get('checks')
        if (report.get('revision') != 15 or report.get('failed') != 0 or report.get('failures') or
                report.get('staleSources') or type(report.get('passed')) is not int or report['passed'] < minimum or
                not isinstance(checks, list) or len(checks) != report['passed']):
            raise RuntimeError('Не выполнен обязательный набор v15: ' + report_path)
        names = [item if isinstance(item, str) else item.get('name') if isinstance(item, dict) and item.get('passed') is True else None for item in checks]
        if not all(isinstance(item, str) and item.strip() for item in names) or len(set(names)) != len(names):
            raise RuntimeError('Некорректный список фактических проверок: ' + report_path)
        sources = report.get('sourceSha256')
        if not isinstance(sources, dict) or not sources:
            raise RuntimeError('Отчёт v15 не привязан к проверенным исходникам: ' + report_path)
        for source, recorded in sources.items():
            if not isinstance(recorded, str) or not re.fullmatch(r'[a-f0-9]{64}', recorded) or digest(blob(source)) != recorded:
                raise RuntimeError('Устаревший отчёт v15: ' + report_path + ': ' + source)
        v15_reports[name] = report
    v16_report = validate_field_aggregate('assets/validation/field-v16.json', 16, {'rendering', 'physics', 'program-simple', 'manipulator', 'basketball'})
    gpu_report = validate_gpu_depth_report(document('assets/validation/gpu-depth-v16.json'), blob)
    if v15_reports['program-scratch'].get('engine') != 'scratch-blocks 2.1.19' or v15_reports['program-scratch'].get('nativeHeadlessConnections') is not True:
        raise RuntimeError('Не подтверждено использование настоящего Scratch 2.1.19 и его соединений.')
    dependencies = document('package.json').get('dependencies', {})
    if dependencies.get('scratch-blocks') != '2.1.19' or dependencies.get('fflate') != '0.8.2':
        raise RuntimeError('Изменились закреплённые версии Scratch или автономного загрузчика.')
    scratch_manifest = document('assets/asa-lab-v15/provenance.json')
    if (scratch_manifest.get('repository') != 'spikeal8-maker/asa-lab' or
            scratch_manifest.get('commit') != 'c63d19de69e63bcc9cb51e64ea35f3cabe600679' or
            scratch_manifest.get('version') != '2.1.19' or scratch_manifest.get('definitionCount') != 63):
        raise RuntimeError('Неполное происхождение нативного редактора Scratch.')
    expected_scratch_sources = {'arduino-block-ui.ts', 'arduino-block-appearance.ts', 'arduino-block-schema.ts', 'arduino-block-definitions.ts', 'arduino-blocks.ts', 'arduino-block-support.ts'}
    native_sources = scratch_manifest.get('files', [])
    if {PurePosixPath(row.get('path', '')).name for row in native_sources} != expected_scratch_sources or len(native_sources) != len(expected_scratch_sources):
        raise RuntimeError('Не полный набор оригинальных ASA исходников Scratch.')
    for row in native_sources:
        source = row.get('path', '')
        if not source.startswith('assets/asa-lab-v15/source/') or '..' in PurePosixPath(source).parts:
            raise RuntimeError('Неверный путь исходника Scratch.')
        data = blob(source)
        if digest(data) != row.get('sha256') or git_blob_digest(data) != row.get('gitBlob') or len(data) != row.get('bytes'):
            raise RuntimeError('Исходник Scratch отличается от приобретённого ASA оригинала: ' + source)
    scratch_media_source = blob('src/scratch-media-v15.js').decode('utf-8')
    media_match = re.search(r'export const SCRATCH_MEDIA=(\{.*?\});', scratch_media_source, re.S)
    media = json.loads(media_match.group(1)) if media_match else {}
    if set(media) != {'sprites.png', 'zoom-in.svg', 'zoom-out.svg', 'zoom-reset.svg'}:
        raise RuntimeError('Отсутствуют автономные изображения интерфейса Scratch.')
    media_provenance = {row.get('name'): row for row in scratch_manifest.get('media', [])}
    if set(media_provenance) != set(media):
        raise RuntimeError('Не сохранены контрольные суммы оригинальных media Scratch.')
    for name, url in media.items():
        if not isinstance(url, str) or not url.startswith('data:image/') or ';base64,' not in url:
            raise RuntimeError('Изображение Scratch требует внешней сети: ' + name)
        data = base64.b64decode(url.split(',', 1)[1], validate=True)
        if not data or (name.endswith('.svg') and b'<svg' not in data) or (name.endswith('.png') and not data.startswith(b'\x89PNG\r\n\x1a\n')):
            raise RuntimeError('Повреждено встроенное изображение Scratch: ' + name)
        if digest(data) != media_provenance[name].get('sha256') or len(data) != media_provenance[name].get('bytes') or media_provenance[name].get('package') != 'scratch-blocks@2.1.19':
            raise RuntimeError('Изображение отличается от original media Scratch 2.1.19: ' + name)
    scratch_license = blob('assets/asa-lab-v15/SCRATCH-BLOCKS-LICENSE')
    if b'Apache License' not in scratch_license or digest(scratch_license) != scratch_manifest.get('license', {}).get('sha256'):
        raise RuntimeError('Не сохранена оригинальная лицензия Scratch Blocks.')

    preview_provenance_path = 'assets/previews/robot-presets-v14.json'
    preview_provenance = document(preview_provenance_path)
    if (preview_provenance.get('frameCount'), preview_provenance.get('width'), preview_provenance.get('height')) != (24,160,108):
        raise RuntimeError('Неподтверждённый формат вращающихся превью роботов.')
    if not preview_provenance.get('sourceSha256'):
        raise RuntimeError('В provenance превью отсутствуют исходники CAD и генератора.')
    for source, recorded in preview_provenance['sourceSha256'].items():
        if digest(blob(source)) != recorded:
            raise RuntimeError('Превью роботов построено по другой геометрии: ' + source)
    sprite_source = blob('src/robot-preset-sprites-v14.js').decode('utf-8')
    sprite_match = re.search(r'ROBOT_PRESET_SPRITES_V14\s*=\s*(\{.*?\});', sprite_source, re.S)
    if not sprite_match:
        raise RuntimeError('Отсутствуют встроенные вращающиеся превью роботов.')
    sprites = json.loads(sprite_match.group(1))
    for name in ('user','round'):
        path = 'assets/previews/robot-' + name + '-v14.webp'
        image = blob(path)
        if image[:4] != b'RIFF' or image[8:12] != b'WEBP' or preview_provenance.get('models', {}).get(name, {}).get('bytes') != len(image):
            raise RuntimeError('Файл превью не соответствует provenance: ' + path)
        encoded = sprites.get(name, '')
        if not encoded.startswith('data:image/webp;base64,') or base64.b64decode(encoded.split(',',1)[1],validate=True) != image:
            raise RuntimeError('Встроенное превью отличается от проверенного изображения: ' + path)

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
        'selectionNote': 'Изготовительный комплект выпуска v16 (геометрия v8/v9): только широкая авторская пластина и актуальные крепления. Полный исходный манифест находится в source ZIP.',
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

    for filename in ('FABRICATION-v9.txt', 'VALIDATION-v9.md', 'VALIDATION-v10.md', 'VALIDATION-v11.md', 'VALIDATION-v12.md', 'VALIDATION-v13.md', 'VALIDATION-v14.md', 'VALIDATION-v15.md', 'VALIDATION-v16.md'):
        add(filename, 'Инструкция / проверка')
    for filename in ('docs/reference-fields-v13.md', 'docs/field-images-v13.md', 'docs/fields-v14.md', 'docs/asa-lab-integration-v14.md', 'docs/scratch-editor-v15.md', 'docs/manipulators-v16.md', 'docs/programming-v16.md'):
        add(filename, 'Поля и изображения: размеры, источники, возможности и ограничения')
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
    for path in ('qa/mechanics-v8-report.json', 'qa/round-v9-report.json', 'qa/round-v9-fabrication-report.json', 'assets/validation/field-v9.json', 'assets/validation/pusher-v9.json', 'assets/validation/field-v10.json', 'assets/validation/field-v12.json', 'assets/validation/fields-v12.json', 'assets/validation/physics-v12.json', 'assets/validation/render-v12.json', 'assets/validation/editor-v12.json', 'assets/validation/audio-v12.json', 'assets/validation/field-v13.json', 'assets/validation/courses-v13.json', 'assets/validation/field-image-v13.json', 'assets/validation/editor-images-v13.json', 'assets/validation/image-sensors-v13.json', 'assets/validation/reference-drive-v13.json', 'qa/responsive-layout-v12.json', 'qa/responsive-layout-v13.json'):
        add(path, 'Машиночитаемая цифровая проверка; физического испытания нет')

    for path in sorted(path for path in committed_paths if path.startswith(electronics_root)):
        add(path, 'SVG схемы / определения блоков / происхождение из ASA Lab; не изготовительная деталь')
    for path in ('assets/validation/field-v14.json', 'qa/responsive-layout-v14.json',
                 preview_provenance_path, 'assets/previews/robot-user-v14.webp', 'assets/previews/robot-round-v14.webp'):
        add(path, 'Проверка v14 / воспроизводимый предпросмотр двух сборок')
    for suite in current_field_report['suites']:
        add(suite['report'], 'Исполненный набор проверок v14 с хэшами исходников')

    for path in sorted(path for path in committed_paths if path.startswith('assets/asa-lab-v15/')):
        add(path, 'Исходники Scratch / лицензия / подтверждённое происхождение; не изготовительная деталь')
    for name in v15_reports:
        add(f'assets/validation/{name}-v15.json', 'Исполненный набор проверок v15 с хэшами исходников')
    add('qa/responsive-layout-v15.json', 'Фактическая браузерная проверка компоновки v15')
    add('qa/responsive-layout-v16.json', 'Фактическая браузерная проверка компоновки v16')
    add('assets/validation/field-v16.json', 'Итог выполненных наборов v16 с хэшами исходников')
    add('assets/validation/gpu-depth-v16.json', 'Проверка растеризации EGL/GLES: не аппаратный браузерный benchmark')
    for suite in v16_report['suites']:
        add(suite['report'], 'Исполненный набор проверок v16 с хэшами исходников')

    manifest = {
        'revision': 16, 'sourceCommit': head, 'units': 'mm', 'scale': '1:1',
        'geometryRevision': {'authorChassis': 8, 'roundChassis': 9},
        'physicallyAssembled': False,
        'scope': 'Только широкая авторская TT65 и авторская круглая N20/42; электроника и крепёж покупные.',
        'excludedHistoricalVariants': ['narrow 138 mm', 'oval chassis', 'TT60', 'old battery/breadboard trays'],
        'notes': [
            'Количество относится к одной выбранной сборке, не к двум одновременно.',
            'STL/DXF/SVG пластины и цельное/составное колесо — альтернативные способы изготовления.',
            'Требуются сверка покупных деталей, посадочный пробник и пробная физическая сборка.',
            'Оригинальные CAD, полная история и скрипты доступны в source ZIP из того же git commit.',
            'Манипуляторы v16 — авторские модели симуляции; изготовительные STL для них не заявлены.',
        ],
        'authorValidation': {k: author_report[k] for k in ('cases', 'pairChecks', 'booleanPairs')},
        'roundValidation': {k: round_report[k] for k in ('cases', 'pairChecks', 'booleanPairs')},
        'files': entries,
    }
    payload['PACKING-LIST-v16.json'] = json_bytes(manifest)
    epoch = int(git(repo, 'show', '-s', '--format=%ct', head).decode().strip())
    stamp = datetime.fromtimestamp(max(epoch, 315532800), timezone.utc).timetuple()[:6]
    output.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix='asa-v16-package-', dir=output.parent) as temporary:
        stage = Path(temporary)
        html_out = stage / 'ASA-Robotics-Studio-v16.html'
        html_out.write_bytes(html)
        fabrication_out = stage / 'ASA-Robotics-Fabrication-v16.zip'
        with zipfile.ZipFile(fabrication_out, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            archive.comment = ('ASA Robotics Studio v16; CAD v8/v9; git ' + head).encode()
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

        source_out = stage / 'ASA-Robotics-Studio-v16-source.zip'
        subprocess.run(['git', '-C', str(repo), 'archive', '--format=zip',
                        '--prefix=ASA-Robotics-Studio-v16-source/', f'--output={source_out}', head], check=True)
        with zipfile.ZipFile(source_out) as archive:
            if archive.comment.decode() != head:
                raise RuntimeError('Git commit в source ZIP не совпадает с финальным HEAD.')
            archived_html = archive.read('ASA-Robotics-Studio-v16-source/' + html_path)
            if digest(archived_html) != digest(html):
                raise RuntimeError('HTML и source ZIP относятся к разным данным.')
            if archive.read('ASA-Robotics-Studio-v16-source/main.html') != html:
                raise RuntimeError('Корневой main.html в source ZIP отличается от HTML выпуска.')
        clean_head(repo, expected)
        release = {
            'revision': 16, 'commit': head,
            'packagedAtUtc': datetime.now(timezone.utc).isoformat(),
            'sourceArchiveMethod': 'git archive --format=zip of clean final HEAD',
            'htmlMethod': 'Exact committed main.html = dist/ASA-Robotics-Studio-v16.html; not rebuilt by packaging',
            'fabricationFiles': len(payload),
            'standalonePayload': {'compression': 'gzip', 'uncompressedBytes': len(script), 'compressedBytes': len(compressed), 'sha256': digest(script), 'fflateFallback': True},
            'validation': {'revision16Checks': v16_report['passed'], 'revision16Suites': [{k: row[k] for k in ('name', 'passed', 'failed')} for row in v16_report['suites']], 'gpuDepth': {'api': gpu_report['api'], 'renderer': gpu_report['renderer'], 'depthBits': gpu_report['depthBits'], 'cases': len(gpu_report['cases']), 'missingAfter': sum(case['missingAfter'] for case in gpu_report['cases']), 'bodyPixelsChangedByDecals': sum(case['bodyPixelsChangedByDecals'] for case in gpu_report['cases']), 'browserWebGL': False}, 'revision15Checks': sum(report['passed'] for report in v15_reports.values()), 'revision15Suites': [{'name': name, 'passed': report['passed'], 'failed': report['failed']} for name, report in v15_reports.items()], 'revision10Checks': previous_field_report['passed'], 'revision12Checks': legacy_field_report['passed'], 'revision13Checks': reference_field_report['passed'], 'revision14Checks': current_field_report['passed'], 'browserLayoutCases': len(browser_report['cases']), 'revision12Suites': [{k: row[k] for k in ('name', 'passed', 'failed')} for row in legacy_field_report['suites']], 'revision13Suites': [{k: row[k] for k in ('name', 'passed', 'failed')} for row in reference_field_report['suites']], 'revision14Suites': [{k: row[k] for k in ('name', 'passed', 'failed')} for row in current_field_report['suites']]},
            'files': [{'filename': p.name, 'bytes': p.stat().st_size, 'sha256': digest(p.read_bytes())}
                      for p in (html_out, fabrication_out, source_out)],
        }
        release_out = stage / 'ASA-Robotics-Studio-v16-release.json'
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
