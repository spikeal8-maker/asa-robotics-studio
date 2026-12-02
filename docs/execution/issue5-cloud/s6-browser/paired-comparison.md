# Сопоставление S6

Статус: `DESCRIPTIVE_PAIRED_COMPARISON`.

24 выбранных окна: по восемь на поле. Восемь неполных baseline-операций сохранены в raw и исключены заранее.

Время работы — включающий обновление/рендер синхронный span внутренних RAF batches; cadence — интервал планирования RAF. Это разные величины.

| Поле / действие | Interior mean, ms B→C | Interior p95, ms B→C | Mean change | RAF mean, ms B→C | Статус |
|---|---:|---:|---:|---:|---|
| empty.idle-open | 1.194 → 1.636 | 2.500 → 3.800 | 36.998% | 16.917 → 17.004 | matched |
| empty.camera | 12.853 → 12.253 | 48.900 → 48.300 | -4.673% | 25.593 → 25.397 | matched |
| empty.idle-closed | 0.840 → 0.845 | 1.800 → 1.900 | 0.527% | 16.691 → 16.719 | matched |
| empty.typing | 0.854 → 0.924 | 1.700 → 2.000 | 8.286% | 16.663 → 16.663 | matched |
| empty.run-pause-resume-stop | 2.415 → 3.150 | 3.000 → 3.100 | 30.428% | 17.824 → 18.382 | matched |
| empty.tabs | 4.170 → 5.765 | 2.800 → 6.500 | 38.239% | 31.789 → 35.814 | matched |
| empty.idle-after-tabs | 1.251 → 1.334 | 2.700 → 2.800 | 6.642% | 17.271 → 16.975 | matched |
| empty.object-drag | 2.775 → 2.785 | 6.300 → 4.400 | 0.349% | 18.181 → 17.952 | matched |
| lab.idle-open | 35.314 → 41.527 | 83.000 → 100.400 | 17.594% | 41.657 → 47.173 | matched |
| lab.camera | 52.847 → 64.067 | 94.100 → 88.200 | 21.231% | 58.320 → 69.295 | confounds/notes |
| lab.idle-closed | 30.187 → 45.407 | 73.300 → 102.300 | 50.417% | 36.083 → 50.156 | confounds/notes |
| lab.typing | 13.098 → 14.626 | 51.900 → 54.300 | 11.667% | 23.158 → 25.205 | confounds/notes |
| lab.run-pause-resume-stop | 15.324 → 18.699 | 55.400 → 78.000 | 22.025% | 24.788 → 28.436 | confounds/notes |
| lab.tabs | 42.905 → 46.781 | 149.400 → 155.200 | 9.033% | 80.980 → 98.988 | confounds/notes |
| lab.idle-after-tabs | 27.332 → 35.981 | 66.900 → 72.100 | 31.644% | 33.270 → 42.148 | confounds/notes |
| lab.object-drag | 54.731 → 53.996 | 94.000 → 98.500 | -1.342% | 61.267 → 60.896 | confounds/notes |
| campus.idle-open | 199.870 → 208.242 | 278.500 → 283.300 | 4.189% | 207.942 → 218.430 | confounds/notes |
| campus.camera | 199.000 → 218.661 | 280.800 → 366.500 | 9.880% | 208.982 → 230.975 | confounds/notes |
| campus.idle-closed | 190.837 → 201.521 | 266.300 → 286.400 | 5.598% | 195.150 → 208.979 | confounds/notes |
| campus.typing | 141.889 → 149.455 | 240.500 → 246.700 | 5.333% | 147.026 → 155.134 | confounds/notes |
| campus.run-pause-resume-stop | 169.657 → 190.320 | 266.200 → 344.200 | 12.179% | 176.277 → 198.651 | confounds/notes |
| campus.tabs | 210.553 → 219.333 | 372.700 → 478.100 | 4.170% | 437.826 → 449.155 | confounds/notes |
| campus.idle-after-tabs | 196.406 → 206.896 | 304.600 → 348.200 | 5.341% | 201.954 → 213.428 | confounds/notes |
| campus.object-drag | 213.983 → 197.102 | 333.000 → 354.700 | -7.889% | 235.995 → 217.707 | confounds/notes |

## Ограничения

- One usable window per field/action; descriptive comparison, no statistical significance or repeatability claim.
- Different actions and fields have different 10/20/30-second requested windows; compare only the preregistered corresponding pair.
- Canvas/callback IDs are iframe-local; canvas identity capacity is 512 and later canvases share ID 0. ID growth or group count cannot establish live-resource growth or leaks.
- Closing related views changes the main-canvas width: open versus closed is a UI-state comparison with geometry recorded, not a pure hidden-renderer isolation experiment.
- Event Timing is thresholded at 16 ms, quantized, possibly boundary-incomplete and may contain several events from one interaction; reported percentiles apply only to captured entries.
- Callback spans are inclusive synchronous performance.now elapsed times including update/render/probe; not an isolated renderer cost or CPU utilization measurement.
- Do not add callback CPU, native canvas-call CPU, long-task and long-animation-frame totals because they overlap.
- Browser RAF cadence is scheduling, not completed GPU-frame throughput. Pure renderer and GPU completion timing remain NOT_MEASURED.
- Operator labels identify fixture intent; paired metadata does not prove equal exported project bytes. Actual source/fixture/provenance receipts remain separate.
- Reviewer micro-drift study is separately preserved; timing differences alone are not a leak finding.

## Проверки сопоставимости

### lab.camera

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### lab.idle-closed

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### lab.typing

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### lab.run-pause-resume-stop

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### lab.tabs

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### lab.idle-after-tabs

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### lab.object-drag

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### campus.idle-open

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### campus.camera

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### campus.idle-closed

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### campus.typing

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### campus.run-pause-resume-stop

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### campus.tabs

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### campus.idle-after-tabs

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

### campus.object-drag

- environmentAfter: canvas ID cap reached; no per-canvas/resource-count comparison
- environmentBefore: canvas ID cap reached; no per-canvas/resource-count comparison

