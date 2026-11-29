# Вход coding-агента в ASA Robotics Studio

Это постоянный порядок работы. Активная задача, status, checkpoint и Git/CI
записи читаются только из [docs/execution/current.yaml](docs/execution/current.yaml).
Файл использует JSON-совместимое подмножество YAML: обычный JSON с явными типами,
без tags/aliases и дополнительной зависимости в аварийном recovery.

## 1. Один вход

Прочитайте [AGENTS.md](AGENTS.md), затем выполните:

```bash
npm run agent:preflight -- --scope studio --check
```

Для известного пути:

```bash
npm run agent:preflight -- --path src/program-runtime-v14.js --check --planned-path src/program-runtime-v14.js
```

Preflight показывает task, HEAD, branch, divergence, dirty paths, свежий
origin/main, применимые blockers, точный контекст и remote governance при
доступном GH_TOKEN. Он не меняет файлы, refs, ветку или процессы.

`SAFE_TO_START` разрешает только выбранный ограниченный срез. При
`RECOVERY_REQUIRED` сначала сохраните и классифицируйте существующую работу.
Не выполняйте автоматически прерванную команду. Наличие старых изменений
само по себе не требует их удаления: контроллер может продолжить известный
сохранённый срез в рамках поручения владельца.

## 2. Диагностика без изменения состояния

```bash
npm run agent:context -- --scope programming
npm run agent:recover -- --scope studio --check
npm run control-plane:check
```

`--offline` у recovery/preflight выдаёт диагностический snapshot с remote
`NOT_RUN`; он не выдаёт `SAFE_TO_START`. Для Sites credential используется
официальный helper. Его очищенный ответ можно передать как `--remote-receipt`
вместе с `--receipt-sha256`, записанным контроллером из реального результата.
Receipt хранится в `.openai/.local/`, не содержит токенов и действует один час.
Это явно маркируемое внешнее наблюдение, а не сетевой запрос recovery-скрипта.

Sites source и GitHub mirror имеют независимые истории. Не пытайтесь сделать
fast-forward из одного в другой. Сравнивайте содержимое и source manifest,
а remote CI проверяйте на фактическом GitHub commit.

## 3. Проверка и завершение

Сначала focused gate из контекста. Для готового кандидата:

```bash
npm run gate:repository
```

После проверки выполняются browser journey и независимое review. Полный
маршрут: [docs/delivery/AGENT_CHANGE_WORKFLOW.md](docs/delivery/AGENT_CHANGE_WORKFLOW.md).
Не добавляйте current task или её SHA в этот файл. Не считайте лог предыдущего
HEAD доказательством нового результата. Остановка исполнителя с готовым срезом
не завершает явно порученную многосрезовую программу контроллера.
