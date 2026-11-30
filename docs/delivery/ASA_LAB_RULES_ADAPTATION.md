# Перенос инженерных правил ASA Lab

## Источник и сохранность

Исходная ревизия и побайтовые доказательства перечислены в
[`../../assets/asa-lab-v17/governance/provenance.json`](../../assets/asa-lab-v17/governance/provenance.json).
Сохранены root AGENTS, START_HERE_FOR_AI, AGENT_CHANGE_WORKFLOW,
GITHUB_FIRST_DEVELOPMENT_PROTOCOL, recovery и governance runners, основной
CI workflow, package.json и лицензионные уведомления. Git blob SHA проверен
наряду с SHA-256. Суффикс `.txt` сохраняет исходные байты и исключает случайное
применение snapshot AGENTS как локальных инструкций.

Активный current.yaml ASA Lab не копировался: он описывает другую программу,
репозиторий и установки. Единственный источник состояния Studio —
[`../execution/current.yaml`](../execution/current.yaml).

## Матрица применимости

| Требование ASA Lab | Исполнение в Studio | Граница |
| --- | --- | --- |
| direct_main, bounded slices, controller/author/reviewer | root AGENTS; current.yaml; точное распределение файлов | STOP исполнителя не завершает программу контроллера |
| crash recovery из фактического Git/CI | agent:recover и agent:preflight; read-only; dirty/remote/blockers; hash-bound helper receipt | без remote только NOT_RUN/RECOVERY_REQUIRED |
| единое состояние | current.yaml валидируется; политика хранит только правила | импорт upstream state запрещён |
| scoped context / surface map | agent:context, surfaces.json: paths, invariants, executable tests | неизвестный path требует карты, не догадки |
| один gate локально, CI и owner run | gates.json + run-gate.mjs; workflow запускает gate:repository | нет фиктивных pnpm/Nx/typecheck команд |
| exact-SHA evidence и отсутствие cache PASS | HEAD + общий source SHA-256 manifest + stale-report check | Sites/GitHub — разные истории, общий content digest |
| stdout/stderr, шаги, длительность и восстановление | JSONL events, output.log, result.json; upload-artifact even on failure | серверный collect_logs.py не притворяется работающим в HTML |
| remote comparison gates.last_known | GH_TOKEN checks actual run SHA/conclusion; CI fail без токена | local-only governance честно маркирует remote NOT_RUN |
| governance/code/data/repository | governance + JS/build + simulation/C++/EGL + evidence | PostgreSQL/RLS относится только к будущему host gate |
| физическая и визуальная корректность | SI, fixed step, no fake electrical solves, LOD separated from mechanics | реальные моторы/телефон требуют своих испытаний |
| защищённые SVG, CAD, backups | root policy; upstream license/notice сохранены | пользовательский SVG остаётся недоверенным |
| GitHub push ≠ deployment ≠ acceptance | delivery route и current.delivery | только владелец принимает видимый результат |
| единая ASA установка и portable deployment | host integration contract без серверных мутаций | Studio stage не имеет БД/Compose/ролей сервера |

## Профильные контракты и границы интеграции

[Аудит профильной совместимости](../asa-lab-integration-audit-v18.md)
связывает проверенные исходники с Electronics/Robotics, Project Core, identity
и observability ASA Lab. Его таблица разделяет самостоятельную реализацию,
будущий контракт и отсутствующее подключение.

| Требование | Применение в Studio | Доказательство перед включением в ASA Lab |
| --- | --- | --- |
| Авторский документ отдельно от опыта | Не сохранять runtime-позы вместо начальной сцены | Run/Pause/Stop/error/completion, Undo/Redo и повторное открытие |
| Один электрический тракт и время | Честно обозначать фиксированный standalone-адаптер | Canonical solver/runtime/Worker, committed observations и timed inputs |
| Host persistence и права | Не выдавать localStorage за серверное сохранение | Project Core CAS/idempotency, точная ревизия, principal/project isolation |
| Lifecycle приложения | Отдельный dispose сцены не равен размонтированию Studio | Повторные mount/unmount без старых RAF/listeners/audio/Worker |
| Host observability | Локальный JSON и CI artifacts имеют отдельное назначение | Безопасный конверт, correlation, ограниченная доставка, правдивый partial status |

Наличие документа или интерфейса адаптера не означает выполненное подключение.
Приёмка интеграции использует основной маршрут и настоящие Web/API/PostgreSQL
основного проекта; standalone gate этого результата не подтверждает.

## ADR-STUDIO-PREVIEW-001 — управляемый preview

**Статус:** применимо к автономному Studio на платформе Sites.

**Причина:** root ASA Lab port policy регулирует постоянную установку ASA и её
Compose stack. Studio сейчас поставляется автономным HTML. Его browser preview
предоставляет обязательный managed Sites daemon. Платформа может использовать
временный loopback 4173 и relay 3000; это не перенос ASA server на запрещённый
порт и не второй постоянный Compose project.

**Решение:** запускать только поддерживаемый managed preview для этой среды,
не создавать самодельный сервер, новый постоянный endpoint или отдельную ASA
установку. Не прошивать адрес preview в product code. При включении в ASA Lab
использовать его существующий origin, lifecycle, assets path и портовый контракт.

**Проверка применимости:** deployment чувствительная работа в основном ASA Lab
повторно читает актуальные root/nested AGENTS и portable deployment contract.
Это исключение не разрешает изменять их значения или отключать browser security.

## Разделение журналов

Development gate logs — локальные временные файлы и GitHub CI artifacts с SHA.
Runtime diagnostics автономного приложения — отдельный продуктовый адаптер;
данный срез не переносит серверный сборщик, PostgreSQL log storage или admin API.
При интеграции host observability получает ограниченные структурированные
события, единицы/время и correlation ID, без текста ученических программ,
credentials и персональных данных. Успех CI не удостоверяет такую интеграцию.
