# Legacy v17 QA repair

## Причина и ограничение

Точный repository gate `2026-12-02T11-02-24-304Z-repository-17` остановился на трёх проверках `qa/editor-recovery-v17.test.mjs`. Продукт не изменён. Классификация B: тестовое окружение извлекало обновлённый `mergePatch`, но не его новую настоящую зависимость `updateProjectDirtyV25`.

Две проверки показывали ReferenceError напрямую. В третьей редактор перехватывал то же исключение при передаче текста хосту, сохранял отклонённый буфер и блокировал следующий Play через flush. Поэтому clock оставался 0. Одно добавление извлечённого helper без изменения fixture или assertions даёт 20/20 PASS (`helper-only.log`); независимый рецензент повторил три прежде падавших сценария с прежними fixture. Power-off дефект здесь не подтверждён.

До правки отдельный тест воспроизвёл 17 PASS / 3 FAIL (`before.log`). Финальный harness исполняет настоящие `normalizeRobot`, `compactRobot`, `projectData`, `markDirty`, `updateProjectDirtyV25` и `createSavedProjectGuardV25`. Сборка использует реальные catalog/mechanics/compatibility функции; подключены все пять проводных флагов и оба выключателя явно. Сохранены все 20 старых сценариев и прежние ожидания. Добавлено подтверждение, что принятие текста делает проект изменённым, сохраняя прежний durable baseline. UI render/notification и checkpoint остаются прежними наблюдаемыми границами этого теста, не браузерной приёмкой.

Отдельные power-off/разорванные соединения в `qa/power-v25.test.mjs` не менялись. Этот repair не приписывает себе новый прогон power suite.

## Проверки

```bash
node --test qa/editor-recovery-v17.test.mjs
npm run test:v17
```

Финальный focused run: 20/20 PASS. Штатный v17 command: 123/123 node tests PASS, затем текущий `qa/render-benchmark-v17.mjs` PASS и `qa/collect-field-v17.mjs` — 124/0 (включает render benchmark). Прогон выполнен один раз после финального harness fix. Его CPU render benchmark не является измерением браузерной GPU-производительности; для S6 используются отдельные receipts.

Привязки 21 файла в штатном `assets/validation/editor-recovery-v17.json` соответствуют текущим файлам. Полный repository gate, точный итоговый commit/CI и выпуск этот профильный прогон не заменяет.

## Сохранность и S7

SHA-256 `src/main.js`: `dbd4d30395fd49fe58a5df457a80f66e35870b20945f9877dafc86ce0e664d1d`.
SHA-256 `main.html`: `8ad907cf54970f3a51bf614c8d6766543c04a78525c4066841230bbbf023ef72`.
Все 184 сохранённые в before-manifest продуктовые файлы, включая четыре HTML, побайтно прежние. Сборка не запускалась. QA/document edits изменяют будущий source digest; исторический `f583ea…` относится к предыдущему точному build/gate, не переназначается текущим исходникам.

По поручению контроллера обновлён только один sourceResources entry `qa/editor-recovery-v17.test.mjs` в S7 JSON и один поясняющий абзац с его hash в Markdown. Все 245 source SHA совпадают; каталог, ресурсы, контрольные сцены и final acceptance поля сохранены. Независимое metadata-only review PASS. Итоговые commit/sourceDigest/build/CI остаются null, все 19 final UI statuses PENDING; owner acceptance NOT_RUN.

## Ревью и продолжение

Независимый `/root/reviewer` read-only review QA и S7 привязки — PASS. Исходники продукта, Git refs и публикация этим срезом не изменялись. Контроллер выполняет итоговый repository gate и точный CI после включения QA fix; допускается byte-equality привязка текущих UI HTML к новому source manifest без изменения исторических receipts.
