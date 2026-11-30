# ASA Robotics Studio → ASA Lab: аудит готовности к интеграции

Дата аудита: **30 ноября 2026 года, Москва**.

Это датированное свидетельство о проверенной исходной версии и критериях
интеграции. Активные задачи, назначенные исполнители, результаты последующих
исправлений и поставки находятся только в [execution state](execution/current.yaml).
Документ не объявляет выполненной интеграцию и не заменяет итоговый gate или review.

## 1. Проверенная база и границы

| Источник | Зафиксированная ревизия |
| --- | --- |
| ASA Lab, актуальный `main` на момент чтения | [`c63d19de69e63bcc9cb51e64ea35f3cabe600679`](https://github.com/spikeal8-maker/asa-lab/commit/c63d19de69e63bcc9cb51e64ea35f3cabe600679) |
| Studio, GitHub `main`, исходная v17 | [`526fe5e5635f41348fe4286f6940dac235f1b008`](https://github.com/spikeal8-maker/asa-robotics-studio/commit/526fe5e5635f41348fe4286f6940dac235f1b008) |
| Studio, сохранённый Sites source, исходная v17 | `f6b124979de366de33a621e0a98c944f999e115c` |

Проверены исходники Studio, корневые и профильные контракты ASA Lab, документ,
provider и сохранение существующего модуля robotics. Проверка ASA Lab выполнена
только чтением. Его код, рабочая база, серверы, origin и порты не изменялись.

Последний переданный журнал описывает дополнительные работы v18, но на момент
восстановления их исходники не были обнаружены в двух удалённых репозиториях.
Восстановление этих требований ведётся отдельными срезами. Прежние слова о
проверках v18 не считаются доказательствами для восстанавливаемого кандидата.
Все оценки реализации в этом документе относятся к указанной **baseline v17**.

**Вывод:** Studio имеет работающую основу самостоятельного учебного симулятора
и перенесённый процесс разработки. Готовности к непосредственному включению в
основной ASA Lab пока нет. Объявление интерфейсов адаптеров и перенос текстов
правил не заменяют их подключения к реальным сервисам хоста.

## 2. Источники обязательных профильных требований

Ссылки ниже закреплены на проверенном SHA ASA Lab. Перед реализацией внутри
основного репозитория нужно повторно прочитать актуальные документы по его
`agent:preflight`/`agent:context`, включая вложенные инструкции выбранного пути.

| Источник ASA Lab | Что применяется к переносу Studio |
| --- | --- |
| [AGENTS.md](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/AGENTS.md) | Состояние отдельно от политики; bounded implementation/review; происхождение входящего вклада; exact-SHA evidence; отдельные CI, deployment и owner acceptance; защищённые данные. |
| [Electronics Web AGENTS](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/apps/web/src/electronics/AGENTS.md), [START_HERE](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/docs/product/electronics/START_HERE.md) | UI показывает истину движка; тяжёлый расчёт остаётся за Worker; нет молчаливого синхронного fallback; runtime-controls не становятся persisted edits; persistence относится к высокому риску. |
| [Arduino/peripherals card](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/docs/product/electronics/components/arduino-peripherals.yaml) | Общий Arduino runtime и scheduler; capability matrix; unsupported API отклоняется до частичного исполнения; датчики используют canonical time и timed inputs. |
| [UI/assets/persistence card](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/docs/product/electronics/components/ui-assets-persistence.yaml) | Штатные редакторы, каталог и история; commit ожидающей правки программы; сохранность owner-assets; локальный расчёт предшествует autosave; одни электрические данные. |
| [Robotics README](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/docs/product/robotics/README.md), [FIELD_CORE_START](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/docs/product/robotics/FIELD_CORE_START.md) | Общее электрическое ядро, программа, каталог, Worker и время; исходная сцена отдельно от движения. Новый простой режим профиля 1.2 использует настоящую рассчитываемую схему того же робота. |
| [Portal integration plan](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/docs/product/robotics/PORTAL_INTEGRATION_PLAN.md) | Whole-document Project Core, права, CAS/idempotency, основной маршрут, повторное открытие без локального draft, неизменяемая публикация, двухсессионная проверка Web/API/PostgreSQL. |
| [Identity contract](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/docs/agent/contracts/identity.yaml) | Полномочия проверяет сервер; UI mode и клиентские ID не дают прав. Account/StudentSeat, assignment и project scope не смешиваются; поздний ответ старого контекста не подменяет новый. |
| [Observability contract](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/docs/agent/contracts/observability.yaml), [Admin logs](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/docs/deployment/ADMIN_LOGS.md), [Observability README](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/packages/observability/README.md) | Структурированные безопасные события, ограниченная доставка, correlation, правдивый статус неполного сбора; исключение кода, проектов, секретов и детских персональных данных. |

В `assets/asa-lab-v17/governance/provenance.json` сохранены root/delivery/CI
источники. Этот provenance не является реестром уже реализованных профильных
интеграций: например, наличие root AGENTS не доказывает выполнение Project Core
или непрерывный сбор runtime-журналов.

## 3. Матрица фактической готовности baseline v17

Обозначения: **реализовано** — обнаружен исполняемый механизм; **частично** —
есть самостоятельный механизм с указанной границей; **контракт** — существует
описание будущего поведения, но нет подключения; **отсутствует** — необходимый
путь в проверенной Studio не обнаружен. Эти оценки не означают новый PASS всех
прежних тестов и не являются owner acceptance.

| Область | Состояние | Доказательство в Studio | Граница перед интеграцией |
| --- | --- | --- | --- |
| Процесс разработки | Реализовано | `AGENTS.md`, `scripts/agent-preflight.mjs`, `scripts/agent-recover.mjs`, `scripts/run-gate.mjs`, `docs/delivery/gates.json`, `.github/workflows/studio-gates.yml` | Повторно применить актуальный контекст целевого репозитория; не переносить туда второе execution state. |
| Происхождение заимствований | Реализовано | `assets/asa-lab-v17/governance/provenance.json`, `assets/asa-lab-v17/text-runtime/provenance.json` | Новые заимствования отдельно фиксируют SHA, путь, blob, лицензию и адаптацию; существующий manifest их автоматически не разрешает. |
| Выполнение выбранного текста | Реализовано в учебном поднаборе | `src/program-source-compiler-v17.js`, `src/program-source-runtime-v17.js`, `src/asa-runtime-v17/`, `docs/text-runtime-v17.md` | Это ограниченный интерпретатор и перевод Python; не полный C++/CPython, AVR или электрический solver. Текстовые проверки не доказывают host-интеграцию. |
| Общее электрическое ядро | Отсутствует в standalone-пути | `src/program-source-runtime-v17.js` самостоятельно формирует input voltages и `gpioDrive`; `src/drive-model-v17.js` рассчитывает учебный отклик моторов | Перейти на canonical electronics API, model registry, scheduler, committed observations и timed inputs. Не сохранять параллельную электрическую истину. |
| Простое управление | Частично | `_asaMotor`, `_asaWheels`, `_asaStop` непосредственно меняют целевые доли моторов в `src/program-source-runtime-v17.js` | Для профиля ASA 1.2 простой режим открывает готовую настоящую схему; простота UI не отменяет её расчёт. |
| Датчики и проводка | Частично | `readProgramPinV17` в `src/program-runtime-v14.js`, `observations`/`inputReader` в `src/program-source-runtime-v17.js`, `src/electronics-view-v14.js` | Согласовать физические component IDs, питания, AO/DO, Servo и Trig/Echo с моделями ASA. Нарисованная схема и виртуальные булевы соединения не являются `ElectronicsEngineDocument`. |
| Схема документа | Контракт | `projectData`/`validateProject` в `src/main.js`; будущие границы в `docs/asa-lab-integration-v17.md` | Studio JSON `format/version` напрямую не проходит shared robotics parser ASA `schemaVersion/circuit/world`; нужен проверяемый конвертер или явное расширение версии. |
| Project Core и права | Отсутствует | `saveProject` в `src/main.js` пишет один `localStorage`-ключ; нет account/project-scoped API и CAS | Использовать существующий `useRoboticsProject` и Project Core; не заменять серверное подтверждение локальным сохранением. |
| Авторская сцена отдельно от опыта | Частично, найден дефект | `baselineObjects`, `projectData`, `compactRobot`, `pause`, `stop` в `src/main.js` | Исправить сохранение во всех фазах опыта и подтвердить прежнюю сцену после повторного открытия; см. §4. |
| Физическое время и Worker | Частично | `FIXED_DT` и accumulator в `src/physics.js`; fixed-horizon stepping в `src/program-source-runtime-v17.js`; глобальный RAF в `src/main.js` | Фиксированный шаг не доказывает общий canonical clock. Штатный host Worker и протокол команд/снимков ещё не подключены. |
| Lifecycle графики | Частично | `createView().dispose()` в `src/scene.js`, `createProgramV14().dispose()` в `src/program-editor-v14.js` освобождают свои ресурсы | У всего приложения нет host mount/unmount: `src/main.js` сам устанавливает глобальные listeners, `window.ASAStudio` и бесконечный RAF. |
| Журналы разработки | Реализовано | `scripts/run-gate.mjs`: output log, JSONL, result, manifest, длительности, exit codes | CI artifact доказывает прогон разработки, не сбор событий установленной ASA Lab. |
| Runtime-диагностика | Частично | `src/studio-diagnostics-v17.js`: ограниченное локальное кольцо, закрытые категории, безопасная JSON-выгрузка | Нет принимающего host adapter, event/request correlation и bounded delivery в общую диагностику ASA. |
| Публикации и общий viewer | Отсутствует | Самостоятельная HTML-поставка и локальный экспорт Studio | Нужны Project Core immutable version, строгий публичный artifact, проверка private/revoked доступа и отсутствие приватного кода в viewer. |
| Сквозные host-проверки | Отсутствует | `docs/delivery/gates.json` прямо относит PostgreSQL/RLS/Docker к отдельной будущей приёмке | Standalone gate не закрывает основной App/ModuleEditorHost, API, RLS и проверку двух аккаунтов. |

### Почему одинаковые названия методов недостаточны

В ASA Lab `contexts/robotics/domain/document.ts` принимает shared document с
`circuit` и `world`, проверяет электрическую схему и версию физического профиля,
сбрасывает runtime `running`. `contexts/robotics/module.ts` уже регистрирует
модуль `robotics` версии `0.3.0`, provider, preview и replacement validation
через `ELECTRONICS_MODULE`. Их нельзя заменить внешне похожим объектом Studio
без реальной проверки формата и обратной совместимости.

В ASA Lab `apps/web/src/robotics/use-robotics-project.ts` сохраняет точную
отправленную ревизию, удерживает lost-ack attempt для idempotent retry, изолирует
локальную recovery-копию по project/principal, не стирает новые правки поздним
ответом, останавливает autosave при конфликте и flush-ит программу до Save.
Глобальный `localStorage` Studio этих гарантий не предоставляет.

В Studio `advanceArduinoRuntime()` использует зафиксированную копию ядра и
профиль `legacy-ms-v1`; `_asaWheels` и `gpioDrive()` передают целевые доли
приводов напрямую. `observations()` читает расстояние из `state.sim.distance`
и при недоступности использует значение `999` см. Это контракт автономного
адаптера; он не доказывает canonical Trig/Echo/no-echo поведение ASA Lab.
`src/drive-model-v17.js` отдельно и правильно называет свою модель учебной,
без электрического solver, разряда батареи и нагрева.

## 4. Дефекты, обнаруженные в проверенной базе

### Сохранение исходной расстановки после паузы

В baseline `projectData()` выбирает `baselineObjects` только когда
`state.sim.running === true`; при паузе выбирается уже изменённый
`state.objects`. Фактическая функция сериализации проверена отдельно с
исходной координатой кубика `(0, 0)` и runtime-координатой `(2, 3)`:

| Состояние | Что сериализовано |
| --- | --- |
| Running | Исходные `(0, 0)` |
| Paused (`running=false`, `paused=true`) | Runtime `(2, 3)` |

Это воспроизведение логики сохранения, не новый браузерный тест. Требование
разделять исходную сцену и результат опыта нарушается при сценарии
«Запуск → Пауза → Сохранить». Дефект передан отдельному исполнителю ремонта.
Простого условия `running || paused` недостаточно для всего контракта:
`stop()` снимает `paused`, не возвращая автоматически исходные координаты.
Нужно проверить также Stop, завершение программы, финиш и ошибку исполнения.

`compactRobot()` дополнительно сериализует текущий `robot.manipulator`, хотя
начальная конфигурация хранится в `sim.armStartPose`. Это найденный кодовым
анализом риск, переданный тому же исполнителю; здесь он не помечается как
отдельно воспроизведённый или исправленный.

### Сохранение в русской раскладке

В baseline `src/project-shortcuts-v17.js` проверяет символ `s`, без физической
клавиши `KeyS`. Поэтому Ctrl/Cmd с той же клавишей в русской раскладке не
распознаётся. Дефект передан срезу редактора. Данный аудит не утверждает PASS
исправления: требуется проверка события с `key="ы"`, `code="KeyS"`, фиксация
незавершённой правки и восстановление сохранённого текста.

Результаты этих ремонтов должны быть привязаны к фактическому итоговому
кандидату и отдельному независимому review, а не к этому baseline-аудиту.

## 5. Приёмка будущих интеграционных границ

Это критерии проверки, а не объявление следующих задач активными.

| Граница | Необходимое поведенческое доказательство |
| --- | --- |
| Документ | Legacy Studio и ASA проекты читаются без потери программы, схемы, начальной сцены и конструкции; round-trip сохраняет смысл; future-version/downgrade отклоняются; неполная, но редактируемая схема может сохраняться, а Run валидируется отдельно. |
| Источник и runtime | Save во время Run, Pause, Stop, ошибки, завершения и финиша сохраняет авторские положения; Undo/Redo и повторное открытие возвращают ту же сцену; runtime-снимки не создают незапрошенную ревизию. |
| Сохранение | Flush последнего текста/блока; lost-ack idempotent retry; новые правки во время запроса; 409 conflict; отказ 401/403; offline recovery; старый ответ после смены аккаунта/проекта; новая сессия без local draft получает серверную работу. |
| Приводы и датчики | Блоки/C++/Python и простое/расширенное представления используют один согласованный электрический тракт; неподключённое питание, земля, AO/DO, Servo, no-echo и unsupported topology дают подтверждённые состояния. Unsupported API отклоняется до движения. |
| Время | Пауза, resume, reset, разные render cadence и задержки хоста не создают второй источник времени; Worker cancellation/generation не допускают устаревшего результата. Нет тяжёлого синхронного fallback в UI. |
| Lifecycle | Повторные mount/unmount, смена проекта и скрытие вида освобождают RAF, listeners, timers, observers, audio, graphics и Worker; не остаются старые команды или callbacks; resize не пересоздаёт программу и её историю. |
| Права и публикация | Сервер разрешает действия по настоящему actor/resource scope; StudentSeat не приобретает права Account; публичный immutable artifact не содержит private source, Blockly, bindings или authorization metadata; hide/revoke работает у второго пользователя. |
| Журналы | Только разрешённые технические поля; случайный instanceId/eventId и связь с requestId там, где применима; bounded queue/retry/deduplication; нет source/project/secret/PII; недоступность сбора видна и не блокирует Save. |
| Поставка | Основной маршрут ASA Lab и production build проходят полный путь на одном SHA; source, CI, browser evidence, deployment и owner acceptance имеют раздельные доказательства. |

Существующие проверки целевого репозитория, которые нужно сохранить и
расширять по затронутому риску:

- `contexts/robotics/testing/document.spec.ts` и `module.spec.ts`;
- `apps/web/src/robotics/testing/robotics-project-host.spec.ts`;
- `tests/portal/robotics-projects-api.pg.spec.ts`;
- `tests/portal/robotics-publication.pg.spec.ts`;
- `e2e/robotics-projects.spec.ts`;
- штатные `gate:projects-publication` и `gate:projects-publication:browser`.

Host-проверка использует построенные Web/API и настоящую изолированную
PostgreSQL с именем `_test` и ограниченной runtime-role. Mock API, локальное
хранилище, просмотр отдельного dev-entry или успешная компиляция `.ino`
не закрывают этот критерий. Физическая плата и настоящий телефон требуют
собственных испытаний, если заявляется их поддержка.

## 6. Разделение журналов и безопасное встраивание

Development logs, локальная runtime-диагностика и журналы установленной ASA Lab
имеют разные назначения. В `src/studio-diagnostics-v17.js` реализован полезный
локальный механизм: ограниченный буфер, счётчик потерь, закрытые event/error
категории и исключение текста исключений/программ. Он ничего не отправляет.
JSON-скачивание этого буфера не доказывает подключение к серверному сборщику.

Host-adapter должен использовать существующий диагностический конверт ASA,
а не передавать произвольные сообщения или целый state. Клиентская metadata
недоверенная и не определяет права. Неизвестное/недоступное покрытие нельзя
обозначать здоровым. Отказ логирования не изменяет вход и сохранение проекта.

Прямой импорт `src/main.js` в портал сейчас запустит самостоятельное приложение
с глобальными DOM-селекторами, listeners и RAF. Наличие `dispose()` у отдельных
сцен не является полным lifecycle приложения. Нужен реальный владелец mount,
suspend и dispose со штатным host cleanup и проверкой повторного открытия.

## 7. Что этот аудит разрешает утверждать

Можно утверждать: процесс разработки ASA Lab перенесён в самостоятельную
Studio; есть ограниченное текстовое исполнение, локальные диагностические
механизмы и повторно используемые сценические модули; известны конкретные
границы будущего подключения и дефекты проверенной базы.

Нельзя утверждать по этому аудиту: Studio уже сохранена в Project Core,
полностью совместима с электрическим ядром ASA, использует его Worker/часы,
имеет серверную авторизацию или доставляет события в общую админку журналов.
Нет нового PASS host E2E, физической платы, телефона, принятия владельцем или
публикации v18. Эти результаты требуют отдельных фактических доказательств.
