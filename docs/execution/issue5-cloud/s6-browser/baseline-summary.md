# S6: сохранённый baseline

Статус: `BASELINE_ONLY_CANDIDATE_NOT_SUPPLIED`.

24 выбранных окна: по восемь на поле. Восемь неполных baseline-операций сохранены в raw и исключены заранее.

Время работы — включающий обновление/рендер синхронный span внутренних RAF batches; cadence — интервал планирования RAF. Это разные величины.

| Поле / действие | Окно, s | Interior samples | Interior mean, ms | Interior p95, ms | RAF mean, ms |
|---|---:|---:|---:|---:|---:|
| empty.idle-open | 10 | 589 | 1.194 | 2.500 | 16.917 |
| empty.camera | 10 | 389 | 12.853 | 48.900 | 25.593 |
| empty.idle-closed | 10 | 597 | 0.840 | 1.800 | 16.691 |
| empty.typing | 10 | 598 | 0.854 | 1.700 | 16.663 |
| empty.run-pause-resume-stop | 10 | 559 | 2.415 | 3.000 | 17.824 |
| empty.tabs | 30 | 942 | 4.170 | 2.800 | 31.789 |
| empty.idle-after-tabs | 10 | 575 | 1.251 | 2.700 | 17.271 |
| empty.object-drag | 10 | 548 | 2.775 | 6.300 | 18.181 |
| lab.idle-open | 10 | 239 | 35.314 | 83.000 | 41.657 |
| lab.camera | 10 | 171 | 52.847 | 94.100 | 58.320 |
| lab.idle-closed | 10 | 277 | 30.187 | 73.300 | 36.083 |
| lab.typing | 10 | 430 | 13.098 | 51.900 | 23.158 |
| lab.run-pause-resume-stop | 10 | 403 | 15.324 | 55.400 | 24.788 |
| lab.tabs | 30 | 370 | 42.905 | 149.400 | 80.980 |
| lab.idle-after-tabs | 10 | 299 | 27.332 | 66.900 | 33.270 |
| lab.object-drag | 10 | 163 | 54.731 | 94.000 | 61.267 |
| campus.idle-open | 10 | 47 | 199.870 | 278.500 | 207.942 |
| campus.camera | 30 | 143 | 199.000 | 280.800 | 208.982 |
| campus.idle-closed | 10 | 51 | 190.837 | 266.300 | 195.150 |
| campus.typing | 20 | 135 | 141.889 | 240.500 | 147.026 |
| campus.run-pause-resume-stop | 10 | 56 | 169.657 | 266.200 | 176.277 |
| campus.tabs | 30 | 68 | 210.553 | 372.700 | 437.826 |
| campus.idle-after-tabs | 10 | 49 | 196.406 | 304.600 | 201.954 |
| campus.object-drag | 10 | 42 | 213.983 | 333.000 | 235.995 |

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
