# SENSOR fixed Electronics diagram v29

## Observed defect and bounded repair

At base `cabc80d55a409aade8e894f4f630c38437f4290d`, a valid four-PING/two-front/two-rear layout has line indices0,1,3,4. The diagram instead iterated dense indices0..4 and its Uno pad map stopped at A2. Its actual `circuitLayoutV14` call threw `Cannot read properties of undefined (reading '0')`; it also rendered one fixed HC/PING range block irrespective of spatial channels.

Only `src/electronics-view-v14.js` changes product behaviour. Existing legacy wheel and arm layouts retain their component/wire/net/routing fields, independently compared against exact Git base for10 fixtures. The existing router and embedded artwork remain byte-identical. Additional Uno D2/D11/A3/A4/A5 endpoints are checked against the actual SVG pad centres, not guessed screen coordinates.

Explicit layouts produce one labelled component per actual range or line channel, with stable IDs. HC uses its assigned TRIG/ECHO, PING one SIG, and rear line uses A3/A4 with no phantom A2. The diagram handles all legal digital/analog allocated pins, mixed types, missing and disconnected channels. It routes actual signals plus the existing logical 5V/common-ground rails; this remains a fixed logical diagram without current or voltage-sag solving. Invalid channels display errors and no active fabricated net. The eight-PING fixture is maximum netlist stress, not physical manufacturing approval.

Existing click/keyboard delegation still returns `kind:'part'` and `id:'sensor'` or `id:'line-sensor'`, adding `sensorChannelId` and line-only `sensorIndex` for an addressable controller selection. Native DOM targets carry `data-sensor-channel`, with individual ARIA labels. The controller may use the additional selection metadata; old callbacks remain valid. Structural layout edits invalidate the SVG signature. Live sensor/drive telemetry preserves SVG element identity and keyboard focus; no new renderer loop, listener family or timer is introduced.

The explicit diagram expands its viewBox to fit additional component rows. Tests verify finite orthogonal routes inside the viewBox, no routes through unrelated component bodies, and no component body overlap. These are geometry/data checks; real browser label readability, miniature/mobile scale, mouse/touch interaction and integration selection are root's separate native UI stage.

## Verification

- New spatial electronics10 and existing electronics4 Node cases:14/14 PASS.
- Adjacent analog, power, program and robot-sensor profiles:45/45 Node cases PASS.
- Six emitted canonical reports contain78 internal report checks,0 failures and74 fresh source bindings. This is separate from the59 Node case count.
-10 legacy wheel/arm layout equivalence fixtures PASS; original artwork/router and all model/physics/compiler/shared controller source remain equal to base.
- Preflight observed remote main bc944c4827e3ddc0b57444752cc4628d5f1a9dc2. Its only dirty input was a preserved, authorized controller-owned surfaces map copy; classification is saved. The final planned path verification includes that context but excludes it from this agent's staged source diff.

Independent review, exact final integration CI, browser readability and publication remain separate. The source/report snapshot is from this isolated checkout; root will recheck report bindings after integrating concurrent shared code.
