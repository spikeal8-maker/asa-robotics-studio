# S6: браузерный baseline и воспроизводимое сопоставление

Исходный `s6-baseline-final.json` и шесть `s6-baseline-*.png` скопированы без изменения bytes. `raw-copy-receipt.json` содержит исходные пути, размеры и SHA-256. Отдельно сохранён `reviewer-s6-passive-study.json`: это независимый source/micro-drift разбор, а не результат будущего paired comparison.

**Финальные 24 реальные окна candidate сохранены и сопоставлены: 24 пары, 0 protocol blockers.** Raw находится в `candidate-final.json`, расчёт — в `paired-comparison.json/.md`, выводы — в `final-interpretation.md`. Общего ускорения браузерного кадра не обнаружено; наблюдаемые повышения времени и ограничения однократного shared-cloud прогона сохранены. Прежний промежуточный набор 16 также оставлен как checkpoint. В candidate использовался свежий iframe перед Lab, тогда как baseline продолжался после Empty; это различие истории сессии отмечено отдельно. Состояние `candidateState` в preregistration относится к моменту фиксации baseline; текущее состояние приведено в `preparation-receipt.json`.

Анализатор не создаёт candidate, не управляет браузером, не вызывает API приложения и не изменяет продукт. Сборку и действия в UI выполняет контроллер. Результаты этой папки нужно сохранить общим коммитом контроллера.

## Предварительно зафиксированный выбор окон

Все 32 raw окна остаются в исходном JSON. В `baseline-selection.json` заранее выбраны 24 окна — восемь действий для каждого поля. Исключения по нулевым индексам:

| Индекс | Причина |
|---:|---|
| 4 | Выполнены Run и Pause; Resume и Stop отсутствовали |
| 6 | Шесть переходов вместо восьми; прерывание и reset kernel |
| 9 | Drag не попал в книгу на пустом поле |
| 14, 15 | Lab typing прерван трёхсекундным tool-protocol deadline |
| 22 | Campus camera: три pointerdown и два pointerup вместо четырёх завершённых drag |
| 25 | Campus typing прерван tool-protocol deadline |
| 30 | Campus drag без подтверждённого смещения книги |

Это исключения незавершённых операций по указанию контроллера, а не выбор более быстрых результатов. Восемь выбранных действий: покой с открытыми видами, четыре поворота камеры, покой со скрытыми видами, ввод кода, Run/Pause/Resume/Stop, восемь переходов разделов, покой после переходов, подтверждённый перенос книги.

Для всех девяти idle окон в contract задано строгое правило тишины: любое зарегистрированное trusted event с положительным count блокирует числовое сравнение. Это включает pointerdown/up, wheel, keydown, beforeinput/input и чистый pointermove: hover также может создавать работу. Все выбранные baseline idle окна имеют пустые event counters. Отсутствие этой явной policy или некорректные значения счётчиков тоже блокируют пару.

Исторический label `code-typing-49chars-open` оставлен в raw без исправления. Реальный заданный literal `\n// S6_Ввод_АБВГДЕЖЗ_0123456789_abcdefghijklmnopqrstuvwxyz` содержит **58 Unicode codepoints с начальным LF, 57 без LF**. Raw empty/lab фиксирует `beforeinput=57`, `input=58`. Для empty использовалась непрерывная последовательность, для lab тот же текст вводился восемью UI chunks. Campus — 11 отдельных символов `\n//S6_12345`; raw `beforeinput=10`, `input=11`. Эти различия зафиксированы отдельно от названий сценариев.

Окна — 10, 20 или 30 секунд согласно неизменённой metadata. Camera protocol: четыре drag с offsets `(620,348) → (720,378)` и обратно дважды. Drag книги — 100 экранных px: empty perspective, lab top, campus top с одним PageUp zoom. Анализ не выдаёт экранные px за физические метры; подтверждающие снимки сохранены.

## Запуск

Из корня Studio, только baseline:

```sh
python -B docs/execution/issue5-cloud/s6-browser/compare.py
```

Проверки самого анализатора:

```sh
python -B docs/execution/issue5-cloud/s6-browser/test_compare.py
```

Повторить анализ сохранённого реального raw candidate:

```sh
python -B docs/execution/issue5-cloud/s6-browser/compare.py --candidate docs/execution/issue5-cloud/s6-browser/candidate-final.json
```

Автоматический pairing использует точное сочетание `fixtureLabel`, `scenario`, `requestedWindowMs`. Для retries/переименования scenario нужна явная карта:

```sh
python -B docs/execution/issue5-cloud/s6-browser/compare.py --candidate docs/execution/issue5-cloud/s6-browser/candidate-final.json --candidate-selection docs/execution/issue5-cloud/s6-browser/candidate-selection.json
```

Карта содержит `schemaVersion: 1`, SHA-256 реального candidate в `candidateSha256`, массив `pairs` с каждым из 24 существующих `pairKey` и фактическим `candidateIndex`, а также `excluded` с каждым оставшимся индексом и непустой причиной. При исправлении исторического scenario label записывается `scenarioRenameReason`. Fixture label менять через эту карту нельзя. Индексы должны покрывать весь raw candidate ровно один раз; duplicate/неописанный retry отвергается. Длительности окон и счётчики завершённых UI действий проверяются отдельно. Для текущих24 окон карта не потребовалась: все metadata совпали точно; synthetic candidate не создавался.

Outputs находятся только внутри этой папки: `baseline-summary.json/.md` либо `paired-comparison.json/.md`. Baseline-only статус явно сообщает отсутствие candidate; в нём нет сравнения и дельт. Неполные операции, несовпадение probe/viewport/DPR/UA/активной вкладки, скрытый документ и неполные выборки блокируют числовые дельты соответствующей пары. Различие canvas geometry выводится как фактор, влияющий на сопоставимость. Успешный запуск обозначает согласованность измеренных пар, а не требуемый порог быстродействия или приёмку продукта.

## Что измерено

- `interiorCallbackBatchElapsedMs`: синхронные `performance.now()` spans суммарных callback в одном RAF batch, с исключёнными первым/последним неполными batches. Включает обновления, rendering и probe overhead. Это не изолированное время `renderer.render` и не процессорная загрузка ОС.
- `rafCadenceMs`: интервалы планирования RAF; `observedSchedulingHz = 1000/mean interval`. Это не частота завершённых GPU кадров.
- Native `putImageData/drawImage`: суммы и средние синхронных native calls. Предшествующая программная растеризация относится к enclosing callback. Объединять p95 нескольких сводок невозможно, поэтому pooled canvas quantiles не вычисляются.
- Event Timing: threshold **16 ms**, квантование и потенциально неполные границы окна. Перцентили nearest-rank относятся только к сохранённым thresholded entries, не ко всем input и не к INP. Несколько entries могут принадлежать одному interaction. Пустая выборка даёт `null`, а не нулевую задержку.
- Long tasks, long animation frames, callback spans и canvas calls пересекаются; их суммы нельзя складывать.

Среда raw: cloud Linux, Chrome 156, iframe 1280 × 720, DPR 1; outer harness viewport 1363 × 936. Наблюдаемые DOM canvas contexts — 2d для существующего Canvas3D software renderer. Отдельное GPU completion timing и производительность видеокарты владельца не измерялись.

На одно поле/действие имеется одно выбранное окно. Дельты описательные; статистическая значимость и воспроизводимость по многим повторам не установлены. Названия fixture — operator labels, а не хеш экспортированного проекта. Нельзя усреднять перцентили разных окон или считать отличие между разными полями эффектом исправления.

При закрытии дополнительных видов меняется ширина главного canvas. Open/closed сопоставляется как целое состояние UI, с сохранением геометрии, а не как изолированная оценка скрытого view. Canvas и callback IDs локальны iframe. После 512 canvas identities используется ID 0, поэтому рост ID, число групп и ID 0 не являются измерением живых ресурсов или утечки. Отдельный независимый разбор лежит в `reviewer-s6-passive-study.json`.

## Происхождение baseline HTML

Metadata raw фиксирует HTTP response до вставки probe: SHA-256 `b16f69f337957149bb20305a8daac0040bbeafc569e73101cbb9c2157825e28f`, 11 528 657 bytes. Это иной момент измерения, чем disk/Git HTML.

Соседний `../s6-code-cost/baseline-provenance.json` восстанавливает этот response побайтно: baseline commit `2e16bcdfb4271b42759a0fe4a7bb07d0d851ec16`, исходный `main.html` SHA `c3dbda50ea6df21faacf228d7ebeba952773bb29ddbf86d2f14191478d41358b`, 11 527 445 bytes; перед `</body>` добавлены 1 212 bytes наблюдённого live-server script. Application payload неизменён. Анализатор сохраняет HTTP hash как исходное значение и не подменяет его disk hash.

Probe SHA-256 во всех baseline и24 окна candidate: `d0c2417b7b3ca28fbb98a8a61253530140c86a958b2f1cde8c1d046d97af9eef`. Использован одинаковый config. HTTP/disk/payload/source provenance candidate сохранена в `candidate-provenance.json`: sourceDigest f583ea60… → 52a1d491… изменился только из-за QA, runtime inputs и actual HTML остались прежними. Повторить проверку текущего checkout без сборки и изменения продукта:

```sh
python -B docs/execution/issue5-cloud/s6-browser/verify_candidate_provenance.py
```

Команда читает canonical manifest и четыре HTML, восстанавливает HTTP response из точного live-server suffix и записывает provenance snapshots только внутри этой папки. Финальный commit/CI/main/publication binding выполняет контроллер отдельно.
