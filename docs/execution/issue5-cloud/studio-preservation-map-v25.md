# Studio — карта сохранения реализации и контрольных сцен S7

Карта по Issues [#3](https://github.com/spikeal8-maker/asa-robotics-studio/issues/3) и [#5](https://github.com/spikeal8-maker/asa-robotics-studio/issues/5) связывает **модуль / ресурс / фактический ID → сохраняемое поведение → доказательство проверки**. Полные списки ID, хеши, исторические привязки и 19 контрольных сцен находятся в [control-scenes-v25.json](control-scenes-v25.json).

**Код закреплён на `5a9f22aebb917eceff6c454fc4ab648a164566bb`; его полный CI [46872953103](https://github.com/spikeal8-maker/asa-robotics-studio/actions/runs/46872953103) — SUCCESS.** Canonical digest 710 исходных файлов: `522784856a801d849c6ed95d033961ab6e7f9f0f1dfc5f203c78af6f899a3af2`. Все четыре HTML имеют SHA-256 `8ad907cf54970f3a51bf614c8d6766543c04a78525c4066841230bbbf023ef72`, 11 557 645 байт; `src/main.js` — `dbd4d30395fd49fe58a5df457a80f66e35870b20945f9877dafc86ce0e664d1d`.

Это **точный снимок реализованного кода**, а не выдуманный SHA предстоящего коммита с данной документацией. Его enclosing delivery commit и CI закрепляет контроллер отдельно. Слияние в main, публикация и приёмка владельцем в этой карте — **NOT_RUN**. Sites ещё требует сверки содержимого кандидата после синхронизации.

Штатный preflight этого документального среза: `RECOVERY_REQUIRED` из-за 293 известных файлов результатов контроллера; edit blockers — 0. HEAD и remote main проверены, обе S7-правки прямо поручены root. Чужие изменения сохранены; продукт, QA, build, Git history и current.yaml этим срезом не изменялись.

## Состав и происхождение

Сохранены **37 уникальных полей, 61 уникальная программа, 41 вариант предмета**, два основных колёсных робота и три конфигурации манипулятора. TT и N20 разделяют семейство программ `mobile`; остальные семейства — `arm-articulated`, `arm-parallel`, `arm-articulated-long`. Числа не поддерживаются дублями; реальные ID перечислены в JSON.

Все **246** записей `sourceResources` сверены с текущими байтами и Git blobs коммита 5a9; все совпали. Их прежние `blobAtObservedCommit` и результаты сравнения с `bf66729…` сохранены отдельно в `historicalObservedBindings`. Старое наблюдение, preflight и независимое ревью карты также сохранены в истории. **317** файлов ресурсов в 13 наборах повторно совпали по SHA-256 и размеру; фабричные scene/semantic fingerprints и ранее проверенные 36 изготовительных payload сохранены без генерации новых данных.

Ресурсные наборы включают CAD, изготовление, wheels-v6, round-v8/v9, user-chassis, wheel-v21, принятые ASA-ресурсы, лицензии, reference fields и previews. Digest набора вычисляется из строк `path + NUL + fileSha256 + LF`, отсортированных по полному пути. Для `assets/user-chassis` сохранён digest `30e85368efb546a21c0e8ed1c8251de10aacc0b45734798d657064ff2a3f551c`.

Историческое независимое ревью 245 исходников, 317 ресурсов, 37 фабрик и 36 изготовительных payload остаётся историческим результатом; дополнение 246-й QA-привязки и текущая точная привязка к 5a9 не объявляются тем же старым ревью.

## Карта сохраняемой реализации

Полный список исходников и профильных QA находится в 18 группах `preservationGroups` JSON. Ниже — компактная карта из 12 строк. Автоматические проверки и реальный UI указаны раздельно.

| Модуль / ресурс / ID | Что сохранить | Проверка и её границы |
| --- | --- | --- |
| **Колёсные роботы, сборка и изготовление** — `user`, `round`, `chassis-user-platform-wide`, `chassis-round-160`, `motor-tt`, `motor-n20`, `wheel-tt65`, `wheel-n20-42`; catalog, assembly, fabrication | Геометрия, отверстия, масса, оси, крепления, контакты, placements, customParts и авторские раскладки; оригинальные F3D/OBJ/MTL/STEP/STL/DXF/SVG и лицензии. | 246 source/317 resource hashes совпали; 36 ранее декодированных изготовительных payload сохранены. Реальный TT↔N20 UI roundtrip вернул mobile bank. Механика и физические уроки входят в успешный полный CI. Повторное ручное скачивание всех CAD из UI не заявлено. |
| **Манипуляторы и инструменты** — `arm-articulated`, `arm-parallel`, `arm-articulated-long`; `gripper`, `suction`, `pen` | Геометрия, длины и пределы, инструменты, датчики, pose/targets и семейные банки. | Реальные полные задания рисования обоих основных манипуляторов дали след пера и остановку программы; long-arm перенёс 2/2 кубика за отображённые 23,4 с. Все семейные тексты наблюдались; полный CI сохраняет физические/tool контракты. Все сочетания инструментов вручную повторно не перебирались. |
| **Предметы, материалы и визуал** — шесть типов мячей, `book-a5` и остальные реальные object IDs; field-catalog, field-properties, scene, component-preview | Физические размеры/массы, поверхности/оптика/контакты; читаемые швы, округлость, тени и книга; lifecycle previews. | Шесть мячей видны через штатную прокрутку каталога; обложка, корешок и страницы книги читаются. Книга A5 прошла drag, выбор, Undo/Redo, поворот и Save/reopen. Численная world-coordinate дельта не считывалась; каталог из 41 предмета не выдаётся за 41 ручной roundtrip. |
| **Поля и примеры** — 37 field IDs, 61 program IDs; field-manager, program-example-details/source-actions | Неизменные ID/графы; три явных действия: поле, один источник, полный комплект. Подробное описание, совместимость и понятная подготовка. | Реальный выбор 10×10 сохранил точный видимый Python «Один оборот колёс» без Run. Описание не заменяет проект. Full-task защищает затрагиваемые части; 61 metadata/compatibility и atomic loaders проверены в текущем CI. |
| **Камеры, авторские поверхности и взаимодействия** — select/camera/rotate/draw/line/erase/start, field-image, pen | Orbit/pan/zoom, пользовательский старт, gestures и Undo; transform изображения, линии на поверхности и след физического пера. | S6 включает реальные camera/drag действия. Native raster chooser, размеры 0,9×1,1 м и угол 17° сохранены после reopen; линия подтверждена изображениями. Оба рисующих манипулятора оставили ink. Скрытый счётчик линий или UI-число оптического датчика не выдуманы. |
| **Компоновка** — четыре вкладки, panel widths/folds, embedded field, mobile preview | Доступность Save/Run/Pause/Reset/results, равные вкладки, отсутствие page overflow, сохранность контекста и остановка скрытых views. | 11 новых реальных DOM случаев на ширинах 320/390/768/1280; галерея 2/4 колонки. Results presence и отдельная narrow long-arm result rectangle зафиксированы; bounds Results на всех ширинах не заявлены. Исторические 135 проверок S1 не добавлены к новым 11. |
| **Blocks и пустой старт** — workspace/workspaces.simple/arduino, robot_start/robot_forever/asa_setup/asa_loop | Структура и ID графов, пустые контейнеры, palette add, Undo/Redo, сохранение независимых графов. | Финальная обычная инициализация пустого профиля видна в UI. Два реальных arm-articulated графа с wait 1.22/2.22 сохранены и открыты заново. На 390px pointer добавил repeat и выполнил Undo. Все восемь графов не объявлены вручную проверенными; физический touch — NOT_RUN. |
| **Текстовый редактор** — Python/C++, fonts 12–22px, codeDrafts/generatedFrom, program-text-editor | Текст/caret/selection/scroll, кириллица/длинные строки, отступы/пары/комментарии, справочник, Serial, исходная строка ошибки; generated preview отделён от editable source. | На финальном HTML есть кириллица, реальные переходы/Save/reopen и Arduino C++ ошибка строки 3 без запуска прежнего графа. Детальные шрифты/caret/selection/Python-error и Serial сохраняются как S3 UI на собственных исходных хешах; текущие профильные executable tests входят в CI. |
| **Независимые банки и сохранение** — четыре family × simple/Arduino × Python/C++, robotProgramBank; projectData/historyData | 16 текстовых ключей и независимые graphs; durable baseline только после успешного Save; scoped Discard, Cancel, Undo/Redo и async cancellation. | 16/16 маркеров найдены в реальных видимых редакторах. Full task с изменёнными полем, сборкой/выключателем и Python прошёл Cancel, Save-before-replace/reopen и Discard. Явный QA-переключатель ошибки Storage проверил настоящий UI Save и отсутствие перехода. Это не естественный случай исчерпания квоты. |
| **Исполнение, питание, результат** — play, programDriveStep, KCD11/KCD1, circuit flags | Видимая программа, fail-closed ошибки, положения выключателей/соединения при lifecycle; пассивная физика без питания; результат фиксируется, остановку определяет программа. | S5 UI сохраняется как `SOURCE_PRESERVED_SCOPED_UI_RETAINED`. Четыре safety-модуля и play/drive/stop/togglePause побайтно прежние; pause добавляет только dirty-cache invalidation. Текущий CI содержит actual-main/real-physics power checks. Это фиксированная схема, не solver ASA Lab. |
| **Производительность и ресурсы** — setActive/dispose/RAF/listeners, selective dirty comparison | Корректная остановка скрытых views и сохранённое состояние без лишнего полного сравнения на каждый ввод; прежняя точность физики/сенсоров/контактов. | 24 реальные пары S6 на трёх полях; отдельный CPU-профиль обработчика и регрессии cache. Общего ускорения browser frame не обнаружено; software renderer и одна серия не описывают GPU владельца. |
| **Автономная поставка и происхождение** — main.html и три dist HTML, manifests, лицензии | Одинаковые HTML, полный source digest, принятые ресурсы и независимые истории GitHub/Sites. | Code snapshot 5a9: полный CI SUCCESS; локальный исторический полный gate честно FAIL на stale state receipt. Existing Sites свежо открыт и preflight SAFE_TO_START; candidate parity, merge/publication и owner acceptance ещё не выполнены этой картой. |

## Контрольные сцены: фактический результат

Во всех строках имеется точный code snapshot 5a9 и HTML 8ad907…; границы исторических receipt не изменены. Это 19 ID проверочных сценариев, не новые каталоговые элементы.

| Сцена | Фактическое свидетельство | Оставшееся ограничение |
| --- | --- | --- |
| `empty-start` | Первый запуск в отдельном очищенном QA-профиле: 1,2×2,4 м, сетка 0,3 м, 0 объектов, штатный робот у короткого края; четыре пустых текстовых контекста и пустой Blocks. | Это обычная инициализация после явного QA clear, не выдуманное меню «Новый проект». Два одинаковых AX-текста не считаются двумя различимыми hats. |
| `large-field-preserves-program` | Native выбор campus10×10 сохранил точный текст one-turn; Run не вызывался. | Нет переноса результата на другую сборку. |
| `authored-field-5x5` | Lab штатно расширен до 5×5; 17 объектов/6 линий, восемь S6 сценариев до/после. | Родной catalog Lab остаётся 2,4×2,4; новый alias не создан. |
| `tt-wheel-robot` | Реальный выбор «Авторская · TT» возвращает mobile source и сохранённый дополнительный маркер. | Механика/движение дополнительно подтверждены executable CI; физический робот не испытывался. |
| `n20-wheel-robot` | Реальный выбор «Круглая · N20» сохраняет тот же mobile bank. | То же разграничение UI и физического hardware. |
| `arm-articulated` | Рисование: 1 stroke / 139 points, программа остановилась; тексты и два графа сохранены. | Не каждый инструмент/pose повторялся вручную. |
| `arm-parallel` | Рисование: 1 stroke / 124 points, программа остановилась; четыре текстовых контекста наблюдались. | Полная матрица инструментов остаётся отдельной автоматической проверкой. |
| `arm-articulated-long` | Полное задание с кубиками: 2/2, готово, 23,4 с; все четыре текста; результаты видны на 390px. | Нет hardware-claim. |
| `objects-and-materials` | Шесть ball previews и книга A5; native действия, поворот Y90°, визуально сохранённые положение/ориентация после reload. | 100 CSS px — перемещение указателя, не измеренная world delta. Размеры/масса после reopen отдельно не перечитывались. |
| `circuit-main-power` | S5 native KCD11 lifecycle, сохранённый source contract и текущие power tests. | `SOURCE_PRESERVED_SCOPED_UI_RETAINED`; полный финальный UI lifecycle не повторён. |
| `circuit-aux-power` | S5 native KCD1 и согласованность карточки/схемы; safety source сохранён. | Тот же scoped retained статус. |
| `circuit-disconnected-import` | S5 настоящий file chooser, Cancel/error/Save/reopen и четыре отключённые связи. | У fixture main supply был on; UI `powered=false` ему не приписан. |
| `blocks-empty-and-edit` | Native wait1.22 simple / wait2.22 Arduino открыты заново; narrow pointer add/Undo. | 2 из 8 возможных family/control graphs в фактическом ручном roundtrip; физический touch NOT_RUN. |
| `python-editor` | Финальный кириллический текст, Cancel/Save/full task/reopen, все восемь Python-контекстов. | Детальные S3 font/caret/error/Serial остаются историческими scoped receipts. |
| `cpp-editor` | Все восемь C++-контекстов; Arduino syntax error line3, Run не запускается, power off сохранён, scoped Discard. | Ранее выполненные Undo/Redo сценарии сохранены отдельно. |
| `error-stops-visible-source` | Финальная C++ ошибка строки3; прежний граф не запущен. | Python UI error-line — исторический S3; актуальная автоматическая диагностика обоих языков пройдена. |
| `independent-drafts-and-save-choices` | 16/16 видимых маркеров; full-task field+robot/switch+Python защищены Cancel/Save/Discard/error; запись до перехода доказана reload. | 16 маркеров не равны 16 новым тестам; все восемь ручных graph-roundtrips не заявлены. |
| `performance-and-hidden-views` | 24 реальные пары пустое/Lab/campus, matching protocol, без blocked pairs. | Нет общего ускорения, статистической повторяемости или оценки GPU владельца. |
| `image-and-pen-surfaces` | Native raster file, transform 0,9×1,1 м /17° и видимая линия сохранены; оба пера реально рисовали. | Скрытый счётчик линий и отдельное UI-число оптического датчика не заявлены. |

[Final UI package](final-ui/manifest.json) сохраняет 93 пути; исходные raw JSON и 80 точных копий AX/screens оставлены без изменения. [Book receipt](final-ui/book-journey.json) различает происхождение каждого вывода: изображение подтверждает видимое положение/ориентацию, точные 90° и Save/Cancel/Redo — действия контроллера в настоящем UI. [Bank inventory](final-ui/program-bank-markers.json) требует нахождения маркера именно в видимом text-entry.

[Responsive receipt](final-responsive/receipt.json) содержит 11 новых наблюдений. Wide/narrow кадры, карта копий и ограничения размеров изображения против iframe сохранены в его папке. Исторические 111 checks предыдущего отчёта сохранены отдельно и не переименованы в новые.

## Производительность: что измерено

В [S6 comparison](s6-browser/paired-comparison.json) сопоставлены 24 реальные пары. Chrome156 / cloud Linux, product iframe1280×720, DPR1, outer1363×936; наблюдался software Canvas3D renderer с 2d contexts. Ни GPU completion, ни GPU владельца не измерялись.

| Покой, дополнительные виды открыты | Средний elapsed внутренних RAF batches, мс: S1 → кандидат | P95, мс: S1 → кандидат |
| --- | ---: | ---: |
| Пустое 2,4×1,2 м | 1,194 → 1,636 | 2,500 → 3,800 |
| Lab 5×5 м | 35,314 → 41,527 | 83,000 → 100,400 |
| Campus 10×10 м | 199,870 → 208,242 | 278,500 → 283,300 |

Это elapsed внутренних RAF batches, включая update/render/probe; не чистое renderer time и не GPU time. **Общего ускорения браузерного кадра нет.** Для Lab с закрытыми видами mean вырос с 30,187 до 45,407 мс; большой полигон остаётся медленным в этой облачной среде. Полные 24 строки, Event Timing threshold/quantization и ограничения единственной серии представлены в [интерпретации](s6-browser/final-interpretation.md).

Измеренная оптимизация selective dirty comparison относится к работе обработчика ввода. В отдельном CPU-профиле campus /100KB p50 S4.2→optimized снизился с 3,6597 до 0,5244 мс; это не browser FPS. Свежий full-project guard при переходе сохранён. Поле, физическая точность, частота датчиков и контакты не упрощались.

Исторический browser sourceDigest `f583ea60…` не переименован: к текущему `522784…` отличаются только два legacy QA-файла, runtime inputs и HTML/payload совпадают. Более ранний S5 runtime имеет отдельный diff с cache/invalidation и empty-assembly catalog routing; ему не приписана полная runtime-идентичность. HTTP HTML отличается от disk на точную 1212-byte live-server вставку; оба хеша и suffix сохранены.

## Сохранение проекта и границы переноса

Полный проект: `ASA-Robotics-Studio`, version19, storage key `asa-robotics-studio-v17`; поддержаны versions1–19 и legacy keys v1–v16. Отдельное поле: `ASA-Robotics-Field` version1 / `asa-field-library-v1`. Student export поля/сборки не экспортирует граф Blocks; его сохранность проверяется через локальный Save/reopen.

Текстовые ключи: family:control:language — четыре семейства × simple/Arduino × Python/C++; JSON перечисляет все16. Blocks сохраняет workspace и workspaces по control; robotProgramBank хранит другие семейства. Flush в память и generatedFrom не означают успешный Save. Полное задание может заменить только явно подготовленные части после защиты затрагиваемой работы; открытия описания и папки ничего не заменяют.

Старая QUICK/S1/S2/S3/S4.1/S4.2/S5 evidence сохраняет собственные build/source identifiers. Для питания проверены побайтно play/programDriveStep/stop/togglePause и четыре safety-модуля S5; единственное изменение pause — инвалидизация dirty-cache. Поэтому исторический S5 UI принят как scoped retained evidence, а не новый final UI PASS. После публикации контроллер отдельно проверяет KCD11.

## Gates, Sites и оставшиеся действия контроллера

Локальный полный gate `2026-12-02T11-36-06-224Z-repository-17` хранится как **FAIL**: all-executable-tests PASS, последний evidence-step нашёл stale governance/current.yaml после изменения checkpoint во время прогона. Его исходный HEAD0a63/dirty, 710-file content binding к5a9 и 50/51 then-current receipts сохранены в [архиве](final-gates/local-gate-binding.json). Отдельный успешный полный [CI5a9](https://github.com/spikeal8-maker/asa-robotics-studio/actions/runs/46872953103) не переименовывает локальный запуск. Small governance/evidence после final state freeze контроллер сохраняет в `final-checkpoint/`.

Existing Sites был действительно открыт официальным helper **без source-аргумента**: authenticated remote/fetch11:50:50UTC, чистый независимый HEAD `88f8e09387c47dcf3e53ecaa87979a5702029d2a`; [preflight](sites-final-parity/preflight-before-sync.json) — SAFE_TO_START с external receipt. Это подтверждает свежесть исходного Sites checkout. **Совпадение с кандидатом после синхронизации ещё не доказано**; blocker сохранён до проверки manifests и сборки. Истории GitHub/Sites не смешиваются.

Контроллер закрепляет upcoming enclosing checkpoint SHA/CI, завершает candidate Sites parity, затем выполняет разрешённые merge/publication и smoke на прежнем сайте. Приёмку владельца можно отметить только после его фактического подтверждения. Физический touch, hardware/GPU и все восемь ручных Blocks roundtrips здесь не объявлены выполненными.

Карта не снимает D01/D02 и не разрешает пространственную интеграцию ASA Lab, canonical electrical solver, серверное развёртывание или изменения БД. A01/source map по фактически доступному ТЗv3 остаётся отдельной подготовкой.
