# Независимые проверки v17

Это evidence, а не дополнительный источник текущего task/status. Активное
состояние хранится в `docs/execution/current.yaml`.

- `runtime-probes.json` и `runtime-snapshot.json` — независимые проверки
  границ языков и SHA проверенных исходников.
- `runtime-repaired-repros.json` — повторные воспроизведения исправленных
  проблем runtime.
- `packager-negative-repro.json` — историческая отрицательная fixture,
  доказавшая прежний дефект упаковщика. `guardAccepted: true` внутри неё
  описывает воспроизведённый баг, а не разрешение выпускать текущий продукт.
- `packager-repair-probes.json` и `packager-repair-snapshot.json` — пять
  проверок исправления: положительный сценарий и отказ при неуспешном
  governance, изменённых/добавленных входах и подменённом HTML.
- `editor-runtime-boundary-probes.json` и соответствующий snapshot —
  девять проверок реального editor/runtime перехода, подготовки source,
  смены инструмента, атомарного селектора и приватности ошибок.
- `palette-supplemental-review.json` — заключительная независимая проверка
  scoped CSS isolation и regression на настоящем Scratch engine. Этот
  receipt заменяет старый SHA CSS из предыдущего snapshot; весь ранее
  проверенный продуктовый JavaScript остался тем же.

JSDOM не моделирует browser pointer hit-testing. Фактические нажатия и
elementFromPoint в Chrome, а также прохождение задачи 2/2 записаны отдельно
в `qa/responsive-layout-v17.json`.
