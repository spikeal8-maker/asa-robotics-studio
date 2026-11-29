# Реальные CAD-компоненты ASA Robotics Studio

## Дополнения конструктора v4

Видимые платы — Arduino Uno R3 и L298N. METRO, TB6612, DC-мотор 2941 в корпусе сервопривода, N20, закрытые батарейные габариты 770/67 и прежние неудачные крепления скрыты; их ID сохраняются только для чтения старых проектов.

| ID | Источник | Автор / лицензия | Что импортировано |
|---|---|---|---|
| `freecad-uno-r3-full` | [Arduino Uno FCStd](https://github.com/FreeCAD/FreeCAD-library/blob/71fae7e9bd207078f3dc27efadd7a02da7e2efee/Computing/SingleBoardComputers/Arduino/Arduino%20UNO/Arduino%20UNO.FCStd) | Charles Fox / FreeCAD-library contributors · CC BY 3.0 | Полная сборка из 24 исходных объектов: PCB, разъёмы, микроконтроллер, DIP-панель, USB, питание, пассивные компоненты |
| `freecad-hcsr04` | [HC-SR04 STEP](https://github.com/FreeCAD/FreeCAD-library/blob/71fae7e9bd207078f3dc27efadd7a02da7e2efee/Sensors/Ultrasonic%20Sensors/HC-SR04.step) | Charles Fox / FreeCAD-library contributors · CC BY 3.0 | Четырёхконтактный ультразвуковой датчик, корпусные детали и отверстия |
| `freecad-sg90` | [SG90 STEP](https://github.com/FreeCAD/FreeCAD-library/blob/6f071a4bab37fff7784092548e6dbff21499b751/Electrical%20Parts/Servos/SG-90/Servo-sg90.step) | Wladimir Garces / FreeCAD-library contributors · CC BY 3.0 | Позиционный микросервопривод с монтажными ушками и валом |
| `isamu-mg996r` | [MG996R STEP, копия с лицензией](https://github.com/blackfyre/spooder/tree/f36d5181395e073d4f31aaf93d71e20031f1e15b/hardware/mg996r) | Isamu Isozaki, 2022 · MIT | Сервопривод 53,8×20×44,4 мм, включая ушки и вал; [первоисточник](https://github.com/isamu-isozaki/biped-robot/blob/ce8cfc86538bf86daad60d6329b602a4842d5772/exports/servo%20motors/servo-motor-mg996r%20servo.step) |
| `makerspet-2x18650` | [Держатель 2×18650 STEP](https://github.com/makerspet/store/blob/b0310d69beb8687a8eecd0ba3dda3a25e93e1d64/BAT-HLD-2X18650/2x18650_Battery_Holder.step) | Ilia O. / Makers Pet · Apache 2.0 | Открытый корпус, контакты, пружины и две ячейки,76×41×19,55 мм; [поставщик помечает CAD как not exact](https://makerspet.com/product/battery-holder-2x18650/) |

Это сторонние библиотечные модели, а не заверенные производителем инженерные чертежи. Полные исходники, хеши, коммиты и параметры преобразования находятся в `cad/component-sources-v4.json`. У FreeCAD-library README явно устанавливает CC BY 3.0 для всех добавленных деталей; у файла Uno при этом сохранилось типовое поле FreeCAD «All rights reserved», что также записано в provenance. Полные MIT/Apache уведомления и ссылка CC-BY находятся в `licenses/` и встроены в юридический комментарий JS-модуля.

У Arduino восстановлена видимость металлической группы, скрытой в исходном FCStd. Только повреждённый BRep корпуса LMV358, вызывавший аварийное завершение OCP, заменён корпусом и восемью выводами внутри исходного габарита. Остальные поверхности импортированы. Это изменение явно обозначено в свойствах модели; сборка не выдаётся за неизменённый заводской CAD.

Сетки заново построены из BRep без квадратичного упрощения и удаления деталей. Первоначальные 395868 треугольников Uno сокращены до 90573 изменением допуска на микрофасках; держатель 18650 — с 174880 до 22850. Четыре монтажных отверстия Uno взяты из цилиндрических граней **этой** PCB: Ø3,175 мм, а не из координат другой ревизии платы. Их центры в нормализованной модели: `(24.13,2.65,17.145)`, `(-24.13,2.65,17.145)`, `(-8.89,2.65,-34.925)`, `(19.05,2.65,-34.925)`мм. Цвета поверхностей назначены для читаемости: некоторые исходные STEP вообще не содержали материалов. Нормали BRep и все отверстия сохранены.

### Собственная геометрия по реальным типоразмерам

`src/component-assets-v4.js` содержит наши модели для просмотра. Ссылка на документацию подтверждает тип и размеры, но **не означает импорт CAD**. У каждой такой записи `modelKind: reference`.

- Открытые однорядные держатели 3/4/6/8AA: отдельные элементы, пружины, контакты, перегородки и два монтажных отверстия. Размерный ряд сверялся с [каталогом ABILKEEN](https://www.abilkeen.com/upload/1c/202405/ABILKEEN%20Battery%20holder%20cata%202023.pdf) и [Takachi BH-364](https://www.takachi-enclosure.com/assets/attachments/images/sn_mp_bh_catalog.pdf); расположение мелких контактов и монтажных точек компоновочное. Все четыре варианта выполнены в одном открытом стиле; номинал в каталоге указан для щелочных AA.
- Трёхконтактный дальномер — конкретно [Parallax PING28015](https://www.parallax.com/product/ping-ultrasonic-distance-sensor/), GND/5V/SIG. Это не HC-SR04 с удалённой ножкой. Схема и C++ используют один SIG, попеременно как выход и вход.
- Датчик линии — один цифровой модуль KY-033/TCRT5000, три контакта,42×11×8 мм по [Joy-IT SEN-KY033LT](https://joy-it.net/en/products/SEN-KY033LT). Геометрия включает сенсор, компаратор, подстроечный резистор, светодиоды и разъём. Сборка показывает 1/2/3 отдельных модуля; [логика Joy-IT](https://sensorkit.joy-it.net/en/sensors/ky-033) — HIGH на чёрной линии. Это не прежний условный трёхточечный QTR.
- Открытое крепление «Кроны» — собственный монтажный лоток для компоновки. Он не является источником питания и не выдаётся за покупной Adafruit67.
- Опоры сверяются с [Pololu953, стальной шар 12,7 мм](https://www.pololu.com/product/953) и [Adafruit2942, поворотное колесо 32,4 мм](https://www.adafruit.com/product/2942). В каталоге не используются ошибочные габариты старой версии.

Пользовательские шасси и крепления импортированы отдельно в `src/user-chassis.js`, с исходными отверстиями. Их авторство и происхождение не относятся к Adafruit/FreeCAD. Стойки M3 и винты — покупной крепёж; условная резьба в сцене не делает их печатными деталями.

В `cad/` сохранены исходные модели, а в `../src/asset-data.js` — производные сетки для интерактивного просмотра. Сетки встроены в JavaScript, поэтому их загрузка не требует сети, `fetch`, внешнего CDN или CAD-библиотеки в браузере. Ссылки на каждый оригинал, лицензия, размеры и SHA-256 скачанного файла находятся в `manifest.json`.

Версия 3 заново преобразована из исходников. Основной источник — **Adafruit/Adafruit_CAD_Parts**, проверенный через GitHub connector на коммите `9f2a89f3d5c3491886d58cb7fe83385417563cf4`. В основной библиотеке 10 файлов Adafruit STEP. Ранее использовавшиеся модели оставлены для совместимости сохранённых проектов. В версии 4 ненужные позиции скрыты из каталога полностью. Оригинальные STEP не включаются в автономную HTML-сборку: `downloadUrl` ведёт на закреплённую версию исходного файла.

## Источники и лицензии

| ID модели | Исходная модель | Автор и лицензия | Особенность |
|---|---|---|---|
| `adafruit-tt-3777` | [TT DC Gearmotor 3777](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/3777%20TT%20Motor/3777%20TT%20Motor.step) | Adafruit Industries, MIT | STEP жёлтого мотор-редуктора; вал направлен вдоль X |
| `adafruit-tt-metal-3802` | [TT Metal Gear 3802](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/3802%20TT%20Motor%20Metal%20Gear/3802%20TT%20Motor%20Metal%20Gear.step) | Adafruit Industries, MIT | Отдельная модель мотор-редуктора с металлическими шестернями |
| `adafruit-micro-dc-2941` | [DC Motor in Micro Servo Body 2941](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/2941%20DC%20Motor%20in%20Servo%20Body/2941%20Micro%20DC%20Motor.step) | Adafruit Industries, MIT | DC-мотор в корпусе micro-servo, без встроенного сервоконтроллера; вал направлен вдоль X |
| `adafruit-2aa-770` | [2×AA holder 770](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/770%202xAA%20battery%20holder/770%202xAA%20battery%20holder.step) | Adafruit Industries, MIT | Корпус с монтажными ушками, выключателем и участками проводов; четыре отверстия Ø4 мм извлечены из STEP |
| `adafruit-3aa-3842` | [3×AA holder 3842](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/3842%203xAA%20Battery/3842%203xAA%20Battery.step) | Adafruit Industries, MIT | Открытые отсеки держателя; два отверстия Ø3,048 мм извлечены из STEP. Кабеля нет в исходной геометрии |
| `adafruit-4aa-830` | [Battery Holder 4×AA 830](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/830%20Battery%20Holder/830%20Battery%20Holder%204xAA.step) | Adafruit Industries, MIT | Закрытый держатель с выключателем; батарейки внутри не моделируются |
| `adafruit-8aa-875` | [8×AA holder 875](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/875%208x%20AA%20Battery%20Holder/875%208xAA%20Battery%20Holder.step) | Adafruit Industries, MIT | Официальная модель только внешнего габарита. Внутренние отсеки, контакты, выключатель и кабель в STEP отсутствуют |
| `adafruit-9v-1321` | [9V Battery 1321](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/1321%20Battery%209V/1321%20Battery%209V.step) | Adafruit Industries, MIT | Геометрия батареи и двух контактов; сохранены цвета поверхностей STEP |
| `adafruit-9v-holder-67` | [9V holder 67](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/67%209V%20Battery%20Holder/67%209V%20battery%20holder.step) | Adafruit Industries, MIT | Официальная модель только внешнего габарита. Внутренняя оснастка, выключатель и кабель в STEP отсутствуют |
| `adafruit-metro-2488` | [METRO 328 2488](https://github.com/adafruit/Adafruit_CAD_Parts/blob/main/2488%20Adafruit%20Metro%20328/2488%20Adafruit%20Metro%20328.step) | Adafruit Industries, MIT | Реальная плата Adafruit, совместимая с Arduino UNO. Исходный STEP упрощён: плата и разъёмы, без большинства мелких электронных корпусов. Это не модель оригинального Arduino UNO |
| `freecad-l298n` | [L298N module](https://github.com/FreeCAD/FreeCAD-library/blob/master/Electrical%20Parts/Motor%20Drivers/L298N/L298N.step) | Charles Fox / FreeCAD library contributors, CC BY 3.0 | STEP из открытой библиотеки; для читаемости назначены цвета платы, радиатора, клемм и контактов |
| `sparkfun-tb6612-9457` | [TB6612FNG 9457](https://github.com/sparkfun/3D_Models/blob/master/products/9457/display/SparkFun_Motor_Driver-TB6612FNG.json) | SparkFun Electronics, CC BY-SA 4.0 | Геометрия официальной библиотеки SparkFun; сохранены цвета материалов, растровая маркировка платы не переносилась |
| `sparkfun-n20-12125` | [Micro Gearmotor 12125](https://github.com/sparkfun/3D_Models/blob/master/products/12125/display/12125.json) | SparkFun Electronics, CC BY-SA 4.0 | В исходном JSON единица соответствует сантиметру, что проверено по официальному STL этого же изделия. Вал вдоль X |
| `nvidia-jetbot-chassis` | [JetBot chassis](https://github.com/NVIDIA-AI-IOT/jetbot/blob/master/assets/chassis.stl) | NVIDIA CORPORATION, 2019, MIT | Официальная печатная рама JetBot, включая конструктивные вырезы и места креплений |
| `arduino-uno-r3-pcb` | [UNO R3 CAD files](https://docs.arduino.cc/hardware/uno-rev3/) | Arduino, CC BY-SA 4.0 | Из официального EAGLE-файла импортированы контур платы и четыре монтажных отверстия. Толщина 1,6 мм принята для визуализации. Это не полный 3D CAD электронных компонентов UNO |

Локальные копии исходных уведомлений расположены в `licenses/`. Лицензии CC BY-SA применяются также к соответствующим преобразованным сеткам и внесённым в них изменениям. Модели с MIT и CC BY 3.0 сохраняют свои исходные лицензии. Сборник не означает одобрения продукта авторами или производителями компонентов.

Общие тексты лицензий: [MIT](https://opensource.org/license/mit/), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Что именно преобразовано

STEP-файлы прочитаны OpenCascade, затем триангулированы. Legacy JSON SparkFun разобраны с учётом индексов материалов и четырёхугольных граней. STL JetBot импортирован как сетка. Из EAGLE Arduino построена плата с исходными вырезами, дугами контура и монтажными отверстиями.

Все модели переведены в метры, развёрнуты осью Y вверх, центрированы по X и Z и подняты так, чтобы нижняя точка имела Y=0. Для мотор-редукторов TT и 2941 передана точка на оси вала в `shaftCenter`, направление вала — X. Цвета STEP, заданные в линейном RGB, переведены в sRGB.

**В версии 3 не выполняется decimation или позиционное объединение вершин.** Для STEP используется OpenCascade с линейным отклонением триангуляции 0,065 мм и угловым отклонением 0,22 радиана. Сохранены отдельные исходные solids и границы CAD-поверхностей. Нормали получены из исходных поверхностей с учётом ориентации граней: плоскости остаются плоскими, цилиндры освещаются плавно, жёсткие рёбра не размазываются. Удалены только треугольники нулевой площади, не представляющие поверхность. Ранее упрощавшиеся N20, L298N, JetBot и TB6612 также заново загружены из сохранённых оригиналов.

Габариты в manifest относятся к конкретному CAD, включая смоделированные валы, ушки или участки проводов. Они могут отличаться от размеров корпуса, указанных на странице товара, и не заменяют измерение конкретной ревизии детали. Например, CAD 770 включает внешние монтажные ушки. Внешний габарит 875 и 67 не следует принимать за подробную модель внутреннего устройства.

Моторы, контроллеры, батареи, драйверы и держатели — **покупные узлы**. Их 3D-модели предназначены для компоновки. Печать изображения мотора, контроллера или батареи не создаёт работающий компонент; у этих записей `manufacturable:false`. Печатная рама JetBot имеет другой смысл и отмечена `manufacturable:true`. Авторские площадки и крепления ASA Lab находятся в отдельном модуле `src/fabrication.js`; они не выдаются за изделия Adafruit и требуют проверки допусков на физическом прототипе.

Сетки не подтверждают совместимость произвольных компонентов. Сохраняемые исходники предпочтительнее для проектирования посадочных мест; реальную деталь и ревизию необходимо измерить. Часть мелких деталей и текстур отсутствует уже в оригинальных моделях производителей.

Параметрические изображения других деталей каталога — колёс, открытых держателей 3/4/6/8×AA и альтернативных шасси — не становятся импортированными CAD-моделями из-за наличия ссылки на товар. Интерфейс обозначает такие детали как модели по размерам. В проверенном Adafruit CAD repository отсутствуют исходники покупных колёс 3763/3757/2744 и шасси Mini Rover 2943/2944. Дополнительный поиск в официальных GitHub-проектах и руководствах не дал подтверждённого исходника именно этих изделий. Они не подменены случайной похожей моделью.

## API для сцены

`importedCadModels[id]` содержит `parts`, `dimensions`, `triangles`, `sourceUrl`, `downloadUrl`, `sourceFormat`, `license`, `sourceType`, `geometryLevel`, `physicalRole`, `manufacturable` и `adaptation`. В каждой части есть `positions` (плоский массив координат XYZ), `indices` (индексы треугольников), `normals` и `color`. STEP-части дополнительно содержат `solidIndex` и `faceCount`. Рендерер должен использовать переданные нормали, а не вычислять сглаживание через разные поверхности. Размеры указаны в порядке X, Y, Z.

У METRO, UNO, держателей 770 и 3842 есть `mountingHoles`: массив объектов `{center:[x,y,z], diameter, axis:'Y', through:true}` в метрах. Проходимость этих отверстий проверена против треугольников платы или корпуса. Для плат также записана толщина: METRO 1,64 мм из STEP и UNO 1,6 мм как явно указанное допущение при экструзии EAGLE-контура.

`cadAssetManifest` содержит ту же информацию без тяжёлой геометрии, а также путь к оригиналу и его контрольную сумму. `cadAssetNotices` содержит уведомления о лицензиях. Заголовок `/*! ... */` в JS-модуле необходимо сохранять в автономной HTML-сборке (`legalComments: 'inline'` для esbuild).

## Повторная конвертация

Конвертер не изменяет оригиналы в `cad/`. Конвертерv3 создаёт `src/asset-data.js` и `assets/manifest.json`; конвертерv4 создаёт `src/imported-v4.js`, обновляет манифест и сохраняет подключениеv4 к общей библиотеке.

Из корня проекта в Python-окружении с CadQuery 2.7.0, NumPy и trimesh 5.2.2:

```bash
python assets/convert-cad.py
python assets/convert-components-v4.py
python assets/validate-cad.py
```

Установка зависимостей в отдельное окружение, если они отсутствуют:

```bash
python -m venv /tmp/asa-cad-env
/tmp/asa-cad-env/bin/python -m pip install cadquery==2.7.0 numpy trimesh==5.2.2
/tmp/asa-cad-env/bin/python assets/convert-cad.py
/tmp/asa-cad-env/bin/python assets/validate-cad.py
```

`cad-validation.json` фиксирует число треугольников, отдельные части, единичность и направление нормалей, отсутствие треугольников нулевой площади, габариты и проверку сквозных отверстий. Это проверка целостности цифровой геометрии; она не заменяет изготовление и механическое испытание.


## V5 component display revisions

The source Arduino, motor, sensor and battery-holder CAD surfaces are unchanged.
The MG996R source STEP is rotated 180° about X to place its original output shaft
upwards. Its shaft, rather than its bottom face, receives the metal display material.
Source dimensions and the existing MIT attribution are preserved.

`src/standard-wheels-v5.js` contains authored dimensional display models:

- Standard yellow TT65: [DFRobot FIT0003](https://www.dfrobot.com/product-352.html),
 65 mm diameter and 26 mm width; [4tronix product photography](https://shop.4tronix.co.uk/products/65 mm-yellow-wheel-for-robot-vehicle)
 confirms the broad five-spoke appearance. This is not a manufacturer CAD export.
- Thin TT wheel: [Adafruit 3757](https://www.adafruit.com/product/3757), 59.8 mm tyre
 and 55.9 mm rim diameter, narrow slotted spokes. Existing 13 mm catalogue envelope is
 retained; that width is not stated on the referenced product page.
- Double-D wheel sockets use the attributed Adafruit 3777 shaft geometry
 (5.4 mm diameter / 3.7 mm across flats), with 0.1 mm display clearance.

The KCD11 switch is an authored dimensional model using the [Kejian manufacturer
 drawing](https://www.kjele.com/product/rocker-switch-kcd-series-kcd11.html).
The real plate opening is preserved. Clip retention is not a certified tolerance fit.

Two 18650 format marks, a small UNO R3 identification, and the switch I/O marks are
added display annotations, not textures supplied with the CAD. Manufacturer
photographs are referenced for reconstruction and are not embedded in the app.

Detailed dimensions, source URLs and adaptation notes: `cad/visual-components-v5.json`.

## Field references — v13

The four original PNG files in `assets/reference-fields-v13/` were supplied by
the user as reference images. The short-track illustration bears ЛабИгр branding;
the line-network illustration bears Hello Robot / Робототехника branding. Their
original marks are retained in the reference files. They are not manufacturer CAD
and are not embedded as the runtime preset geometry.

`src/reference-courses-v13.js` contains authored vector reconstructions and an
adapted modular course. `reconstructed-courses.svg` and its PNG rendering show
these actual application coordinates and objects. Dimensions, source documents,
reconstructed joins and chosen educational scales are distinguished in
`docs/reference-fields-v13.md`.
