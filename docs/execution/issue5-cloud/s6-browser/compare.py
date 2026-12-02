#!/usr/bin/env python3
"""Describe preregistered real UI timing windows; never collect or create a run."""
import argparse
import hashlib
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
STAT_KEYS = ("count", "totalMs", "meanMs", "minMs", "maxMs", "p50Ms", "p95Ms", "quantilesComplete")
ENV_KEYS = ("viewport", "dpr", "documentVisibility", "documentHidden", "hasFocus", "activeTab", "domCanvasCount", "userAgent")
EVENT_METRICS = ("durationMs", "inputDelayMs", "processingMs", "presentationDelayApproxMs")


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def read(path):
    return json.loads(Path(path).read_text())


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def statistic(values):
    """Nearest-rank quantiles of captured entries only; empty is unknown."""
    values = sorted(x for x in values if finite(x))
    n = len(values)
    return {"count": n, "totalMs": sum(values),
            "meanMs": sum(values) / n if n else None,
            "minMs": values[0] if n else None, "maxMs": values[-1] if n else None,
            "p50Ms": values[max(0, math.ceil(n * .5) - 1)] if n else None,
            "p95Ms": values[max(0, math.ceil(n * .95) - 1)] if n else None}


def delta(before, after):
    if not finite(before) or not finite(after):
        return {"baseline": before, "candidate": after, "difference": None, "percentChange": None}
    return {"baseline": before, "candidate": after, "difference": after - before,
            "percentChange": 100 * (after / before - 1) if before else None}


def copied_stat(raw):
    result = {key: raw.get(key) for key in STAT_KEYS}
    if result["quantilesComplete"] is not True:
        result["p50Ms"] = result["p95Ms"] = None
    return result


def geometry(environment):
    # IDs and minified function names are not stable identities between builds.
    rows = [{key: canvas.get(key) for key in
             ("pixelSize", "cssSize", "contextTypes", "visibleByDom", "intersectsViewport")}
            for canvas in environment.get("canvases", [])]
    return sorted(rows, key=lambda row: json.dumps(row, sort_keys=True))


def environment_summary(environment):
    result = {key: environment.get(key) for key in ENV_KEYS}
    result["canvasGeometry"] = geometry(environment)
    result["canvasIdentityCapReached"] = any(c.get("id") == 0 for c in environment.get("canvases", []))
    result["reportedRenderers"] = [c["renderer"] for c in environment.get("canvases", []) if c.get("renderer")]
    return result


def canvas_summary(rows):
    """Pool counts and totals by native method, never pool percentile summaries."""
    groups = defaultdict(lambda: {"count": 0, "totalMs": 0, "threw": 0, "callsOutsideRaf": 0})
    for row in rows:
        key = row.get("kind", "unknown") + ":" + row.get("method", "unknown")
        group = groups[key]
        group["count"] += row["cpu"]["count"]
        group["totalMs"] += row["cpu"]["totalMs"]
        group["threw"] += row.get("threw", 0)
        group["callsOutsideRaf"] += row.get("callsOutsideRaf", 0)
    for group in groups.values():
        group["meanMs"] = group["totalMs"] / group["count"] if group["count"] else None
        group["pooledQuantiles"] = None
        group["scope"] = "Native synchronous call elapsed time; preceding rasterization and GPU completion excluded."
    return dict(sorted(groups.items()))


def event_summary(raw):
    entries = [entry for entry in raw.get("performanceEntries", []) if entry.get("type") == "event"]
    by_type = defaultdict(list)
    for entry in entries:
        by_type[entry.get("eventType", "unknown")].append(entry)
    stats = lambda rows: {metric: statistic([e.get(metric) for e in rows]) for metric in EVENT_METRICS}
    return {"scope": "Captured Event Timing entries only, threshold 16 ms; not all inputs, INP or action latency.",
            "thresholdMs": 16, "capturedCount": len(entries),
            "observerReportedCount": raw.get("performanceEntryCounts", {}).get("event", 0),
            "nonzeroInteractionIdCount": len({e["interactionId"] for e in entries if e.get("interactionId")}),
            "quantileMethod": "nearest rank ceil(n*p)-1 on captured entries; no interpolation",
            "boundaryMayBeIncomplete": raw["completeness"].get("eventBoundaryMayBeIncomplete"),
            "droppedPerformanceEntries": raw["completeness"].get("droppedPerformanceEntries"),
            "allCapturedEntries": stats(entries),
            "byEventType": {name: stats(rows) for name, rows in sorted(by_type.items())}}


def summarize(raw, index):
    cadence = copied_stat(raw["rafSchedulingIntervals"])
    interval = cadence["meanMs"]
    long_entries = {}
    for kind in ("longtask", "long-animation-frame"):
        long_entries[kind] = statistic([e.get("durationMs") for e in raw.get("performanceEntries", []) if e.get("type") == kind])
    return {"rawIndex": index, "metadata": raw["metadata"], "startedAt": raw.get("startedAt"),
            "elapsedWallMs": raw["elapsedWallMs"],
            "interiorCallbackBatchElapsedMs": copied_stat(raw["interiorRafFrameBatchesCpu"]),
            "allCallbackElapsedMs": copied_stat(raw["rafCallbacksCpu"]),
            "rafCadenceMs": cadence,
            "observedSchedulingHz": 1000 / interval if finite(interval) and interval > 0 else None,
            "observedRafElapsedFractionOfWindow": raw.get("observedRafCpuFractionOfWindow"),
            "nativeCanvasCalls": canvas_summary(raw.get("canvasCalls", [])),
            "thresholdedEventTiming": event_summary(raw), "overlappingLongEntries": long_entries,
            "trustedDomEventCounts": raw.get("trustedDomEventCounts", {}), "scheduling": raw.get("scheduling", {}),
            "environmentBefore": environment_summary(raw["environmentBefore"]),
            "environmentAfter": environment_summary(raw["environmentAfter"]),
            "completeness": raw["completeness"]}


def window_issues(raw, pair):
    issues = []
    meta = raw.get("metadata", {})
    if raw.get("schemaVersion") != 1 or raw.get("probeVersion") != "asa-studio-s6-passive-1":
        issues.append("Unexpected raw/probe schema")
    if meta.get("noApplicationApiCalled") is not True:
        issues.append("Real-UI-only metadata is absent")
    if meta.get("requestedWindowMs") != pair["match"]["requestedWindowMs"]:
        issues.append("Requested duration differs")
    if raw.get("instrumentation", {}).get("patchFailures"):
        issues.append("Probe patch failures")
    for key in ("rafCallbacksCpu", "rafFrameBatchesCpu", "interiorRafFrameBatchesCpu", "rafSchedulingIntervals"):
        stat = raw.get(key, {})
        if stat.get("quantilesComplete") is not True or not finite(stat.get("meanMs")) or stat.get("count", 0) <= 0:
            issues.append("Incomplete or empty timing: " + key)
    completeness = raw.get("completeness", {})
    if completeness.get("storedFrameStatisticsCoverWholeWindow") is not True or completeness.get("unstoredFrameCallbacks") != 0:
        issues.append("RAF samples do not cover the whole window")
    if completeness.get("droppedPerformanceEntries") != 0:
        issues.append("Performance entries were dropped")
    for side in ("environmentBefore", "environmentAfter"):
        env = raw.get(side, {})
        if env.get("viewport") != [1280, 720] or env.get("dpr") != 1:
            issues.append(side + " viewport/DPR differs from protocol")
        if env.get("documentHidden") is not False or env.get("documentVisibility") != "visible":
            issues.append(side + " document was not visible")
    if raw.get("scheduling", {}).get("callbacksWhileDocumentHidden") != 0:
        issues.append("RAF callbacks ran while document was hidden")
    for event, expected in pair["operation"].get("trustedEventCounts", {}).items():
        if raw.get("trustedDomEventCounts", {}).get(event, 0) != expected:
            issues.append(f"{event} count differs: expected {expected}")
    if pair["action"] in ("idle-open", "idle-closed", "idle-after-tabs"):
        policy = pair["operation"].get("idleEventPolicy", {})
        if policy.get("mode") != "reject-any-recorded-trusted-event":
            issues.append("Explicit quiet-window policy is absent")
        for event, count in raw.get("trustedDomEventCounts", {}).items():
            if type(count) is not int or count < 0:
                issues.append("Invalid idle event count: " + event)
            elif count > 0:
                issues.append("Idle window received trusted event: " + event)
    return issues


def match_key(raw):
    m = raw["metadata"]
    return tuple(m.get(k) for k in ("fixtureLabel", "scenario", "requestedWindowMs"))


def choose_candidate(raw, contract, selection, candidate_sha):
    pairs = contract["pairs"]
    if selection is None:
        lookup = defaultdict(list)
        for index, window in enumerate(raw):
            lookup[match_key(window)].append(index)
        mapping = {}
        for pair in pairs:
            indices = lookup[tuple(pair["match"][k] for k in ("fixtureLabel", "scenario", "requestedWindowMs"))]
            if len(indices) != 1:
                raise ValueError(f"{pair['pairKey']}: expected one exact match, found {len(indices)}; provide explicit candidate selection")
            mapping[pair["pairKey"]] = {"candidateIndex": indices[0]}
        if set(range(len(raw))) != {v["candidateIndex"] for v in mapping.values()}:
            raise ValueError("Unclassified candidate windows; explicit exclusions with reasons are required")
        return mapping, []
    if selection.get("schemaVersion") != 1 or selection.get("candidateSha256") != candidate_sha:
        raise ValueError("Candidate-selection schema/hash does not match the immutable candidate file")
    records = selection.get("pairs", [])
    mapping = {r["pairKey"]: r for r in records}
    if len(mapping) != len(records) or set(mapping) != {p["pairKey"] for p in pairs}:
        raise ValueError("Candidate-selection must map every pair exactly once")
    used = [r.get("candidateIndex") for r in records]
    excluded = selection.get("excluded", [])
    omitted = [r.get("index") for r in excluded]
    if any(type(i) is not int or i < 0 or i >= len(raw) for i in used + omitted):
        raise ValueError("Invalid candidate index")
    if len(set(used + omitted)) != len(used + omitted) or set(used + omitted) != set(range(len(raw))):
        raise ValueError("Candidate selection/exclusions overlap or leave unclassified windows")
    if any(not isinstance(r.get("reason"), str) or not r["reason"].strip() for r in excluded):
        raise ValueError("Every candidate exclusion needs a reason")
    for pair in pairs:
        item = mapping[pair["pairKey"]]
        candidate = raw[item["candidateIndex"]]["metadata"]
        if candidate.get("fixtureLabel") != pair["match"]["fixtureLabel"]:
            raise ValueError(pair["pairKey"] + ": fixture label changed; independent fixture review required")
        if candidate.get("scenario") != pair["match"]["scenario"] and not item.get("scenarioRenameReason", "").strip():
            raise ValueError(pair["pairKey"] + ": renamed scenario needs a reason")
    return mapping, excluded


def compare_window(before, after, pair, before_index, after_index):
    b, a = summarize(before, before_index), summarize(after, after_index)
    blockers = ["baseline: " + s for s in window_issues(before, pair)] + ["candidate: " + s for s in window_issues(after, pair)]
    warnings = []
    for key in ("probeSha256", "config", "parentViewport"):
        if before["metadata"].get(key) != after["metadata"].get(key):
            blockers.append("Metadata mismatch: " + key)
    for side in ("environmentBefore", "environmentAfter"):
        for key in ("userAgent", "activeTab"):
            if before[side].get(key) != after[side].get(key):
                blockers.append(side + " mismatch: " + key)
        if geometry(before[side]) != geometry(after[side]):
            warnings.append(side + ": canvas geometry/context/visibility differs; measured UI state has a rendering-size confound")
        if before[side].get("hasFocus") != after[side].get("hasFocus"):
            warnings.append(side + ": focus differs")
        if b[side]["canvasIdentityCapReached"] or a[side]["canvasIdentityCapReached"]:
            warnings.append(side + ": canvas ID cap reached; no per-canvas/resource-count comparison")
    if before["metadata"].get("originalHtmlSha256") == after["metadata"].get("originalHtmlSha256"):
        warnings.append("Both HTTP HTML hashes are identical; source change is not established by this comparison")
    changes = None
    if not blockers:
        changes = {}
        for metric in ("interiorCallbackBatchElapsedMs", "rafCadenceMs"):
            changes[metric] = {key: delta(b[metric].get(key), a[metric].get(key)) for key in ("meanMs", "p50Ms", "p95Ms", "maxMs")}
        changes["observedSchedulingHz"] = delta(b["observedSchedulingHz"], a["observedSchedulingHz"])
        changes["observedRafElapsedFractionOfWindow"] = delta(b["observedRafElapsedFractionOfWindow"], a["observedRafElapsedFractionOfWindow"])
        changes["capturedEventTimingOnly"] = {metric: {key: delta(b["thresholdedEventTiming"]["allCapturedEntries"][metric][key], a["thresholdedEventTiming"]["allCapturedEntries"][metric][key]) for key in ("meanMs", "p50Ms", "p95Ms")} for metric in EVENT_METRICS}
    return {"pairKey": pair["pairKey"], "field": pair["field"], "action": pair["action"],
            "status": "BLOCKED" if blockers else "DESCRIPTIVE_PAIR", "blockers": blockers,
            "warnings": sorted(set(warnings)), "operation": pair["operation"],
            "baseline": b, "candidate": a, "changes": changes}


def build_report(baseline, contract, candidate=None, selection=None, candidate_sha=None):
    if len(baseline) != contract["rawWindowCount"]:
        raise ValueError("Baseline window count differs from frozen selection")
    baseline_indices = [p["baselineIndex"] for p in contract["pairs"]]
    exclusions = [x["index"] for x in contract["excluded"]]
    if len(set(baseline_indices + exclusions)) != len(baseline) or set(baseline_indices + exclusions) != set(range(len(baseline))):
        raise ValueError("Baseline selection is not a complete disjoint classification")
    for pair in contract["pairs"]:
        raw = baseline[pair["baselineIndex"]]
        if match_key(raw) != tuple(pair["match"][k] for k in ("fixtureLabel", "scenario", "requestedWindowMs")):
            raise ValueError("Baseline metadata drift: " + pair["pairKey"])
        if window_issues(raw, pair):
            raise ValueError("Baseline protocol failed: " + pair["pairKey"] + " " + repr(window_issues(raw, pair)))
    result = {"schemaVersion": 1, "kind": "paired-real-ui-descriptive-timing-analysis",
              "status": "BASELINE_ONLY_CANDIDATE_NOT_SUPPLIED", "baselineSha256": contract["baselineSha256"],
              "candidateSha256": candidate_sha, "baselineRawCount": len(baseline), "baselineSelectedCount": len(baseline_indices),
              "baselineExcluded": contract["excluded"], "limitations": contract["limitations"],
              "rendererAndEnvironment": contract["environment"], "noGpuPerformanceClaim": True,
              "leakConclusion": "NOT_ESTABLISHED_BY_THIS_COMPARISON", "statisticalSignificance": "NOT_ESTABLISHED_SINGLE_WINDOW_PER_ACTION",
              "pairs": [{"pairKey": p["pairKey"], "field": p["field"], "action": p["action"],
                         "operation": p["operation"], "baseline": summarize(baseline[p["baselineIndex"]], p["baselineIndex"])} for p in contract["pairs"]]}
    if candidate is not None:
        mapping, excluded = choose_candidate(candidate, contract, selection, candidate_sha)
        result["candidateRawCount"], result["candidateExcluded"] = len(candidate), excluded
        result["pairs"] = [compare_window(baseline[p["baselineIndex"]], candidate[mapping[p["pairKey"]]["candidateIndex"]], p,
                            p["baselineIndex"], mapping[p["pairKey"]]["candidateIndex"]) for p in contract["pairs"]]
        result["blockedPairs"] = sum(p["status"] == "BLOCKED" for p in result["pairs"])
        result["status"] = "BLOCKED_COMPARABILITY_REVIEW" if result["blockedPairs"] else "DESCRIPTIVE_PAIRED_COMPARISON"
    return result


def number(value):
    return f"{value:.3f}" if finite(value) else "—"


def markdown(report):
    paired = report["candidateSha256"] is not None
    title = "Сопоставление S6" if paired else "S6: сохранённый baseline"
    lines = ["# " + title, "", "Статус: `" + report["status"] + "`.", "",
             "24 выбранных окна: по восемь на поле. Восемь неполных baseline-операций сохранены в raw и исключены заранее.", "",
             "Время работы — включающий обновление/рендер синхронный span внутренних RAF batches; cadence — интервал планирования RAF. Это разные величины.", ""]
    if paired:
        lines += ["| Поле / действие | Interior mean, ms B→C | Interior p95, ms B→C | Mean change | RAF mean, ms B→C | Статус |", "|---|---:|---:|---:|---:|---|"]
    else:
        lines += ["| Поле / действие | Окно, s | Interior samples | Interior mean, ms | Interior p95, ms | RAF mean, ms |", "|---|---:|---:|---:|---:|---:|"]
    for pair in report["pairs"]:
        b = pair["baseline"]
        cpu = b["interiorCallbackBatchElapsedMs"]
        if not paired:
            lines.append(f"| {pair['pairKey']} | {b['metadata']['requestedWindowMs']/1000:g} | {cpu['count']} | {number(cpu['meanMs'])} | {number(cpu['p95Ms'])} | {number(b['rafCadenceMs']['meanMs'])} |")
        else:
            a = pair["candidate"]
            cpua = a["interiorCallbackBatchElapsedMs"]
            change = pair["changes"]["interiorCallbackBatchElapsedMs"]["meanMs"]["percentChange"] if pair["changes"] else None
            flag = "BLOCKED" if pair["status"] == "BLOCKED" else "confounds/notes" if pair["warnings"] else "matched"
            lines.append(f"| {pair['pairKey']} | {number(cpu['meanMs'])} → {number(cpua['meanMs'])} | {number(cpu['p95Ms'])} → {number(cpua['p95Ms'])} | {number(change)}% | {number(b['rafCadenceMs']['meanMs'])} → {number(a['rafCadenceMs']['meanMs'])} | {flag} |")
    lines += ["", "## Ограничения", ""] + ["- " + s for s in report["limitations"]]
    if paired:
        lines += ["", "## Проверки сопоставимости", ""]
        for pair in report["pairs"]:
            if pair["blockers"] or pair["warnings"]:
                lines += ["### " + pair["pairKey"], ""] + ["- " + s for s in pair["blockers"] + pair["warnings"]] + [""]
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, default=HERE / "s6-baseline-final.json")
    parser.add_argument("--selection", type=Path, default=HERE / "baseline-selection.json")
    parser.add_argument("--candidate", type=Path)
    parser.add_argument("--candidate-selection", type=Path)
    parser.add_argument("--out", type=Path, default=HERE)
    args = parser.parse_args()
    out = args.out.resolve()
    if not out.is_relative_to(HERE):
        parser.error("Outputs must remain within the assigned s6-browser folder")
    contract = read(args.selection)
    if sha(args.baseline) != contract["baselineSha256"]:
        parser.error("Baseline bytes differ from the frozen source")
    if args.candidate_selection and not args.candidate:
        parser.error("Candidate selection requires an existing candidate file")
    candidate = read(args.candidate) if args.candidate else None
    if candidate is not None and not isinstance(candidate, list):
        parser.error("Candidate must be the unchanged raw JSON array")
    try:
        report = build_report(read(args.baseline), contract, candidate,
                              read(args.candidate_selection) if args.candidate_selection else None,
                              sha(args.candidate) if args.candidate else None)
    except (ValueError, KeyError, TypeError) as error:
        parser.error(str(error))
    report["analysisProvenance"] = {"scriptSha256": sha(__file__), "selectionSha256": sha(args.selection),
                                   "candidateSelectionSha256": sha(args.candidate_selection) if args.candidate_selection else None}
    out.mkdir(parents=True, exist_ok=True)
    stem = "paired-comparison" if candidate is not None else "baseline-summary"
    (out / (stem + ".json")).write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
    (out / (stem + ".md")).write_text(markdown(report))
    print(json.dumps({"status": report["status"], "pairs": len(report["pairs"]), "output": str(out / (stem + ".json")), "candidateRead": args.candidate is not None}))
    return 2 if report.get("blockedPairs") else 0


if __name__ == "__main__":
    raise SystemExit(main())
