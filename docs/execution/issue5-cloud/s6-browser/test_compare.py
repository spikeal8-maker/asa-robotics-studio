"""Deterministic analysis tests; no browser, candidate file or product mutation."""
import copy
import json
import pathlib
import runpy
import unittest

HERE = pathlib.Path(__file__).resolve().parent
API = runpy.run_path(str(HERE / "compare.py"), run_name="s6_analysis_test_module")
BASELINE = json.loads((HERE / "s6-baseline-final.json").read_text())
CONTRACT = json.loads((HERE / "baseline-selection.json").read_text())


class AnalysisTests(unittest.TestCase):
    def candidate_memory_only(self):
        return [copy.deepcopy(BASELINE[p["baselineIndex"]]) for p in CONTRACT["pairs"]]

    def test_exact_frozen_selection_and_byte_hash(self):
        self.assertEqual(API["sha"](HERE / "s6-baseline-final.json"), CONTRACT["baselineSha256"])
        self.assertEqual({e["index"] for e in CONTRACT["excluded"]}, {4, 6, 9, 14, 15, 22, 25, 30})
        self.assertEqual([sum(p["field"] == field for p in CONTRACT["pairs"]) for field in ["empty", "lab", "campus"]], [8, 8, 8])

    def test_baseline_only_does_not_invent_candidate(self):
        report = API["build_report"](BASELINE, CONTRACT)
        self.assertEqual(report["status"], "BASELINE_ONLY_CANDIDATE_NOT_SUPPLIED")
        self.assertIsNone(report["candidateSha256"])
        self.assertTrue(all("candidate" not in p and "changes" not in p for p in report["pairs"]))

    def test_historical_typing_label_is_not_character_count(self):
        empty = next(p for p in CONTRACT["pairs"] if p["pairKey"] == "empty.typing")
        lab = next(p for p in CONTRACT["pairs"] if p["pairKey"] == "lab.typing")
        self.assertEqual(empty["operation"]["text"], lab["operation"]["text"])
        self.assertEqual(len(empty["operation"]["text"]), 58)
        self.assertEqual(empty["operation"]["trustedEventCounts"], {"input": 58, "beforeinput": 57})
        self.assertEqual(empty["match"]["scenario"], "code-typing-49chars-open")

    def test_unknowns_and_zero_baseline_never_become_zero_latency(self):
        self.assertIsNone(API["statistic"]([])["p95Ms"])
        self.assertIsNone(API["delta"](0, 3)["percentChange"])
        self.assertIsNone(API["delta"](None, 3)["difference"])
        self.assertEqual(API["statistic"]([1, 2, 100])["p95Ms"], 100)
        self.assertFalse(API["finite"](True))

    def test_pool_native_totals_without_inventing_quantiles(self):
        rows = [{"kind": "2d-presentation-call", "method": "putImageData", "cpu": {"count": 2, "totalMs": 4, "p95Ms": 3}},
                {"kind": "2d-presentation-call", "method": "putImageData", "cpu": {"count": 1, "totalMs": 8, "p95Ms": 8}}]
        result = API["canvas_summary"](rows)["2d-presentation-call:putImageData"]
        self.assertEqual((result["count"], result["totalMs"], result["meanMs"]), (3, 12, 4))
        self.assertIsNone(result["pooledQuantiles"])

    def test_exact_auto_pairing_in_memory_and_immutable_raw(self):
        before = json.dumps(BASELINE, sort_keys=True)
        memory = self.candidate_memory_only()
        report = API["build_report"](BASELINE, CONTRACT, memory, candidate_sha="a" * 64)
        self.assertEqual(report["status"], "DESCRIPTIVE_PAIRED_COMPARISON")
        self.assertEqual(len(report["pairs"]), 24)
        self.assertEqual(report["pairs"][0]["changes"]["interiorCallbackBatchElapsedMs"]["meanMs"]["difference"], 0)
        self.assertEqual(json.dumps(BASELINE, sort_keys=True), before)

    def test_extra_or_duplicate_windows_need_explicit_classification(self):
        memory = self.candidate_memory_only()
        memory.append(copy.deepcopy(memory[0]))
        with self.assertRaises(ValueError):
            API["choose_candidate"](memory, CONTRACT, None, "a" * 64)

    def test_explicit_retry_exclusion_requires_hash_and_nonempty_reason(self):
        memory = self.candidate_memory_only()
        memory.append(copy.deepcopy(memory[0]))
        selection = {"schemaVersion": 1, "candidateSha256": "a" * 64,
                     "pairs": [{"pairKey": p["pairKey"], "candidateIndex": i} for i, p in enumerate(CONTRACT["pairs"])],
                     "excluded": [{"index": 24, "reason": "Synthetic duplicate used only in this unit test"}]}
        mapping, excluded = API["choose_candidate"](memory, CONTRACT, selection, "a" * 64)
        self.assertEqual(len(mapping), 24)
        self.assertEqual(excluded[0]["index"], 24)
        with self.assertRaises(ValueError):
            API["choose_candidate"](memory, CONTRACT, selection, "b" * 64)
        selection["excluded"][0]["reason"] = ""
        with self.assertRaises(ValueError):
            API["choose_candidate"](memory, CONTRACT, selection, "a" * 64)

    def test_incomplete_operation_blocks_numeric_comparison(self):
        memory = self.candidate_memory_only()
        memory[1]["trustedDomEventCounts"]["pointerup"] = 3
        report = API["build_report"](BASELINE, CONTRACT, memory, candidate_sha="a" * 64)
        self.assertEqual(report["blockedPairs"], 1)
        self.assertEqual(report["pairs"][1]["status"], "BLOCKED")
        self.assertIsNone(report["pairs"][1]["changes"])

    def test_idle_actions_and_hover_block_numeric_comparison(self):
        pair = CONTRACT["pairs"][0]
        for event in ["pointerdown", "pointermove", "pointerup", "wheel", "keydown", "beforeinput", "input"]:
            with self.subTest(event=event):
                contaminated = copy.deepcopy(BASELINE[0])
                contaminated["trustedDomEventCounts"][event] = 1
                report = API["compare_window"](BASELINE[0], contaminated, pair, 0, 0)
                self.assertEqual(report["status"], "BLOCKED")
                self.assertIsNone(report["changes"])
                self.assertTrue(any("Idle window received" in s for s in report["blockers"]))

    def test_idle_policy_must_be_explicit_and_counts_nonnegative_integers(self):
        pair = copy.deepcopy(CONTRACT["pairs"][0])
        del pair["operation"]["idleEventPolicy"]
        self.assertIn("Explicit quiet-window policy is absent", API["window_issues"](BASELINE[0], pair))
        pair = CONTRACT["pairs"][0]
        for bad_count in [-1, "0", True]:
            with self.subTest(count=bad_count):
                invalid = copy.deepcopy(BASELINE[0])
                invalid["trustedDomEventCounts"]["input"] = bad_count
                self.assertIn("Invalid idle event count: input", API["window_issues"](invalid, pair))

    def test_probe_mismatch_blocks_pair_but_geometry_is_reported_as_confound(self):
        pair = CONTRACT["pairs"][0]
        b, c = copy.deepcopy(BASELINE[0]), copy.deepcopy(BASELINE[0])
        c["environmentBefore"]["canvases"][0]["pixelSize"][0] += 1
        result = API["compare_window"](b, c, pair, 0, 0)
        self.assertEqual(result["status"], "DESCRIPTIVE_PAIR")
        self.assertTrue(any("geometry" in w for w in result["warnings"]))
        c["metadata"]["probeSha256"] = "c" * 64
        result = API["compare_window"](b, c, pair, 0, 0)
        self.assertEqual(result["status"], "BLOCKED")

    def test_canvas_ids_are_not_cross_build_identity(self):
        before = copy.deepcopy(BASELINE[0]["environmentBefore"])
        after = copy.deepcopy(before)
        for canvas in after["canvases"]:
            canvas["id"] = 0
        self.assertEqual(API["geometry"](before), API["geometry"](after))
        self.assertTrue(API["environment_summary"](after)["canvasIdentityCapReached"])

    def test_empty_event_sample_is_distinct_from_no_dom_inputs(self):
        window = copy.deepcopy(BASELINE[3])
        window["performanceEntries"] = []
        window["performanceEntryCounts"] = {}
        result = API["event_summary"](window)
        self.assertEqual(result["capturedCount"], 0)
        self.assertIsNone(result["allCapturedEntries"]["durationMs"]["meanMs"])
        self.assertEqual(window["trustedDomEventCounts"]["input"], 58)


if __name__ == "__main__":
    unittest.main(verbosity=2)
