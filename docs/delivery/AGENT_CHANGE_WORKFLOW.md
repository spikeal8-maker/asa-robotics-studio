# От изменения Studio до проверенной поставки

Этот маршрут не хранит активную задачу или её SHA. Источник состояния —
[`../execution/current.yaml`](../execution/current.yaml).

## Вход и реализация

Прочитать root AGENTS, выполнить один `agent:preflight --check`, восстановить
remote snapshot и классифицировать dirty files. Известный сохранённый diff
продолжать в уже порученном срезе; неизвестные изменения не перезаписывать.
По контекстной карте выбрать один focused gate, воспроизвести дефект, внести
исправление и проверить поведение. Продуктовые изменения ограничены срезом.

Для полного плана перед публикацией используется `agent:preflight --verify-plan`
с `--diff-base` известного предка и отдельным `--planned-path` для каждого файла.
`PLAN_VALID` подтверждает только состав diff. Это не разрешение продолжить
заблокированную задачу, не release gate и не deployment authorization.

## Канонические проверки

| Команда | Реальный результат |
| --- | --- |
| `npm run gate:governance` | policy/state/provenance, recovery/logging regressions; remote comparison при credentials |
| `npm run gate:code` | whitespace, JS syntax, build, source↔HTML binding, автономность и одинаковые HTML |
| `npm run gate:simulation` | все исполнимые тесты npm test, C++ и EGL/GLES |
| `npm run gate:repository` | все три gate и SHA-свежесть обязательных отчётов |
| `npm run gate:evidence` | только проверка сохранённых evidence относительно текущих исходников |

Gates определены в `gates.json`, а CI вызывает ровно тот же entrypoint. Нет
второго урезанного CI-списка тестов. Любая ошибка шага останавливает gate;
одновременно изменившиеся входные исходники делают результат FAIL.

Каждый прогон сохраняет `result.json`, `source-manifest.json`, `events.jsonl`
и `output.log` в `.openai/.local/gates/`. Метаданные содержат начало/конец,
exit codes, длительности, число UTF-8 bytes stdout/stderr, HEAD, dirty flag,
source digest и cache=false. Не переносить credentials или env dump в журнал.
GitHub Actions сохраняет evidence и при неудаче. Скачивание npm-зависимостей
может использовать кеш; тестовые результаты никогда не берутся из кеша.

Source digest охватывает src, исходные assets, тестовый код/fixtures, scripts,
package/lock/build, политику и gate/workflow definitions. Generated main/dist,
validation outputs, browser screenshots, current execution state и runtime
logs исключены во избежание самоссылочного SHA. Состояние дополнительно
идентифицируется отдельным stateSha256. Упаковщик отдельно проверяет HTML и
отчёты из точного чистого commit. Разные истории Sites и GitHub сравниваются
по этому общему набору входов.

`assets/validation/standalone-v17.json` связывает полный source manifest с SHA-256
HTML и распакованного payload. Упаковщик проверяет эту связь и все обязательные
отчёты из `gates.json`, включая governance. CI дополнительно сравнивает только что
собранный `main.html` с файлом в текущем commit: успешная пересборка не маскирует
устаревший автономный файл в репозитории.

## Финальный кандидат

1. Закончить срезы и прекратить параллельные записи в исходники.
2. Актуализировать требования и current.yaml правдивым состоянием кандидата.
3. Выполнить `npm run gate:repository`. Если исходники изменились, повторять
   затронутые gates по конкретному риску; release использует согласованный срез.
4. Проверить браузером финальный build: широкий и узкий viewport, сохранение,
   программирование, поле/камера, манипулятор и результаты изменённых сценариев.
5. Получить независимый read-only review. Исправленный после review код снова
   проходит затронутые проверки и повторный review.
6. Проверить `git diff --check`, полный status и точный staged diff. Сформировать
   один осмысленный commit; исходные CAD и backups не удалять.
7. Повторно получить source remote и GitHub mirror HEAD, проверить пересечения.
   Не переписывать опубликованную историю. Синхронизировать точные blobs.
8. Дождаться GitHub Actions именно конечного GitHub SHA. Старый, отменённый
   или относящийся к другой ревизии run не заменяет этот результат.
9. Публиковать согласованный existing Site и архивировать тот же проверенный
   source commit. main.html и три копии dist должны быть одинаковы; временные
   `__qa-*` удаляются обычной итоговой сборкой до публикации.

## Отдельные уровни готовности

`edited → tested locally → committed → pushed → CI success → deployed → owner accepted`

У каждого уровня своё доказательство. Source commit, GitHub mirror commit,
общий content digest и deployment ID записываются отдельно. Статус workflow
изнутри текущего run ещё неизвестен: итог определяется GitHub после завершения.
Нельзя автоматически объявлять owner acceptance.

PostgreSQL/RLS, Docker и ASA Lab updater здесь неприменимы. Перенос Studio в
ASA Lab — отдельное включение в действующие contracts, host lifecycle и gate
основного репозитория. Эта поставка не обновляет и не восстанавливает его БД.

При сбое сначала классифицировать причину A/B/C/D/E из AGENTS. Ограниченный
repair не превращается в разрешение исправлять соседние модули. Контроллер
продолжает порученную программу отдельными срезами после проверок.
