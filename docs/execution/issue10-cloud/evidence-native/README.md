# Native evidence recovery for HTML c4c308fa

The new cloud browser run passed the unchanged **canonical responsive harness: 135/135 checks across 11 viewports**, and **six additional native UI journeys: 6/6**, with no captured page errors. Product source, QA, build output and execution state were not changed by this slice.

## Exact content and scope

| Binding | Value |
| --- | --- |
| Tested HTML SHA-256 | `c4c308fa21e1b40e486e52a34b5e011f8d0d228a03564c6dd617cb277f70beba` |
| Tested HTML size | 12,097,848 bytes |
| Git snapshot at browser launch | `7dfb84163d2822e83e573729babe1a11630e0802` |
| Evidence branch parent after a safe fast-forward | `44eceb5cf6cc19a838af5b51a99e3c6f6c9ed4d4` |
| Current source digest | `262c43a9b31ae0a9e38c296b8e7af6cebb73923afdeddfa5f0cbdd025be13e63` |
| Current source bindings | 743 exact SHA-256 entries; zero stale entries |
| Browser and renderer | Chromium 158.0.8127.0; ANGLE Vulkan SwiftShader; DPR 1 |
| New publication, full repository gate, CI | Not performed by this evidence slice |

`c4c308fa` is an HTML content hash, not a Git commit. Between the browser-launch snapshot and the branch parent, only three build-input QA files changed: `qa/analog-sensor-v18.test.mjs`, `qa/editor-recovery-v17.test.mjs` and `qa/program-feedback-v20.test.mjs`. The product sources, build scripts, package inputs and standalone HTML are byte-identical. The original observation and current source bindings remain separate in [responsive/source-bridge.json](responsive/source-bridge.json); the earlier 659 source-build receipt is retained as historical evidence.

## Observed checks

| Scenario | Actual UI route and result | Evidence |
| --- | --- | --- |
| Responsive layout | Unmodified v24 harness, actual standalone in 11 iframe viewports; 135 geometry/navigation/gallery/panel checks passed | [raw.json](responsive/raw.json), [prepared controller report](responsive/prepared-responsive-layout-v24.json), [environment](responsive/environment.json) |
| New startup | Four navigation tabs have equal measured width; actual startup captured | [journeys.json](journeys.json), [wide startup](screenshots/startup-wide-1440.jpg) |
| Simplified Python and Serial | Visible source runs, prints 42, receives the UTF-8 bytes 209/143 and LF 10 for `я`, Pause/Resume changes the actual control state, Stop retains the source | [Serial screenshot](screenshots/python-serial-wide-1440.jpg) |
| Save, native file Open, Cancel and Discard | Actual top Save downloads a complete version-1 project envelope. File chooser opens it; Cancel keeps unsaved text, then Discard restores the saved source | [downloaded project](own-project.asa-project.json), [reopened screenshot](screenshots/reopened-program-wide-1440.jpg) |
| Ordinary 10 × 10 field selection | Public gallery `campus-v24` selection retains the independent Python source; field view shows a readonly source observer without a textarea | [campus screenshot](screenshots/campus-wide-1440.jpg) |
| Narrow code view | 390 × 844 viewport: document scroll width is 390, textarea is inside that width and source remains unchanged | [narrow screenshot](screenshots/program-narrow-390.jpg) |
| Autonomous HTML download | Public menu downloads 12,097,848 bytes whose SHA-256 equals the tested HTML exactly | Last scenario of [journeys.json](journeys.json) |

The responsive viewport set is 1920 × 1080, 1440 × 900, 1366 × 768, 1280 × 720, 1024 × 768, 768 × 1024, 430 × 932, 390 × 844, 320 × 568, 900 × 700 and 844 × 390. The outer harness viewport is 1600 × 1000; each measurement concerns the stated iframe viewport.

The separate independent Duplicate run is already saved by the controller in commit [0f4fe343b9d7b913f43ac0cefc119aa83a3d9b10](https://github.com/spikeal8-maker/asa-robotics-studio/commit/0f4fe343b9d7b913f43ac0cefc119aa83a3d9b10), under [final-verification/duplicate-native-c4c308fa](../final-verification/duplicate-native-c4c308fa). Its 28 simple-Blocks checks and four PNGs are not copied again into this commit. Its own receipt controls its narrower scope: no new claim about snapping, nested fragments or physical touch is added here.

## Reproduction

Use an isolated cloud checkout at the branch parent or a descendant with the same tested HTML. The runners intentionally stop if the HTML hash differs. They need the Work Mode Playwright runtime through `CODEX_PRIMARY_RUNTIME_NODE_MODULES` and the pinned browser package at `/tmp/asa29-chromium`.

```sh
npm install --prefix /tmp/asa29-chromium --no-audit --no-fund @sparticuz/chromium@158.0.0
mkdir -p dist
cp main.html dist/index.html
node qa/make-responsive-harness-v24.mjs
node docs/execution/issue10-cloud/evidence-native/scripts/responsive.cjs
node docs/execution/issue10-cloud/evidence-native/scripts/journeys.cjs
```

Run in a separate reproduction checkout: these evidence runners write their own reports and screenshots. The responsive runner fulfills HTTP responses in-process with the exact app bytes and canonical harness, without a server or source instrumentation. The native journeys open the standalone through a file URL and use public visible controls, the real file chooser and real browser downloads. No private application state hook is used.

## Attempts and limits

The initial runner path error and absent system Chromium binary are preserved in `responsive/runner-path-failure.log` and `responsive/runner-binary-failure.log`. The first native attempt passed four scenarios and failed two runner expectations. The existing Run button also serves as Stop, and the actual file format constant is capitalized `ASA-Robotics-Studio-Project`. Only those two runner expectations were corrected. The original runner/report/log remain under `attempts/runner-expectation-repair`; `screenshots/failure-2.jpg` and `failure-3.jpg` belong to that attempt. The other named screenshots and `own-project.asa-project.json` describe the final successful run, not the earlier attempt.

This packet is evidence of new c4 browser checks. It does not reconstruct missing historical artifacts, reclassify their status, or claim that all previous UI matrices were repeated. SwiftShader measurements do not establish owner-GPU performance. Physical touch, owner acceptance, ASA Lab integration, a full repository gate, CI and publication are outside this slice. The HTML download assertion proves content equality; it does not deploy the site.
