#!/usr/bin/env python3
"""Bounded documentary update; reads frozen sources, writes only this scope."""
import copy
import datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
DOCS = ROOT / "docs/execution/issue7-cloud"


def load(path):
    return json.loads(path.read_text())


def binding(name):
    p = ROOT / name
    b = p.read_bytes()
    return {"path": name, "sha256": hashlib.sha256(b).hexdigest(), "bytes": len(b)}


before = load(HERE / "before-preservation-addendum.json")
result = copy.deepcopy(before)
recorded = datetime.datetime.now(datetime.timezone.utc).isoformat()
frozen_html = "c35eaab34f22d5e8e91525e6a32016f8fada0854025b9ffb6781bbe5e7ebf629"
standalone = load(ROOT / "assets/validation/standalone-v17.json")
frozen_digest = standalone["sourceDigest"]
assert standalone["htmlSha256"] == frozen_html == binding("main.html")["sha256"]
current_sources = sorted({row["path"] for stage in before["sourceSnapshots"].values() for row in stage["sources"]} | {"src/index.html", "src/studio-help-v23.js", "src/ui-kit.js"})
sources = [binding(name) for name in current_sources]
for row in sources:
    assert standalone["sourceSha256"][row["path"]] == row["sha256"], row["path"]
evidence_paths = ["n45-integration-review.json", "n45-ui-review.json", "n45-qa-integration-review.json", "n5-social-extension-review.json", "n5-public-links-provenance.json", "n7-documentary-review.json", "n6-resources/handoff.json", "n6-resources/independent-review.json", "n6-resources/sourceproof/copy-receipt.json", "n6-resources/fixtures/ui7-additional-fixtures.hash-manifest.json", "n6-resources/fixtures/ui7-additional-fixtures.expected.json"]
evidence = [binding("docs/execution/issue7-cloud/" + name) for name in evidence_paths]
evidence += [binding("docs/execution/issue7-cloud/n45-final-ui-review.json")]
evidence += [binding("docs/execution/issue7-cloud/" + name) for name in ["n45-program-editor-v24-repair/handoff.json", "n45-program-editor-v24-review.json"]]
repair_v24 = load(DOCS / "n45-program-editor-v24-repair/handoff.json")
review_v24 = load(DOCS / "n45-program-editor-v24-review.json")
assert repair_v24["before"]["passed"] == 26 and repair_v24["before"]["failed"] == 8
assert repair_v24["after"]["passed"] == 34 and repair_v24["after"]["failed"] == 0
assert repair_v24["preservation"]["productChangedPaths"] == [] and review_v24["findings"] == []
native_json = "docs/execution/issue7-cloud/n6-resources/native-supplement-interpretation.json"
native_md = "docs/execution/issue7-cloud/n6-resources/native-supplement-interpretation.md"
native_raw = "docs/execution/issue7-cloud/n45-final-ui/n6-native-short.json"
final_ui_path = "docs/execution/issue7-cloud/n45-final-ui/n45-final-ui.json"
native = load(ROOT / native_json)
final_ui = load(ROOT / final_ui_path)
fixture_expected = load(DOCS / "n6-resources/fixtures/ui7-additional-fixtures.expected.json")
long_markers = fixture_expected["artifacts"][0]["visibleLongMarkers"]
long_observations = [item for item in final_ui["observations"] if item["scenario"] == "long-arm-visible-independent-source"]
assert len(long_observations) == 4
for item in long_observations:
    expected = next(row for row in long_markers if row["firstLine"] == item["firstLine"])
    assert hashlib.sha256(item["fullText"].encode()).hexdigest() == expected["textSha256"]
layout_observation = next(item for item in final_ui["observations"] if item["scenario"] == "settings-layout-reset-preserves-source")
assert layout_observation["before"] == layout_observation["after"]["code"]
assert [item["mode"] for item in layout_observation["after"]["cameras"] if item["pressed"] == "true"] == ["top"]
assert native["sourceBinding"]["canonicalHtml"]["sha256"] == frozen_html
assert native["sourceBinding"]["sourceDigest"] == "7e3859631e79b691c96091c012785ae27f77f67e1da05af025f474b33bf58b5b"
assert native["sourceBinding"]["currentSourceDigest"] == frozen_digest
assert native["sourceBinding"]["qaOnlySourceBridge"]["inverseDigestMatchesCapture"] is True
assert native["cycles"]["knownCompleted"] == 6
assert native["findings"]["closedObserversNoPresentation"] is True
evidence += [binding(name) for name in [native_json, native_md, native_raw, final_ui_path]]
links_provenance = load(DOCS / "n5-public-links-provenance.json")
settings_source = (ROOT / "src/studio-settings-v26.js").read_text()
link_object = settings_source.split("Object.freeze({", 1)[1].split("});", 1)[0]
links = dict(re.findall(r"(\w+)\s*:\s*'(https://[^']+)'", link_object))
assert len(links) == 13
for key, url in links_provenance["links"].items():
    assert links[key] == url

# Repeat only the cheap byte comparison. The earlier real fabrication factory
# decoding and its reviewer result stay historical; do not relabel as a new run.
old_map = load(ROOT / "docs/execution/issue5-cloud/control-scenes-v25.json")
resources = [item for group in old_map["resourceSets"] for item in group["files"]]
for item in resources:
    assert binding(item["path"])["sha256"] == item["sha256"]
    assert (ROOT / item["path"]).stat().st_size == item["bytes"]
assert len(resources) == 317

result["status"] = "INTEGRATED_SOURCE_BUILD_BOUND_N6_SCOPED_PASS_FINAL_GATE_CI_PUBLICATION_PENDING"
result["recordedAtUtc"] = recorded
result["binding"].update({"integrationCommitNotYetRecorded": True, "integrationCommit": None, "integrationSourceDigest": frozen_digest, "integrationHtmlSha256": frozen_html, "integrationCi": None,
    "reason": "Current integrated source/build is frozen and hash-checked. The exact enclosing delivery commit and its CI remain null until the controller saves it and observes that run. Historical isolated main.js snapshots below remain unchanged.",
    "integrationScope": "Combined Issue #7 N1–N5 plus help/social extension, current QA integration; N6 is separately pinned bounded evidence. The N1–N3 commit is an ancestor checkpoint, not this final commit.",
    "enclosingCommitPolicy": "The later Git commit containing the frozen source/build and this document is the delivery candidate; no future self SHA is guessed."})
result["integratedSnapshot"] = {"recordedAtUtc": recorded, "worktree": str(ROOT), "observedGitHead": subprocess.check_output(["git", "-C", str(ROOT), "rev-parse", "HEAD"], text=True).strip(),
    "gitHeadMeaning": "Committed N1–N3 ancestor; integrated N4/N5/help/QA work is still uncommitted at observation.",
    "sourceCount": len(standalone["sourceSha256"]), "sourceDigest": frozen_digest, "html": binding("main.html"), "payloadSha256": standalone["payloadSha256"],
    "standaloneEvidence": binding("assets/validation/standalone-v17.json"), "sources": sources, "evidence": evidence,
    "historicalScopedSnapshotsRetained": True, "sourceSnapshotsMeaning": "sourceSnapshots.N1–N5 are unchanged historical isolated handoffs; use integratedSnapshot.sources for current integrated source hashes.",
    "gateStatusAtObservation": "Controller reports full gate running; completion and exact CI are not inferred.",
    "currentResourceByteVerification": {"files": len(resources), "bytes": sum(item["bytes"] for item in resources), "mismatch": [], "method": "Current bytes SHA-256/size versus inherited resourceSets, no generator or fabrication factory rerun."}}
result["confirmedSettingsUrls"] = links
result["qaOnlyCaptureBridge"] = native["sourceBinding"]["qaOnlySourceBridge"]
result["latestQaOnlyRepair"] = {"handoff": binding("docs/execution/issue7-cloud/n45-program-editor-v24-repair/handoff.json"), "review": binding("docs/execution/issue7-cloud/n45-program-editor-v24-review.json"), "before": repair_v24["before"], "after": repair_v24["after"], "preservation": repair_v24["preservation"], "scope": "Actual missing field-camera-v17 dependency in legacy extracted VM; original 26 PASS/8 FAIL report and logs retained. This is the third QA-only input delta, not a product change or full-gate claim."}
result["unconfiguredSettingsUrls"] = {"donation": None, "youtube": None, "reason": "Eight additional exact owner-provided destinations are now integrated: six social profiles and two projects. No confirmed monetary destination or public YouTube channel was supplied; unconfirmed Boosty/Cloud Console targets remain excluded."}
result["settingsLinkProvenance"] = {"record": binding("docs/execution/issue7-cloud/n5-public-links-provenance.json"), "review": binding("docs/execution/issue7-cloud/n5-social-extension-review.json"), "confirmedOwnerProvidedLinks": links_provenance["links"], "liveCheck": links_provenance["liveCheck"], "excluded": links_provenance["excluded"], "sourceOfConfirmation": links_provenance["source"], "scope": "Exact owner-provided addresses and existing GitHub/Studio URLs. Neither this map nor source review certifies all destinations currently reachable or performs a signed-in/account/payment action."}

updates = {
    "complete-file": "Historical 27 file/module/handler checks retained. Integrated review/native Save/Open preserve 16 text hashes and 8 graphs in JSON; earlier 12 visible source contexts plus four exact long-arm texts now have durable controller UI evidence. Final supplement review remains separate.",
    "file-transactions": "Actual handlers/DOM/guard/physics historical PASS, 15 prior transitions retained. Native Cancel/Save/Discard, Undo/Redo and invalid-source persistence reviewed; final candidate aggregate remains separate.",
    "immutable-html": "Historical 4 bootstrap checks retained; native HTML download 53e4… matched that build exactly. Current combined c35… source/build is bound here; final native download and CI are separate.",
    "settings-lifecycle": "Historical 16 module checks retained. Integrated wide/320 dialog/host actions reviewed at 53e4…; social extension has separate 16-case source review. Later durable UI includes exact source-preserving layout reset and final wide/320 social geometry; supplemental review remains separate.",
    "developer-support": "Owner-provided 6 social and 2 project URLs now integrated; exact source/provenance and independent extension review PASS. No payments, signed-in operations or universal link-liveness claim.",
}
for row in result["preservationMap"]:
    if row["id"] in updates:
        row["historicalStatus"] = row["status"]
        row["status"] = updates[row["id"]]
    if row["id"] == "developer-support":
        row["preserve"] = "Данные владельца: Александр Сергеевич Аликин / Alexander Sergeevich Alikin; Москва, Школа №1580, преподавание, робототехника, проектно-исследовательская работа, образовательные программы и бизнес. Сохранить подтверждённые GitHub/Studio/Lab/Issues/site URL, шесть точных социальных адресов и два проекта из owner-provenance. Share с ручным fallback; поддержка без выдуманной оплаты, логина или авторизации. Доступность всех внешних адресов не заявляется."
        row["verification"] += ["docs/execution/issue7-cloud/n5-public-links-provenance.json", "docs/execution/issue7-cloud/n5-social-extension-review.json"]
result["preservationMap"] += [
    {"id": "observation-resource-lifecycle", "slice": "N6", "modules": ["src/observation-panels-v23.js", "src/scene.js", "src/field-camera-v17.js", "src/main.js"], "ids": ["updateObservationPanelsV23", "createObservationPickerV23", "createView", "setActive", "dispose"], "preserve": "Стабильные DOM nodes/focus/scroll HUD, отсутствие его собственного RAF, снятие picker handlers. Скрытый вид останавливает отрисовку, его возврат возобновляет один цикл; dispose удаляет owned handlers/observers/canvas. Скрытый сохранённый в DOM HUD продолжает лёгкие текстовые обновления и не объявляется отключённым.", "verification": ["docs/execution/issue7-cloud/n6-resources/run-resource-qa.mjs", "docs/execution/issue7-cloud/n6-resources/resource-qa-result.json", "docs/execution/issue7-cloud/n6-resources/independent-review.json"], "status": "11 bounded checks PASS; 40 picker cycles and 16 view cycles per version; 80 updates per hidden mode; independent method/evidence review PASS. Complete heap/GPU or native UI proof not claimed."},
    {"id": "performance-evidence-boundary", "slice": "N6", "modules": ["src/canvas-renderer.js", "src/model-edges.js", "src/observation-panels-v23.js"], "ids": ["canvas3d", "rafSchedulingIntervals", "interiorRafFrameBatchesCpu"], "preserve": "Сохранять raw measured work отдельно от RAF cadence, среды и изображения. Первый mixed-process slowdown и две дополнительные AB/BA пары не удалять. Не сокращать поле, физику, датчики или контакты ради цифр; новые данные не перетегивают прежние24 browser пары S6.", "verification": ["docs/execution/issue7-cloud/n6-resources/isolated-top-result.json", "docs/execution/issue7-cloud/n6-resources/source-equivalence.json", "docs/execution/issue7-cloud/n6-resources/README.md"], "status": "Single cloud Node study only: mixed top 34.78→46.16ms/follow 29.12→42.97ms retained; identical-pixel isolated top pairs +3.89% and −5.96%. No stable speedup/regression or owner GPU claim."},
]
result["n6Evidence"] = {"handoff": binding("docs/execution/issue7-cloud/n6-resources/handoff.json"), "independentReview": binding("docs/execution/issue7-cloud/n6-resources/independent-review.json"), "readOnlyReviewMetadataConfirmedByReviewer": True, "frozenPacketFiles": 22, "frozenPacketBytes": 290407, "snapshotCopiesExcludedBytes": 69109256, "nativeProtocol": "NOT_RUN_BY_N6_AGENT; controller-only bounded followup protocol remains separate", "sourceCandidate": "4ef4e22d3fefab80624755f4c9ef3e59c8f52217", "notRetaggedToCurrentHtml": True}
result["nativeN6Supplement"] = {"raw": binding(native_raw), "interpretation": binding(native_json), "readableInterpretation": binding(native_md), "canonicalHtmlSha256": frozen_html, "httpHtmlSha256": native["sourceBinding"]["servedHttpSha256"], "managedPreviewAddedBytes": 1212, "probeSha256": native["sourceBinding"]["probeSha256"], "windows": 4, "knownCompleteCycles": 6, "unknownInterruptedActionsExcluded": True, "windowMeanWorkMs": [row["interiorRafBatchWork"]["meanMs"] for row in native["windows"]], "canvasPresentationCalls": [row["canvasPresentationCalls"] for row in native["windows"]], "pendingRaf": [row["scheduledPending"]["end"] for row in native["windows"]], "scope": "Actual controller cloud UI, one10-second window per state. World kept moving and reached boundary; before/after pose/contact history differs. No direct speedup, owner GPU or all-heap-leak claim. Earlier Node/24-pair S6 results unchanged.", "independentSupplementReview": "PENDING_REVIEWER_RAW_AND_INTERPRETATION_CHECK"}
result["additionalFixtureEvidence"] = {"manifest": binding("docs/execution/issue7-cloud/n6-resources/fixtures/ui7-additional-fixtures.hash-manifest.json"), "expected": binding("docs/execution/issue7-cloud/n6-resources/fixtures/ui7-additional-fixtures.expected.json"), "files": 7, "bytes": 116913, "sourceMainSha256": "d3826114b164f404765d9dc64b6200f2b44941130e432b9a43bf9c082987da4a", "validation": "Two complete native-project round trips and exact reserialization;18 source compiles, no execution/UI in fixture generator.", "longVariant": "Actual createManipulatorConfig(arm-articulated-long)+main normalize/compact; active own bank;16 existing texts/8 native graphs retained.", "ttVariant": "Actual standard TT,empty1.2×2.4/grid0.3,powered fixed connections,original native motor graph with only speed45→20 edits. Continuous until explicit Pause/Stop;no timed stop.", "inputCopies": "Original A/native download bytes remain in n45-ui; absolute paths inside copied receipts denote their capture origin, not new user data."}
result["controllerFinalUiSupplement"] = {"raw": binding(final_ui_path), "status": "DURABLE_CONTROLLER_OBSERVATIONS_RECORDED_SUPPLEMENT_REVIEW_PENDING", "longArmExactTextChecks": [{"mode": row["mode"], "firstLine": row["firstLine"], "textSha256": hashlib.sha256(row["fullText"].encode()).hexdigest()} for row in long_observations], "visibleContexts": "Earlier durable12 unique contexts plus these four long-arm texts give16 distinct visible text contexts; individual rendering/execution of all eight graphs is not inferred.", "layoutReset": {"exactSourceBeforeAfter": True, "afterActiveCamera": "top", "previousFollowOrigin": "Controller action/message; this raw row records prior source and final camera, not prior camera DOM."}, "otherRecordedScenarios": [row["scenario"] for row in final_ui["observations"] if row["scenario"] not in ["long-arm-visible-independent-source", "settings-layout-reset-preserves-source"]], "limits": "Earlier53e4 packet is historical. New source/display observations and final social/HTML checks retain their own origin; native evidence is read here, not replayed by this agent."}
result["acceptanceState"].update({"finalIntegratedUi": "DURABLE_N45_AND_N6_SUPPLEMENTS_RECORDED_REVIEW_PENDING", "exactIntegratedCi": "PENDING", "issue7Publication": "NOT_RUN", "localFullGate": "RUNNING_REPORTED_BY_CONTROLLER_NOT_A_PASS"})
result["remainingChecks"] = ["Independent review/controller closure of final native UI supplement, extended social/help evidence and four-window N6 interpretation.", "Full required gate completion and exact enclosing Git commit/CI; preserve reviewed source/build binding.", "Fresh existing Sites source/content parity and permitted release, then published-version verification.", "Physical touch-device and owner acceptance remain separate observations; ASA Lab D01/D02 and DB/server limits remain."]
result["documentationReview"] = {"status": "UPDATED_ADDENDUM_PENDING_INDEPENDENT_REVIEW", "historicalReview": binding("docs/execution/issue7-cloud/n7-documentary-review.json"), "historicalReviewedDocuments": load(DOCS / "n7-documentary-review.json")["documents"], "reviewerMustNotEditProduct": True, "note": "Historical source/resource/test indicators retained; old documentary review is not silently assigned to this updated document."}
final_ui_review = load(DOCS / "n45-final-ui-review.json")
assert final_ui_review["findings"] == []
assert final_ui_review["candidate"]["htmlSha256"] == frozen_html
for path in [native_raw, final_ui_path]:
    assert final_ui_review["evidence"][path]["sha256"] == binding(path)["sha256"]
result["nativeN6Supplement"]["independentRawReview"] = binding("docs/execution/issue7-cloud/n45-final-ui-review.json")
result["nativeN6Supplement"]["independentSupplementReview"] = "RAW_ARITHMETIC_AND_RESOURCE_INTERPRETATION_REVIEW_PASS; final derived binding review remains separate"
result["controllerFinalUiSupplement"]["status"] = "DURABLE_CONTROLLER_OBSERVATIONS_AND_INDEPENDENT_NATIVE_REVIEW_PASS"
result["controllerFinalUiSupplement"]["independentReview"] = binding("docs/execution/issue7-cloud/n45-final-ui-review.json")
result["controllerFinalUiSupplement"]["responsiveScope"] = final_ui_review["responsive"]
result["acceptanceState"]["finalIntegratedUi"] = "SCOPED_FINAL_NATIVE_UI_RESPONSIVE_AND_RESOURCE_REVIEW_PASS; source metadata refresh and release separate"
result["remainingChecks"][0] = "Final documentary/source binding review after the last QA-only repair; native raw and its scoped UI/resource review already preserved."
assert result["sourceSnapshots"] == before["sourceSnapshots"]
assert result["inheritedBaseline"] == before["inheritedBaseline"]
assert result["programContract"] == before["programContract"]

md = (HERE / "before-preservation-addendum.md").read_text()
md = md.replace("карта новых контрактов N1–N5", "карта новых контрактов N1–N6")
old_intro = md[md.index("**Итоговый commit"):md.index("\n\nБаза этих срезов")]
md = md.replace(old_intro, "**Объединённые исходники и сборка зафиксированы; итоговый commit и CI ещё не записаны.** Текущий source digest — `" + frozen_digest + "`, HTML — `" + frozen_html + "` (12 042 648 байт), 721 вход исходников. `integrationCommit` и `integrationCi` остаются `null`. Контролёр выполняет полный gate; завершение не выведено из наличия сборки. В [JSON](preservation-addendum.json) `integratedSnapshot` содержит текущие SHA, а `sourceSnapshots.N1–N5` сохраняет прежние изолированные срезы без перетегирования. Коммит N1–N3 `4ef4e22d…` — предшествующая точка, а не итоговая поставка.")
for old in before["preservationMap"]:
    new = next(row for row in result["preservationMap"] if row["id"] == old["id"])
    if old["preserve"] != new["preserve"]:
        md = md.replace(old["preserve"], new["preserve"])
    if old["status"] != new["status"]:
        md = md.replace(old["status"], new["status"])
social_old = "N5 использует профиль владельца и только подтверждённые URL. [Ревью N5](n5-review.json) отделяет local avatar/dialog от аккаунтов и авторизации. Биография: Александр Сергеевич Аликин / Alexander Sergeevich Alikin, Москва, Школа № 1580, преподавание, робототехника, проектно-исследовательская работа, образовательные программы и бизнес. Социальные и донатные URL не предоставлены и остаются `null`; фиктивные назначения не создаются."
assert social_old in md
social_new = "N5 использует профиль владельца и подтверждённые им адреса. Историческое [ревью N5](n5-review.json) отделяет local avatar/dialog от аккаунтов и авторизации. В текущую интеграцию добавлены шесть социальных кнопок и два проекта по [точному происхождению ссылок](n5-public-links-provenance.json), с отдельным [ревью расширения](n5-social-extension-review.json). Биография и A · S · A — Alexander Sergeevich Alikin — сохранены. Ссылки открываются через прежний безопасный внешний link helper; денежных реквизитов, login или платёжного сценария нет. Подтверждение адресов владельцем не означает проверенную текущую доступность каждого сайта.\n\n| Кнопка | Точный адрес |\n|---|---|\n" + "\n".join("| " + label + " | " + links[key] + " |" for key, label in [("vk", "VK"), ("max", "MAX"), ("telegram", "Telegram"), ("rutube", "RUTUBE"), ("dzen", "Дзен"), ("instagram", "Instagram"), ("izo", "IZO ASA"), ("aiRobots", "ИИ и роботы")]) + "\n\nВ provenance зафиксирована успешная публичная проверка RUTUBE; для остальных не приписывается live-доступ или авторизованный просмотр. Неподтверждённые YouTube/Boosty и денежное назначение не добавлены. Старые wide/320 снимки N5 относятся к версии до этих кнопок; новая геометрия подтверждается отдельным финальным UI-наблюдением контроллёра."
md = md.replace(social_old, social_new)
new_section = f"""## N6: ресурсы и границы измерений

[Замороженный N6](n6-resources/handoff.json) перенесён побайтно: 22 файла, 290 407 байт. [Независимый вердикт](n6-resources/independent-review.json) записан как документальная копия сообщения рецензента; рецензент подтвердил её точный hash. Большие воспроизводимые снимки (69 109 256 байт) не продублированы. Исходные commits 4695/4ef и сохранённый ранний N3 описаны в пакете. Эти измерения не приписываются задним числом сборке c35.

11 ограниченных проверок прошли за 18,93 с. По 40 циклов picker дают 4 обработчика → 0; по 16 циклов настоящего createView возвращают измеряемые RAF, обработчики, observers и canvas к нулю. Три способа скрытия дают 0 отрисовок и pose updates за 80 изменений state. Это проверка конкретных ресурсов, а не всеобщая гарантия отсутствия heap/GPU утечек. У HUD 21 показание; существующие DOM nodes, фокус и прокрутка сохраняются. Оставшийся в DOM скрытый HUD продолжает обновления — это явно измерено.

Медианы финального HUD в Node/JSDOM: 0,235 мс при тех же значениях; 0,509 мс при изменении; 0,521 мс при hidden section; 0,00259 мс без summary. Старый HUD имел 3 факта, поэтому его сравнение означает другой объём работы. Описательная опечатка «22 facts» в неизменённом raw report исправлена явной оговоркой: фактическая fixture, assertions и raw counts всегда равны 21.

Первый общий Node-процесс с software renderer, полной TT-сборкой и видом 128 × 96 дал top 34,78 → 46,16 мс и follow 29,12 → 42,97 мс. Эти значения сохранены. Затем ровно две AB/BA пары с одинаковыми top-пикселями дали 36,28 → 37,69 мс (+3,89%) и 33,71 → 31,70 мс (−5,96%). Устойчивое ускорение или регрессия и причина JIT/GC не установлены. Follow намеренно меняет ракурс. Native UI выполнял отдельно контролёр; агент измерительного пакета браузер не управлял. Прежние 24 браузерные пары S6 не повторялись и не перетегированы. Физика, частота датчиков, контакты и размер полей не снижались.

### Четыре отдельные native-окна на c35

[Исходные четыре окна](n45-final-ui/n6-native-short.json) и [разбор](n6-resources/native-supplement-interpretation.md) относятся к настоящему cloud UI: 1280 × 720, DPR 1, CanvasSceneRenderer software fallback по наблюдению контролёра; raw видит 2D-контексты. Все окна по 10 секунд, по одному на состояние. HTTP SHA 2b289691… воспроизводится из точного c35 HTML и прежнего сохранённого live-server suffix: +1 212 байт, payload неизменен.

| Состояние | Средняя работа interior RAF, мс | p95, мс | Средний RAF-интервал, мс | Canvas presentations | Pending RAF |
|---|---:|---:|---:|---:|---:|
| Покой, top, окна открыты | 2,415 | 3,000 | 144,332 | 0 | 3 |
| Run, Follow, окна открыты | 79,304 | 118,400 | 173,353 | 116 | 3 |
| Run, observer закрыт | 4,148 | 11,600 | 415,064 | 0 | 1 |
| Run, Follow после циклов | 71,794 | 84,400 | 154,914 | 130 | 3 |

При скрытых observer обе CSS-ширины canvas равны нулю, presentation отсутствует; общий цикл модели остаётся. После переходов опять три живых DOM canvas и три активные callback-группы. Подтверждены 6 полных циклов в группах 3 + 3; неизвестные частичные действия ранней 50-секундной прерванной команды исключены, 12 циклов не заявляются. Робот продолжал движение и достиг края: различаются поза/контакты/история, поэтому 79,304 → 71,794 мс не означает ускорение. Максимум последнего окна 285,900 мс сохранён. Это ограниченное ресурсное наблюдение, без общего FPS/GPU/heap вывода.

При снятии окон общий source digest был 7e385963…. Последующие правки только QA дают текущий `{frozen_digest}`; обратная подстановка сохранённых прежних SHA в manifest из 721 входа точно возвращает 7e385963…. Промежуточный manifest 94c2ef42… сохранён побайтно, точный перечень QA-файлов есть в JSON bridge. Runtime inputs, c35 HTML и payload прежние. Старые измерения не переименованы в новые.

Третья правка — существующий `qa/program-editor-v24.test.mjs`: в его registry добавлен настоящий импорт `field-camera-v17`, требуемый извлечённым production `validateProject`. [Исходные 26 PASS / 8 FAIL и результат 34 PASS / 0 FAIL](n45-program-editor-v24-repair/handoff.json) сохраняются раздельно; 157 assert-bearing строк и 34 имени cases побайтно прежние, 186 product/build файлов не изменены. [Независимый scoped review](n45-program-editor-v24-review.json) подтвердил точную правку. Это профильная проверка QA, а не новый запуск UI, физических измерений или полный repository gate.

## Полные fixture и более поздние UI-наблюдения

[Две дополнительные fixture](n6-resources/fixtures/ui7-additional-fixtures.hash-manifest.json) сохранены семью точными файлами: 116 913 байт. L использует канонический большой угловой манипулятор и его активный bank при неизменных 16 текстах и 8 графах A. T использует штатный TT на пустом поле 1,2 × 2,4 м: все фиксированные соединения включены, native Blocks задают движение вперёд со скоростью 20%; автоматической остановки по времени нет. Оба полных файла прошли точный round-trip и повторную сериализацию; 18 исходников скомпилированы без исполнения. Генератор не считается UI-проверкой.

Уже сохранённое [N45 UI-ревью](n45-ui-review.json) подтверждает native полный download/open, сохранность 16 текстовых SHA и 8 графов в JSON, 12 уникальных видимых source contexts, Undo/Redo, решения импорта, ошибочный текст, настройки и канонический HTML 53e4…. В [более позднем raw](n45-final-ui/n45-final-ui.json) сохранены ещё четыре long-arm текста: их полные SHA совпадают с fixture, всего 16 различных видимых текстовых contexts. Это не утверждение об отдельном исполнении всех восьми графов. Layout reset сохраняет полный код побайтно и оставляет камеру Top; предшествующий Follow известен из действий контролёра, а не из отсутствующего начального camera DOM в этой записи. Wide/320 social UI и финальный native HTML download сохраняют собственный источник evidence. [Отдельное независимое ревью](n45-final-ui-review.json) подтверждает этот scoped UI, арифметику четырёх окон N6 и 14 responsive cases (11 Program и 3 галереи, 37 карточек, 2/2/4 колонки). Native social photo и DOM относятся к разным положениям внутренней прокрутки; не объединяются в один снимок. Полный gate, CI и публикация учитываются раздельно.

"""
md = md.replace("## Что остаётся подтвердить в общей поставке\n", new_section + "## Что остаётся подтвердить в общей поставке\n")
md = md.replace("Контролёр завершает native файловые сценарии N4, интегрированные настройки N5, точный общий source/build manifest, обязательные gates/CI и выпуск на прежний Sites-проект. Этот addendum не присваивает будущий SHA и не объявляет публикацию Issue #7.", "Контролёр завершает проверку финальной документальной привязки после QA-правок, текущий полный gate, сохранение enclosing commit и его CI, затем свежую сверку существующего Sites и разрешённый выпуск. Source/build привязаны к c35/" + frozen_digest[:8] + "; окончательный commit/CI пока null. Этот addendum не объявляет публикацию Issue #7.")
for row in sources:
    assert binding(row["path"]) == row, "Source changed during documentary update: " + row["path"]
(DOCS / "preservation-addendum.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
(DOCS / "preservation-addendum.md").write_text(md)
proof = {"recordedAtUtc": recorded, "script": binding("docs/execution/issue7-cloud/n6-resources/sourceproof/update-addendum.py"), "historicalSourceSnapshotsUnchanged": result["sourceSnapshots"] == before["sourceSnapshots"], "inheritedBaselineUnchanged": result["inheritedBaseline"] == before["inheritedBaseline"], "programContractUnchanged": result["programContract"] == before["programContract"], "integratedSourceBindings": sources, "standaloneSourceCount": len(standalone["sourceSha256"]), "integratedDigest": frozen_digest, "htmlSha256": frozen_html, "resourceByteChecks": len(resources), "confirmedAdditionalUrls": len(links_provenance["links"]), "finalCommit": None, "finalCi": None, "documents": [binding("docs/execution/issue7-cloud/preservation-addendum.json"), binding("docs/execution/issue7-cloud/preservation-addendum.md")], "sourceDrift": [], "productOrQaWrites": []}
(HERE / "addendum-update-proof.json").write_text(json.dumps(proof, ensure_ascii=False, indent=2) + "\n")
print(json.dumps({"sources": len(sources), "resources": len(resources), "additionalUrls": 8, "historicalSnapshotsUnchanged": True, "documents": proof["documents"]}, ensure_ascii=False, indent=2))
