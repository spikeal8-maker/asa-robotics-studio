# SENSOR source/UI integration contract v29

This bounded slice follows reviewed model commit `2b065f5b2f684e87136f0a763139ceacf243c992`. It does not edit the controller, Blocks evaluator, actual source-runtime glue, capabilities, project validator, upstream ASA runtime, or any fabrication asset.

## Constructor

Import `sensorLayoutMarkupV29`, `readSensorLayoutProposalV29`, and `refreshSensorLayoutProposalV29` from `src/sensor-layout-ui-v29.js`. Markup belongs inside the constructor's existing delegation. Native change controls use `data-sensor-range-count="front|left|right|rear"`, `data-sensor-range-part`, and `data-sensor-rear-line-count`. Refresh only changes the proposal preview and Apply disabled state, preserving control nodes and focus. Apply uses `data-action="sensor-layout-apply"`. Read the proposal, require `valid`, then apply `proposal.layout` to `robot.sensorLayoutV27` through the controller's existing undo/dirty/render path. The current robot is never mutated while editing the proposed selection. The mount check is constructor/import work, never a per-frame query. Its additional adapters remain unverified physical/manufacturing reference geometry.

A mixed imported layout offers “Сохранить разные типы”. Editing only line count preserves surviving range IDs, sensor types, disconnection flags, and still-free custom pins; insertion allocates only remaining pins. Invalid requests retain all requested channels and explain conflicts rather than silently dropping a sensor. Removed channels do not renumber other sensor IDs or line indices.

## Host observations and active text

`spatialSensorObservationV29(state)` from `src/sensor-program-v29.js` adds `distanceCm`, five stable `reflection` and `line` entries, eight `rangeDistancesCmV29`/`rangeInstalledV29` entries, `rangeEchoCmV29`, `rangeWiringV29`, and `primaryRangeIndexV29`. It is a pure read of sampled model data. Spread it after the existing observation base for an explicit layout; it returns an empty object for arms. Avoid adding these scans to old scalar-only projects when no new layout is present. Include `sensorLayoutV27` in the source-preparation signature and capabilities. The bridge explicitly preserves legacy named Front and fixed HC 9/10 or PING SIG9 access without spatial arrays; other absent positions error. An explicit empty channel array never invokes legacy fallback.

Simple source calls: C++ `sensors.distanceCm(RangeSensor::Left)` / Python `sensors.distance_cm("left")`; second positions append 2. Existing no-argument call retains primary selection. Line `RearLeft` / `RearRight`, Python `rear_left` / `rear_right`, retain indices3/4. Front0..2 are not renumbered; missing front2 with two rear sensors stays a hole. Reflection retains the existing lightness API; 999 is unavailable distance fallback, not a physical reading.

## Blocks and generated hardware support

`readRangeProgramValueV29(state, sensor)` accepts a stable range ID, short name, integer channel, or absent/Primary8 for the primary channel. `distanceProgramCodeV29(sensor, python)` and `lineProgramCodeV29(index, kind, python)` provide the matching source expression. Root owns introducing the selected `SENSOR` field and rear INDEX choices in Blocks definition, evaluator, palette, and reference.

Pass `robot` to existing `simpleCppSupportV16` for explicit spatial code. Its legacy output is unchanged when there is no layout. `spatialArduinoDistanceSupportV29(robot)` supplies complete overloads `distanceCm()` and `distanceCm(int trig,int echo)` for the current actual assigned pins. Root's Arduino expression must retain selected TRIG/ECHO rather than always emit the former no-argument call. PING uses only SIG; its ignored second legacy argument never reserves another pin. Sequential ultrasonic calls do not claim calibrated physical crosstalk performance.

The compiler recognizes only exact generated helper bodies (comments/whitespace may change). Its allowlist cache includes the real layout and is bounded. Unknown/tampered helpers fail closed. The separate Studio host bridge handles the added calls through existing upstream extension hooks; all original TypeScript and generated ASA JavaScript remain byte-identical and the official port check passes.

## Remaining controller integration

Root must connect the constructor action, capabilities for layouts with no legacy scalar sensor part, source signatures/observations, Blocks selected values, all Uno analog/digital aliases for rear line and range pins, full-project normalization/import/mount validation, HUD, and saved draft compatibility. Native UI/save/import/undo checks and final full CI are not covered by this isolated slice. No Sites/main publication or owner acceptance is claimed here.
