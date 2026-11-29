# Изменения ASA Robotics Studio

Постоянные правила: [AGENTS.md](AGENTS.md). Активное состояние находится только
в [docs/execution/current.yaml](docs/execution/current.yaml). Начните с
[START_HERE_FOR_AI.md](START_HERE_FOR_AI.md) и
`npm run agent:preflight -- --scope studio --check`.

Карта модулей и focused checks доступна через `npm run agent:context -- --scope
programming` (также field, physics, render, governance, integration) либо
`--path` точного файла. Итоговый обязательный entrypoint —
`npm run gate:repository`: тот же процесс выполняет GitHub Actions.
Полный QA требует Node 24, Python 3.12, `requirements-qa.txt`, g++, EGL/GLES
и Mesa software renderer. `npm ci` устанавливает точные JS-зависимости.

Каждый gate сохраняет `.openai/.local/gates/` с JSONL событиями, полным журналом,
SHA входов и результатом; CI сохраняет artifacts и при ошибке. Браузерный
journey и независимое review выполняются отдельно на итоговом HTML. Следуйте
[маршруту выпуска](docs/delivery/AGENT_CHANGE_WORKFLOW.md), который различает
Sites source и GitHub mirror, push, CI, публикацию и принятие владельцем.

1. Прочитайте [AGENTS.md](AGENTS.md), проверьте рабочий каталог и HEAD.
2. Установите зафиксированные зависимости `npm ci`. Работайте в `src/`;
   `assets/` содержит модели, исходники заимствований и изготовительные файлы.
3. Воспроизведите проблему и внесите ограниченное изменение. Для новых полей,
   настроек и программ проверьте сохранение, повторное открытие и предыдущий формат.
4. Запустите затронутые проверки, затем `npm run build` и `npm test`.
5. Проверьте фактическую компоновку на широком и узком экранах. Не заменяйте
   измеренный viewport уменьшением масштаба скриншота. Уточните ограничения
   проверки: iframe не равен физическому сенсорному телефону.
6. Обновите документацию поведения и проверок. Запишите точные SHA источников
   и зависимости. Невыполненный тест обозначьте как невыполненный.
7. Выпустите один commit с кодом, ресурсами, отчётами и автономным `main.html`.
   Не отправляйте `node_modules`, временные QA-страницы, учётные данные или
   персональные проекты пользователей.

## Основные модули

| Задача | Исходник |
| --- | --- |
| Документ и действия интерфейса | `src/main.js` |
| Поля, импорт и сохранение | `src/field-catalog-v9.js`, `src/field-library-v12.js` |
| Зоны, подписи, траектория | `src/field-zones-v17.js`, `src/field-feedback-v12.js` |
| Камера и сцена | `src/field-camera-v17.js`, `src/scene.js` |
| Привод и контакты | `src/drive-model-v17.js`, `src/physics.js` |
| Манипуляторы | `src/manipulator-v15.js`, `src/manipulator-physics-v16.js` |
| Scratch, текст, справочник | `src/program-editor-v14.js`, `src/scratch-workspace-v15.js`, `src/program-code-reference-v17.js` |
| Ученический перенос | `src/program-student-policy-v17.js` |
| Исполнение программы | `src/program-runtime-v14.js` |
| Визуальный LOD и CPU-рендер | `src/render-detail-v15.js`, `src/canvas-renderer.js`, `src/model-edges.js` |

Номер в имени модуля — его историческая точка появления, а не требование
копировать файл при каждом выпуске. Новые общие функции следует извлекать в
отдельный модуль по ответственности, не дублировать прошлые реализации.
