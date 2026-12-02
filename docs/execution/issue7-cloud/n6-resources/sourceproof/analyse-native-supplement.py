#!/usr/bin/env python3
"""Read immutable controller UI data; write only two derived N6 documents."""
import base64
import gzip
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
OUT = HERE.parent
RAW = ROOT / "docs/execution/issue7-cloud/n45-final-ui/n6-native-short.json"
HTML = "c35eaab34f22d5e8e91525e6a32016f8fada0854025b9ffb6781bbe5e7ebf629"
HTTP = "2b2896915f188dba22f61169c7ce7c5c24215d1922b2397b78e610c1eeeaca3b"
PROBE = "d0c2417b7b3ca28fbb98a8a61253530140c86a958b2f1cde8c1d046d97af9eef"
CAPTURE_DIGEST = "7e3859631e79b691c96091c012785ae27f77f67e1da05af025f474b33bf58b5b"
CHECKPOINT_DIGEST = "94c2ef42f2344ad55eb4f021c2cc59fbdc8402596adaf72877d4ec49bf29ee54"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def near(a, b):
    assert math.isclose(a, b, rel_tol=1e-10, abs_tol=1e-7), (a, b)


def bound(name):
    data = (ROOT / name).read_bytes()
    return {"path": name, "sha256": sha(data), "bytes": len(data)}


raw_bytes = RAW.read_bytes()
raw = json.loads(raw_bytes)
assert len(raw["records"]) == 4 and raw["knownCycles"] == 6
html = (ROOT / "main.html").read_bytes()
assert sha(html) == HTML and len(html) == 12042648
suffix_path = "docs/execution/issue5-cloud/s6-browser/candidate-live-server-suffix.txt"
suffix = (ROOT / suffix_path).read_bytes()
assert sha(suffix) == "0c3f0d2ef9db6c6e9578eab3ec38d159d9e4fc17b8de8cd20ea2cc38aa703359"
close = html.rfind(b"</body>")
assert close >= 0 and suffix.endswith(html[close:])
injection = suffix[:-len(html[close:])]
response = html[:close] + suffix
assert len(injection) == 1212 and sha(response) == HTTP and len(response) == 12043860
standalone = json.loads((ROOT / "assets/validation/standalone-v17.json").read_bytes())
assert standalone["htmlSha256"] == HTML
CURRENT_DIGEST = standalone["sourceDigest"]
actual_inputs = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", "import {sourceManifest} from './scripts/workflow-lib.mjs'; process.stdout.write(JSON.stringify(sourceManifest()));"], cwd=ROOT, text=True))
assert actual_inputs["files"] == standalone["sourceSha256"] and actual_inputs["digest"] == CURRENT_DIGEST, "Await final controller source/build freeze."
qa_path = "qa/editor-v10.test.mjs"
qa_before = "docs/execution/issue7-cloud/n45-editor-v10-repair/editor-v10.test.mjs.before"
current_inputs = dict(standalone["sourceSha256"])
assert current_inputs[qa_path] == bound(qa_path)["sha256"]
digest_inputs = lambda files: sha(json.dumps(dict(sorted(files.items())), ensure_ascii=False, separators=(",", ":")).encode())
assert digest_inputs(current_inputs) == CURRENT_DIGEST
checkpoint_path = "docs/execution/issue7-cloud/n6-resources/sourceproof/standalone-at-94c2.json"
checkpoint = json.loads((ROOT / checkpoint_path).read_bytes())
assert checkpoint["sourceDigest"] == digest_inputs(checkpoint["sourceSha256"]) == CHECKPOINT_DIGEST
assert checkpoint["htmlSha256"] == HTML
assert set(current_inputs) == set(checkpoint["sourceSha256"])
later_changes = sorted(path for path in current_inputs if current_inputs[path] != checkpoint["sourceSha256"][path])
assert set(later_changes) == {"qa/robot-start-v18.test.mjs", "qa/program-editor-v24.test.mjs"}, later_changes
capture_inputs = dict(checkpoint["sourceSha256"])
capture_inputs[qa_path] = bound(qa_before)["sha256"]
assert digest_inputs(capture_inputs) == CAPTURE_DIGEST
changes = [{"path": path, "beforeSha256": capture_inputs[path], "afterSha256": current_inputs[path]} for path in sorted(current_inputs) if capture_inputs[path] != current_inputs[path]]
assert {change["path"] for change in changes} == {"qa/editor-v10.test.mjs", "qa/robot-start-v18.test.mjs", "qa/program-editor-v24.test.mjs"}
v24_before = "docs/execution/issue7-cloud/n45-program-editor-v24-repair/program-editor-v24.test.mjs.before"
assert capture_inputs["qa/program-editor-v24.test.mjs"] == bound(v24_before)["sha256"]
qa_bridge = {"captureSourceDigest": CAPTURE_DIGEST, "intermediateSourceDigest": CHECKPOINT_DIGEST, "currentSourceDigest": CURRENT_DIGEST, "sourceCount": len(current_inputs), "onlyChangedManifestInputs": changes, "editorV10Before": bound(qa_before), "programEditorV24Before": bound(v24_before), "programEditorV24Review": bound("docs/execution/issue7-cloud/n45-program-editor-v24-review.json"), "intermediateManifest": bound(checkpoint_path), "digestMethod": "SHA256 of compact JSON object sorted by full path, identical to scripts/workflow-lib.mjs sourceManifest", "inverseDigestMatchesCapture": True, "runtimeInputsChanged": [], "canonicalHtmlUnchanged": True, "currentStandaloneEvidence": bound("assets/validation/standalone-v17.json")}
payloads = [(attributes, text) for attributes, text in re.findall(rb"<script\b([^>]*)>(.*?)</script\s*>", html, re.I | re.S) if b'id="asa-payload-v15"' in attributes]
assert len(payloads) == 1
attributes, encoded = payloads[0]
payload = gzip.decompress(base64.b64decode(encoded.strip(), validate=True))
checksum = re.search(rb'data-sha256="([a-f0-9]{64})"', attributes)
assert checksum and checksum[1].decode() == sha(payload) == standalone["payloadSha256"]

windows = []
for index, record in enumerate(raw["records"]):
    meta = record["metadata"]
    assert meta["originalHtmlSha256"] == HTTP and meta["originalHtmlBytes"] == len(response)
    assert meta["probeSha256"] == PROBE and meta["config"]["webglDrawCalls"] is False
    assert meta["requestedWindowMs"] == 10000 and meta["noApplicationApiCalled"] is True
    assert record["instrumentation"]["patchFailures"] == []
    assert record["trustedDomEventCounts"] == {}
    before, after = record["environmentBefore"], record["environmentAfter"]
    assert before["viewport"] == after["viewport"] == [1280, 720]
    assert before["dpr"] == after["dpr"] == 1
    assert before["activeTab"] == after["activeTab"] == "program"
    assert before["documentHidden"] is after["documentHidden"] is False
    assert before["canvases"] == after["canvases"]
    assert before["domCanvasCount"] == after["domCanvasCount"] == 3
    assert len(before["canvases"]) == 3
    assert all(canvas["id"] < 512 for canvas in before["canvases"])
    assert record["completeness"]["unstoredFrameCallbacks"] == 0
    assert record["completeness"]["droppedPerformanceEntries"] == 0
    assert record["completeness"]["storedFrameStatisticsCoverWholeWindow"] is True
    for metric in ["rafSchedulingIntervals", "rafCallbacksCpu", "rafFrameBatchesCpu", "interiorRafFrameBatchesCpu"]:
        value = record[metric]
        near(value["meanMs"], value["totalMs"] / value["count"])
        assert value["minMs"] <= value["p50Ms"] <= value["p95Ms"] <= value["maxMs"]
        assert value["quantilesComplete"] is True
    near(sum(group["cpu"]["totalMs"] for group in record["callbackGroups"]), record["rafCallbacksCpu"]["totalMs"])
    assert sum(group["cpu"]["count"] for group in record["callbackGroups"]) == record["rafCallbacksCpu"]["count"]
    assert all(group["threw"] == 0 for group in record["callbackGroups"])
    near(record["rafFrameBatchesCpu"]["totalMs"], record["rafCallbacksCpu"]["totalMs"])
    assert record["rafFrameBatchCount"] == record["rafFrameBatchesCpu"]["count"] == record["rafSchedulingIntervals"]["count"] + 1
    assert record["interiorRafFrameBatchesCpu"]["count"] == record["rafFrameBatchCount"] - 2
    near(record["observedRafCpuFractionOfWindow"], record["rafCallbacksCpu"]["totalMs"] / record["elapsedWallMs"])
    presentations = sum(call["cpu"]["count"] for call in record["canvasCalls"] if call["kind"] == "2d-presentation-call")
    assert presentations == sum(group["presentationCalls"] for group in record["callbackGroups"])
    assert all(call["threw"] == call["callsOutsideRaf"] == 0 for call in record["canvasCalls"])
    schedule = record["scheduling"]
    assert schedule["pendingAtStart"] + schedule["scheduled"] - schedule["cancelled"] - record["rafCallbacksCpu"]["count"] == schedule["pendingAtEnd"]
    windows.append({"index": index, "scenario": meta["scenario"], "startedAt": record["startedAt"], "elapsedWallMs": record["elapsedWallMs"], "interiorRafBatchWork": record["interiorRafFrameBatchesCpu"], "rafSchedulingCadence": record["rafSchedulingIntervals"], "callbackCount": record["rafCallbacksCpu"]["count"], "callbackGroups": [{"id": group["id"], "count": group["cpu"]["count"], "presentationCalls": group["presentationCalls"], "canvasIds": group["canvasIds"]} for group in record["callbackGroups"]], "scheduledPending": {"start": schedule["pendingAtStart"], "end": schedule["pendingAtEnd"]}, "domCanvasCount": before["domCanvasCount"], "visibleCanvasCount": sum(canvas["visibleByDom"] for canvas in before["canvases"]), "canvasPresentationCalls": presentations, "presentationCountsByCanvas": [{"id": call["canvasId"], "count": call["cpu"]["count"]} for call in record["canvasCalls"]], "canvasGeometry": before["canvases"], "performanceEntryCounts": record["performanceEntryCounts"], "inWindowTrustedEvents": record["trustedDomEventCounts"], "completeAggregateStats": True})
assert [item["canvasPresentationCalls"] for item in windows] == [0, 116, 0, 130]
assert [item["scheduledPending"]["end"] for item in windows] == [3, 3, 1, 3]
assert [item["visibleCanvasCount"] for item in windows] == [2, 2, 0, 2]
assert windows[1]["domCanvasCount"] == windows[3]["domCanvasCount"] == 3
assert len(windows[1]["callbackGroups"]) == len(windows[3]["callbackGroups"]) == 3
assert RAW.read_bytes() == raw_bytes
assert (ROOT / "main.html").read_bytes() == html
result = {"schemaVersion": 1, "status": "NATIVE_CONTROLLER_WINDOW_INTERPRETATION_ARITHMETIC_AND_PROVENANCE_PASS_REVIEW_PENDING", "raw": bound(RAW.relative_to(ROOT).as_posix()), "analysisScript": bound("docs/execution/issue7-cloud/n6-resources/sourceproof/analyse-native-supplement.py"),
    "sourceBinding": {"canonicalHtml": bound("main.html"), "sourceDigest": CAPTURE_DIGEST, "sourceDigestMeaning": "Observed capture freeze before the QA-only legacy editor test repair; the browser records exact HTML bytes, not a manifest API read.", "currentSourceDigest": CURRENT_DIGEST, "qaOnlySourceBridge": qa_bridge, "sourceCount": len(standalone["sourceSha256"]), "payloadSha256": sha(payload), "servedHttpSha256": HTTP, "servedHttpBytes": len(response), "allFourWindowsMatchServedHash": True, "managedPreviewTransform": {"priorExactSuffix": bound(suffix_path), "addedBytes": 1212, "addedSha256": sha(injection), "method": "Exact unchanged current HTML prefix before closing body plus the previously observed live-server suffix reproduces every window HTTP hash. Application payload is unchanged."}, "probeSha256": PROBE, "commit": None, "ci": None},
    "environment": {"browser": "Chrome156 Linux cloud browser", "iframeViewport": [1280, 720], "dpr": 1, "documentVisible": True, "hasFocus": False, "renderer": "Controller-reported CanvasSceneRenderer software fallback; raw contextTypes are2d and renderer fields are null. No GPU backend identity inferred.", "fixture": bound("docs/execution/issue7-cloud/n6-resources/fixtures/ui7-empty-TT-forward20.asa-project.json"), "fixtureIdentityLimit": "Probe records the operator's fixture label, not a read of internal application/project state."},
    "windows": windows, "cycles": {"knownCompleted": 6, "completionBatches": [3, 3], "interruptedPriorBatch": raw["interruptedCycleBatch"], "controllerReportedDeadlineSeconds": 50, "unknownPartialActionsExcluded": True, "exactTotalActionsNotKnown": True, "twelveCyclesClaimed": False},
    "findings": {"idleNoUnnecessaryPresentation": True, "closedObserversNoPresentation": True, "closedObserverCanvasWidthZero": True, "closedGlobalProgramLoopRetained": True, "afterKnownCyclesDomCanvasCountSame": True, "afterKnownCyclesActiveCallbackGroupCountSame": True, "afterKnownCyclesPendingRafSame": True, "resourceLeakGloballyProvenAbsent": False, "performanceBeforeAfterDirectlyComparable": False},
    "operatorContext": "Simulation continued between samples and during switching; controller reports robot reached field edge. The post-cycle window has a different pose/contact/warm-up history. Timing differences are descriptive, not a speedup/regression estimate.",
    "statisticsBoundary": "Means rechecked from raw totals/counts and totals cross-checked against callback/canvas groups. p50/p95 are the passive probe's recorded complete quantiles; individual duration arrays are absent here, so quantiles are preserved, not independently reconstructed or pooled.",
    "limits": ["One10-second window per state; no repeated matched-scene performance comparison.", "Synchronous callback work includes model/UI/software rendering and probe overhead; it is not pure renderer time, layout/paint, GPU completion or owner hardware.", "RAF scheduling intervals remain separate from work duration; no FPS gain is claimed.", "The50-second interrupted interaction batch is not a measurement window and contributes no claimed cycle count. Six confirmed subsequent cycles are a lower bound, not a proof that exactly six total interactions occurred.", "Canvas/callback IDs are local to the iframe. A higher numeric ID reflects history, not a leak. All three live DOM canvases are represented; visible IDs remain below the512 registration cap.", "No in-window trusted interaction events were recorded; UI setup/cycles occurred outside these sampled windows. Their count is controller evidence.", "Event Timing/Long Tasks/LoAF are separate thresholded observations. Do not add them to RAF work or infer zero input latency from no Event Timing entry.", "The unchanged original Node study remains pinned to4695/4ef. This native supplement is separately bound to c35; no old measurement is retagged."]}
json_path = OUT / "native-supplement-interpretation.json"
json_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
labels = ["Покой, top, окна открыты", "Run, Follow, окна открыты", "Run, observer закрыт", "Run, Follow после циклов"]
lines = ["# N6: четыре настоящих браузерных окна на финальной сборке", "", "Исходный [raw](../n45-final-ui/n6-native-short.json) сохранён без изменений. Это отдельное дополнение к ограниченному Node/JSDOM исследованию. Контролёр выполнял настоящий UI; аналитический скрипт только читает сохранённые данные.", "", "**Закрытый observer не выполнял canvas presentation.** В этом окне оба preview имели нулевую CSS-ширину, остался один общий RAF вместо трёх, а счётчик native presentation был равен нулю. После повторных переходов снова наблюдались три живых DOM canvas, три активные callback-группы и три ожидающих RAF — столько же, сколько до переходов. Это ограниченное ресурсное наблюдение, не доказательство отсутствия всех heap/GPU утечек.", "", "## Привязка", "", f"Канонический HTML `{HTML}`, 12 042 648 байт; source digest `{standalone['sourceDigest']}`, 721 вход. HTTP hash `{HTTP}`, 12 043 860 байт, совпадает во всех четырёх записях. Точный сохранённый live-server suffix добавляет 1 212 байт перед closing body и воспроизводит HTTP hash; payload приложения не меняется. Probe SHA `{PROBE}` — прежний независимо проверенный пассивный инструмент.", "", "Среда: Chrome 156 в облаке, iframe 1280 × 720, DPR 1, видимый документ, `hasFocus=false`. Контролёр наблюдал software CanvasSceneRenderer; raw фиксирует 2D-контексты, а поля renderer равны null. GPU владельца и его FPS не измерялись. Fixture — штатный TT на пустом поле, forward 20%; probe сохраняет операторскую метку, а не обращается к состоянию приложения.", "", "## Отдельно работа callback и частота планирования", "", "Время работы — включающий синхронный span существующих RAF callbacks, суммированный внутри общей RAF-порции; первая и последняя порции исключены. Это включает модель, UI, программную растеризацию и overhead probe. Это не время чистого renderer, layout/paint или GPU. Mean пересчитан из total/count; p95 сохранён из полного probe aggregate, отдельные duration arrays в raw отсутствуют.", "", "| Окно | Interior порций | Средняя работа, мс | p95, мс | max, мс | Средний RAF-интервал, мс | Presentation | Pending RAF |", "|---|---:|---:|---:|---:|---:|---:|---:|"]
provenance_index = next(i for i, line in enumerate(lines) if line.startswith("Канонический HTML"))
changed_names = ", ".join("`" + change["path"] + "`" for change in changes)
lines[provenance_index + 1:provenance_index + 1] = ["", f"Исходный freeze при измерении имел source digest `{CAPTURE_DIGEST}`. Позднее исправлены только QA-входы: {changed_names}. Обратная подстановка сохранённых прежних SHA в текущие 721 вход восстанавливает прежний digest точно; промежуточный manifest `{CHECKPOINT_DIGEST}` сохранён отдельной точной копией. Текущий digest `{CURRENT_DIGEST}` относится к обновлённому QA; все runtime inputs, HTML и payload сохранены. Измерения не пересчитаны и не переименованы в новый запуск."]
for label, window in zip(labels, windows):
    cpu = window["interiorRafBatchWork"]
    lines.append(f"| {label} | {cpu['count']} | {cpu['meanMs']:.3f} | {cpu['p95Ms']:.3f} | {cpu['maxMs']:.3f} | {window['rafSchedulingCadence']['meanMs']:.3f} | {window['canvasPresentationCalls']} | {window['scheduledPending']['end']} |")
lines += ["", "При открытых окнах за второй sample каждый из двух видимых canvas получил по 58 presentations; после переключений — по 65. В покое и при закрытом observer presentations не было. Цикл модели при скрытых окнах сохранялся: его средняя работа 4,148 мс не является отрисовкой скрытого вида.", "", "## Циклы и пределы сравнения", "", "Подтверждены **6 полных циклов в двух группах по 3**. Ранее команда CUA прервалась по 50-секундному deadline: неизвестное число частичных действий из этой попытки не включено в счёт. Это не 12 циклов и не доказательство, что суммарно произошло ровно шесть действий. Четвёртое окно снято после подтверждённых шести дополнительных циклов и предшествующей прерванной попытки.", "", "Модель продолжала движение; по наблюдению контролёра робот достиг края. Поза, контакты и история прогрева до и после различаются. Поэтому 79,304 и 71,794 мс не превращаются в процент ускорения. Видимый максимум последнего окна **285,900 мс** сохранён. Каждое состояние измерено только один раз; общий прирост FPS или стабильная регрессия не заявляются.", "", "Все четыре окна имеют нулевые recorded trusted interaction counts: подготовка UI и переключения выполнялись вне измерений. Event Timing отсутствует, что не означает нулевую задержку ввода. Long Tasks наблюдались отдельно (58 / 1 / 65 в running-окнах); их время не складывается с RAF work. Callback/canvas ID локальны iframe: увеличение ID не является доказательством утечки. Все три живых DOM canvas представлены, видимые ID ниже cap 512.", "", "[JSON-разбор](native-supplement-interpretation.json) сохраняет точные метрики, арифметические проверки, hashes и ограничения. Исходные Node-замеры и прежние 24 browser-пары Issue #5 не переписаны. Финальные commit/CI остаются null до фактического сохранения и проверки контроллёром."]
(OUT / "native-supplement-interpretation.md").write_text("\n".join(lines) + "\n")
print(json.dumps({"windows": 4, "presentationCalls": [item["canvasPresentationCalls"] for item in windows], "knownCompleteCycles": 6, "httpMatches": True, "rawSha256": sha(raw_bytes), "jsonSha256": sha(json_path.read_bytes()), "markdownSha256": sha((OUT / 'native-supplement-interpretation.md').read_bytes())}, indent=2))
