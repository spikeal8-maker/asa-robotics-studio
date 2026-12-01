# QUICK review corrections — cloud candidate

This evidence continues Draft PR #4 from `bcc1055de02ba8dd0228c6c10be847c6674d3a0d`.
It does not repeat QUICK-A/B/C and does not include Issue #5 implementation.

## Changes

- `courses-v11` now checks the new empty 1.2 × 2.4 m field, 300 mm grid and white background. A separate production-handler regression imports, saves and reopens an old 5 × 5 m project without resizing it.
- The existing field gallery exposes **Загрузить задание целиком** for every nonempty preset. The ordinary field card still changes only the field. The new action uses the existing lesson preparation, including all nine historical arm lessons, lab, pusher and legacy teaching fields; it never starts execution.
- A real DOM regression clicks both distinct actions, exercises the field dirty dialog, and checks preservation/preparation. No test, rule or gate was disabled.

## Actual cloud browser journeys

`quick-browser-journeys.json` records the observed UI actions and exact build/source digest. These are fresh local candidate previews, not the published site.

- Baseline gallery: 37 field actions, no full-task action.
- Repaired gallery: 37 field actions, 36 separate full-task actions; empty has no lesson action.
- Explicit arm articulated sort, parallel drawing, historical long-arm sorting, lab and pusher preparation, all stopped at zero time.
- Typed a custom Python source, removed the range sensor (19-part assembly), disabled keyboard input, selected multiple ordinary fields, used Undo, saved and reloaded. Source and assembly settings remained.
- An additional full round trip used only real UI controls: download project → choose empty field → Discard field dialog → Undo → Save → reload → download project. The two UI-exported documents have identical `field`, `robot`, `circuit` and `program` objects. The exported block-graph omission is the existing student transport contract, not a local-save limitation.
- All six ball thumbnails were brought into view at 390 × 844, including basketball and football after keyboard-induced horizontal scrolling. No claim of physical-phone testing.

## Screenshots

| File | Observed result |
|---|---|
| `quick-before-gallery.jpg` | Baseline before the repair, no separate lesson action |
| `quick-after-gallery.jpg` | Four-column gallery with separate full-task buttons |
| `quick-arm-sort.jpg` | Loaded historical sorting lesson, actual model, circuit and objects; stopped |
| `quick-empty-perspective.jpg` | Empty white default field in perspective |
| `quick-code-reopened.jpg` | Custom Python after saving and reopening |
| `quick-custom-robot-reopened.jpg` | 19-part custom robot, removed range sensor |
| `quick-balls-phone-start.jpg` | First three complete ball previews at 390 × 844 |
| `quick-balls-phone-end.jpg` | Remaining three complete previews after scroll |

Miniature cards use the existing deterministic depth-buffer renderer; the scene uses the renderer selected by the real application. Screenshots are observations, not GPU benchmark claims. Full browser page and physical-device tests are distinct.

## Independent review and boundaries

Read-only reviewer `/root/quick_review` examined the final four source/test files, build hash, screenshots and both UI-exported project documents. Verdict: **PASS**, no blocking QUICK finding. It independently confirmed the exact project-object equality and absence of the range sensor. The reviewer did not perform a second independent browser run.

The containing commit and its GitHub Actions run identify the final candidate. Canonical local gate details are in `repository-gate.json`; CI outcome is recorded on PR #4 and in the next execution checkpoint after observation. No main merge, Sites synchronization, release, new site, database operation or owner acceptance is implied.
