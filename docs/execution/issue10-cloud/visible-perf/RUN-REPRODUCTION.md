# Воспроизведение ограниченного эксперимента

## Проверка сохранённого пакета

Из корня checkout:

```bash
python docs/execution/issue10-cloud/visible-perf/verify-packet.py
```

Проверка читает сохранённые bytes, распаковывает JSON/profiles и пересчитывает привязки/сводки. Она не запускает browser, тесты, build или Git mutations.

## Повторный запуск в этой облачной среде

Изолированный исходный checkout находится в `/workspace/scratch/1433fe7b14d1/studio-next-visible-perf`. До запуска сверить `source-handoff.json`: helper/scene/QA должны соответствовать указанным хешам; дополнительные изменения общего кандидата требуют отдельной маркировки результатов.

Использовались Node v24.22.3, Playwright 1.62.1 из `CODEX_PRIMARY_RUNTIME_NODE_MODULES`, пакет `/tmp/asa29-chromium/node_modules/@sparticuz/chromium` версии 158.0.0 и поставляемый им Chromium 158.0.8127.0. Это реальные зависимости окружения, не моки. Скрипты сохраняют данный путь к пакету браузера; в другом окружении требуется подготовить соответствующую зависимость или явно зарегистрировать изменение запуска. Облачные результаты нельзя переносить на GPU владельца без отдельного измерения.

Базовый HTML исходного Git-коммита сохранён как `.openai/.local/visible-perf/before-main.html`; его равенство `git show d9fb17359346f1d61b6f3db1ae4684393ca9fe79:main.html` проверено упаковщиком. Новый HTML создавался штатным `npm run build` из указанного изолированного исходника. Обе точные SHA/bytes находятся в `analysis.json`. Большие HTML не дублируются в этом evidence-пакете: исходный доступен в Git, итоговый воспроизводится из сохранённого source patch и неизменной базы. В другом checkout SHA общей сборки не следует выдавать за SHA данного эксперимента.

Примеры команд с новыми выходными каталогами; уже существующий `result.json` скрипт отказывается перезаписывать:

```bash
node docs/execution/issue10-cloud/visible-perf/scripts/native-pair.cjs .openai/.local/visible-perf/before-main.html main.html .openai/.local/visible-perf/reproduction-native
node docs/execution/issue10-cloud/visible-perf/scripts/matched-visual.cjs .openai/.local/visible-perf/before-main.html main.html .openai/.local/visible-perf/reproduction-images
node docs/execution/issue10-cloud/visible-perf/scripts/initial-context.cjs .openai/.local/visible-perf/before-main.html main.html .openai/.local/visible-perf/reproduction-initial-context
node docs/execution/issue10-cloud/visible-perf/scripts/probe.cjs .openai/.local/visible-perf/before-main.html .openai/.local/visible-perf/reproduction-probe-before
node docs/execution/issue10-cloud/visible-perf/scripts/probe.cjs main.html .openai/.local/visible-perf/reproduction-probe-after
```

Запуски последовательные, не параллельные: одновременные браузеры добавляют неконтролируемую CPU-нагрузку. `native-pair` не меняет physics/dt; `matched-visual` намеренно удерживает automatic dt и затем явно выполняет 120 production steps только для exact image comparison. Их результаты и выводы нельзя смешивать.

Профильные проверки кода, если понадобятся из-за новой правки:

```bash
node --test qa/field-annotation-cache-v29.test.mjs
node --test qa/field-authoring-v24.test.mjs qa/field-decals-v23.test.mjs
```

Сохранённые результаты уже выполнены и проверены. Этот документ не требует повторять их или полный gate ради самого просмотра пакета.
