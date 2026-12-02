# Existing Sites: подготовка финальной сверки и допуска

Это ограниченный read-only срез перед поставкой Studio Issues #3/#5. Он не меняет исходники продукта, Sites checkout, `current.yaml`, Git refs, аудиторию или публикацию. Подготовленные документы сохраняет контролёр вместе с итоговыми доказательствами. Эта записка не снимает действующий `sites-source-unavailable`.

## Проверенное состояние

| Объект | Наблюдение |
| --- | --- |
| Existing Site | `appgprj_6b0aed90b114819194190656ff1f8d00`, ASA Robotics Studio, active, прежний URL https://asa-robotics-studio-a28.spikeal8.chatgpt.site |
| Аудитория | `public`; revision политики 2, timestamp `2026-11-28T17:05:23.684484+00:00`; роль текущего пользователя owner. Изменений доступа не выполнялось. |
| Последняя сохранённая версия | Sites version 26, source commit `88f8e09387c47dcf3e53ecaa87979a5702029d2a`. Номер версии платформы не является номером продуктовой ревизии Studio. |
| Последняя публикация | `appgdep_6b0eda73bc4481919ee3c1b973df8edd`, succeeded; источник — указанная Sites version 26; updated `2026-12-01T14:32:30.349820+00:00`. |
| Existing source checkout | `/workspace/scratch/1433fe7b14d1/sites-source/.sites-checkout`; clean main, HEAD `88f8e09387c47dcf3e53ecaa87979a5702029d2a`; постоянных remotes нет. |
| Existing source manifest | 697 inputs, digest `3c6e981669948fd5e0b3ae1f11bf0454253df3b17085b5e7f7595f1d4d8f2585`. |
| Existing main.html | SHA-256 `d68587e5a75a4ee6978ae9c51209f1ca45d526c25b728e5d761eccb507d1b5d3`. Это прежняя сборка. |
| Наблюдённый Studio freeze | GitHub/checkout commit `5a9f22aebb917eceff6c454fc4ab648a164566bb`; 710 inputs, digest `522784856a801d849c6ed95d033961ab6e7f9f0f1dfc5f203c78af6f899a3af2`. |
| Наблюдённая итоговая сборка | main.html SHA-256 `8ad907cf54970f3a51bf614c8d6766543c04a78525c4066841230bbbf023ef72`; src/main.js SHA-256 `dbd4d30395fd49fe58a5df457a80f66e35870b20945f9877dafc86ce0e664d1d`. |
| Hosting identity | У обеих копий manifest SHA-256 `bea82942e355df055c8a68b6cf46ea5a3e0b6a1ec196186b0c75d3c603b5f087`, тот же project_id, static.directory=dist. |

Факты нативного Sites API сохранены в `connector-observation.json`; локальные HEAD и hashes — в `local-observation.json`. Они не заменяют новое чтение Git remote перед записью. Карточка проекта, source commit сохранённой версии и чистый локальный checkout могут совпадать, пока удалённая source-ветка уже продвинулась.

Контролёр сообщил об успешном получении свежего source credential в своей сессии. Ранее полученный только этим исполнителем 403 доставки credential — историческое ограничение его сессии, не нерешённый блокер всей программы. Секреты и bypass tokens в эти материалы не включены. Контролёр выполняет официальный helper opening и сохраняет фактический очищенный remote receipt.

## Read-only план на 5a9f22a

Сохранённый `plan-5a9f22a-readonly.json` содержит 1 252 переносимых tracked blobs и 332 отличающихся файла. Canonical source manifest рабочей копии совпал с pinned GitHub commit. Sites checkout был чистым. Единственная причина `readyForBlobSync=false` — известные незакоммиченные validation outputs, итоговые документы и UI fixtures контролёра, а также эта новая readiness-документация. Классификация точного наблюдённого списка сохранена отдельно. Generated dist не переносится.

SHA-256 плана: `9cf1b81a533e4e6514a20575104a4fb64bd675ead5025123f30e9a02db5d66c9`. Material checksum: `06d2ca89b6da945785bbfc3e60835c15574ee70dd36de34857232d305eb9c2cb`.

Выполненная команда:

```sh
python -B /workspace/scratch/1433fe7b14d1/sites-parity-candidate/blob-sync.py --plan --github-root /workspace/scratch/1433fe7b14d1/studio --sites-root /workspace/scratch/1433fe7b14d1/sites-source/.sites-checkout --github-sha 5a9f22aebb917eceff6c454fc4ab648a164566bb --sites-sha 88f8e09387c47dcf3e53ecaa87979a5702029d2a --out /workspace/scratch/1433fe7b14d1/sites-final-preparation/plan-5a9f22a-readonly.json
```

Этот конкретный план **не применяется**. После финального checkpoint контролёр строит новый план с фактическим финальным GitHub SHA и свежим Sites SHA; редактирование ready flag недопустимо. Выход plan/apply/verify должен находиться вне обоих репозиториев. Сохранённая копия плана в этой папке служит историческим evidence.

Скрипт `/workspace/scratch/1433fe7b14d1/sites-parity-candidate/blob-sync.py`, SHA-256 `6be691dc9b0ce196bba27fea5704236dc1de6acf71b4c1ebaba5029c589bf74c`, ранее прошёл 7 fixture tests и независимый scoped review. Он не запускался в apply mode на реальном checkout. Его `--plan` не читает remote и не выдаёт разрешение на release.

## Что должно совпасть после синхронизации

| Проверяемый набор | Условие |
| --- | --- |
| Canonical source manifest | Все пути и hashes `sourceManifest()`, затем общий digest, равны зафиксированному GitHub кандидату. Контракт берётся из действующего `scripts/workflow-lib.mjs`, SHA-256 `d9904577d6a0cbd3fd97136e019b3c6db71ba8e6ad147a4736eb786490a274e3`. |
| Все разрешённые tracked blobs | Точные Git blob/bytes SHA-256/размер/режим; переносится содержимое immutable Git objects, а не незакоммиченные рабочие файлы. Набор шире canonical digest: включает документы, current state, отчёты и screenshots. |
| main.html и payload | Sites build равен именно committed GitHub main.html; standalone report связывает source digest, HTML и распакованный payload. |
| Три dist HTML | `dist/index.html`, `dist/ASA-Robotics-Studio.html`, `dist/ASA-Robotics-Studio-v24.html` побайтно равны main.html. Их генерирует штатная сборка Sites. Посторонних `__qa-*` после build нет. |
| Required evidence | Полный актуальный список `docs/delivery/gates.json:requiredEvidence`; успешный исход и hashes всех источников соответствуют кандидату. |
| Current state и release receipts | Сверяются отдельно: `current.yaml` исключён из canonical source digest. Совпадение digest не подтверждает task/CI/deployment status. |
| Hosting и Git histories | Hosting manifest сохранён побайтно, project ID и audience прежние. Раздельные Git common dirs и самостоятельная Sites история; никакого переноса .git, merge/rebase историй. |
| Browser evidence | Реальный итоговый build, широкий и узкий viewport и требуемые UI journeys; отдельно от content parity и repository gate. |

## Следующие допустимые действия контролёра

1. **Закончить фиксацию кандидата.** Сохранить результаты полного gate, итоговые UI/S7 и состояние в точном проверенном GitHub checkpoint. Прекратить параллельную запись перед окончательным sync. Новые source изменения требуют соответствующих повторных проверок; metadata-only followup всё равно имеет собственный SHA и CI. Незавершённые данные не удалять и не stash/reset/clean.

2. **Обновить remote факты штатным путём.** Проверить GitHub remote HEAD, пересечения путей и actual PR/CI. Выполнить официальный Sites helper opening для существующего project ID со свежим credential, переданным только через скрытый stdin. Helper может fast-forward чистый checkout; при ином HEAD сначала классифицировать incoming работу. Сохранить фактический remote/source HEAD отдельно от локального HEAD и истории опубликованных версий.

3. **Выполнить применимый preflight и scope check без ослабления правил.** Studio preflight этого среза честно сохранён как RECOVERY_REQUIRED/exit 2 из-за существующей работы; не объявляется SAFE_TO_START. `--verify-plan` подтверждает только список diff. Для `--remote-receipt` действующий parser требует `remote_url`, равный configured origin, полный `commit_sha`, `method`, точный `checkout_path`, `observed_at` не старше часа и отдельно заданный checksum. Затем recovery требует актуальный `refs/remotes/origin/main`. У существующего Sites checkout origin отсутствует: один helper response не проходит этот контракт автоматически. Контролёр должен фактически согласовать штатное remote/tracking состояние, не менять validator и не выдавать внешнее чтение за сетевой запрос preflight.

4. **Создать новый разрешённый файловый план.** Новый `--plan` пинит точные HEAD обоих checkout, manifest helper и полный source manifest. Проверить ready=true, весь список writes, неожиданные target-only files и checksum. Старые файлы в generated dist сохраняются до обычной сборки; неизвестные Site-only исходники требуют отдельной классификации. Контролёр запускает `--apply-plan` только с новым внешним plan и его независимо записанным `--plan-sha256`, затем сохраняет внешний журнал. Эта подготовка таких действий не выполняет.

5. **Проверить синхронизированную рабочую копию.** Штатный `npm run build` в Sites, `node scripts/check-standalone.mjs`, `npm run gate:evidence` и reviewed helper в режиме `--verify-plan`. Проверить exact committed GitHub main.html и все три Sites dist файла, payload, текущие required evidence, hosting и отсутствие дополнительных dist файлов. Полный `gate:repository` и exact final GitHub CI остаются обязательными; повтор тяжёлого gate обосновывается изменёнными входами или конкретным риском.

6. **Получить независимую проверку parity.** Рецензент читает exact diff и receipts, подтверждает source manifest, полный набор blobs и build binding. После фактического выполнения перечисленных условий контролёр обновляет текущий blocker с доказательствами; редактирование его статуса не заменяет выполнение условий. Если metadata изменились после плана, их тоже сохранить, синхронизировать и заново привязать. Ни этот документ, ни ready=true не снимают blocker.

7. **Принять проверенный GitHub кандидат и сохранить самостоятельный Sites commit.** По свежему Git-графу и действующим правилам, без force/history rewriting. Официальный helper формирует отдельный source commit и архив Sites, выполняя оставшиеся проверки. Использовать фактически возвращённые commit/project/archive; после сохранения проверить чистоту, parent/ancestry и новый remote HEAD отдельно от content verify. `--verify-plan` допускает новый точный `--sites-sha` после официального commit. Content PASS сам по себе не доказывает remote push или clean committed state.

8. **Упаковать и выпустить тот же проверенный Sites commit на прежнюю публичную аудиторию.** Для public Site штатный путь — `save_site_version`, затем `deploy_site_version`; не private publish-on-push. Проверить фактическую опубликованную версию, deployment result, URL и UI. Owner acceptance записывается только после ответа владельца.

Официальный helper найден в `/home/agent/.codex/plugins/cache/openai-curated-remote/sites/1.1.7/scripts/site-workflow.mjs`, SHA-256 `238009e7c0ec0aed0a7d5c8096af5cf0f4e8ada4f6c13cd025caa1c80c4f615d`. Его запуск и секреты остаются у контролёра. Этот срез не запускает helper и не выполняет implicit fast-forward.

## Конкретный остаток браузерного упаковочного evidence

На момент чтения `qa/responsive-layout-v24.json` всё ещё указывает старый HTML `d68587e5…`: 111 records, 0 cases и пустой sourceSha256. Текущий `qa/package-v24.py` вызывает контракт v17, которому нужны clean exact commit, committed main/три dist и новый реальный report с revision=24, минимум шестью cases, положительными viewport, ширинами 320 и 390, kind, horizontalPageOverflow=false, withinViewport=true и непустыми правильными source hashes. Repository gate относит browser journeys к separate acceptance, поэтому сам не устраняет этот остаток. Контролёр выполняет итоговые UI измерения; этот срез не приписывает новый hash старому report.

## Merge QUICK и Issue #5

AGENTS задаёт direct_main и сохранение проверенной истории; не требует двух отдельных merge-коммитов PR #4 и PR #6. PR #4 сохраняет QUICK scope; зависимость Issue #5 от QUICK проверяется по фактическому графу перед mutation. Обычный guarded fast-forward к точному финальному кандидату возможен, если текущие main и QUICK являются его предками и все release условия выполнены. Иной штатный PR merge создаёт новый SHA, которому нужен собственный CI.

Текущее поручение разрешает выпуск после требуемых проверок. Дополнительное owner approval не следует только из наличия Draft или условного deployment blocker. При этом blocker продолжает действовать до фактического выполнения условий, а этот исполнитель не получил полномочий на merge/deploy. Browser journey и независимый review requiredForRelease=true; ownerAcceptance=false означает лишь отсутствие отдельного автоматического gate, а не автоматическую приёмку владельцем.

Нормативные источники: `AGENTS.md`, `START_HERE_FOR_AI.md`, `docs/execution/current.yaml`, `docs/delivery/AGENT_CHANGE_WORKFLOW.md`, `docs/delivery/gates.json`, `scripts/workflow-lib.mjs`, `qa/package-v17.py`. Их точные hashes записаны в receipt.
