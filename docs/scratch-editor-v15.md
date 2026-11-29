# Scratch in ASA Robotics Studio v15

## What is native

The editor uses `scratch-blocks@2.1.19`, the same exact dependency pinned by
[ASA Lab](https://github.com/spikeal8-maker/asa-lab/blob/c63d19de69e63bcc9cb51e64ea35f3cabe600679/apps/web/package.json).
The blocks are actual Scratch SVG blocks with native connections, insertion
markers, draggable stacks, value slots, shadow inputs, variable fields, context
menus, undo and redo. The v14 HTML block cards are no longer rendered.

`assets/asa-lab-v15/source` contains the unchanged ASA source acquired from commit
`c63d19de69e63bcc9cb51e64ea35f3cabe600679`. Its commit author was verified as the
repository owner `spikeal8-maker`. The GitHub merge committer is `web-flow`.
`provenance.json` records the source paths, Git blob identifiers and SHA-256 hashes.
No ASA repository or server was changed.

The original 63 definitions, category colours, tooltip text, Scratch CLASSIC
renderer, pin shadows and Arduino Number/Boolean connection checker are reused.
The last two are significant: numeric pin slots can accept expressions and
Arduino numeric conditions can connect to Boolean slots while retaining their
round and hexagonal Scratch shapes. Text is not accepted into a numeric slot.

The robotics adapter adds eight native definitions:

- Wheel pair speed, stop, pusher angle.
- Pin mode (OUTPUT, INPUT, INPUT_PULLUP).
- Distance and line sensor reporters for the simplified mode.
- Manipulator joint target and gripper opening.

These are rendered by the same native Scratch engine.

## Execution and saved documents

`program.workspace.scratch` contains Scratch's own serialized workspace, including
block positions, disconnected blocks, variables, shadows and block IDs.
`program.workspace.setup` and `.loop` are its bounded executable representation.
The executable representation is **re-derived from native connections when a
native document is imported or normalized**. A stale accompanying command list
cannot make the robot run a different program from the visible connected blocks.
Only connected `asa_setup` and `asa_loop` stacks execute. Detached blocks remain
editable and are preserved in exported files.

Arduino and simplified modes retain separate workspaces. Legacy user-authored
C++ remains byte-for-byte in `cppCustom`, separately downloadable. Existing
projects without an explicit control mode retain their migration behavior; the
application creates new projects in Arduino mode.

The engine executes at most 128 instruction steps per simulation tick. Waits use
simulation time and preserve their remaining duration while paused. Infinite
loops and while loops cannot block the rendering thread. It supports the current
robot's pins, independent motors, distance and line sensor inputs, servo target,
monitor output, variables, math, comparisons, Boolean operators, repeat/while/for,
map/constrain/absolute value, and deterministic random integers.

The complete ASA block catalogue is visible in Arduino mode. Blocks for modules
that are absent from this fixed teaching circuit (LCD, NeoPixel, IR receiver and
others) do not claim to operate: execution stops the robot and names the missing
module. This is a robot-level pin adapter, not an AVR CPU emulator or an analogue
circuit solver.

The JSON download button exports `robot-program.asa.json` with
`format: "asa-robot-program"`, `version: 2` and both mode workspaces. The open
button validates that format and the block catalogue. Documents are limited to
1 MB; executable graphs are limited to 256 nodes and 8 nested levels.

## C++ and Python

The code tabs generate the same algorithm from connected blocks. Code is copied
or downloaded; text editing is intentionally not presented as an executing
Python/Arduino compiler. The simulation executes the block graph.

C++ targets the documented Arduino Uno teaching circuit. Generated examples are
syntax-checked with Arduino/Servo stubs. Timing, mechanical limits and electrical
connections still require calibration on a real build.

Python is the corresponding algorithm against the future `asa_robot` host API.
The exported Python passes syntax validation but is not automatically executed in
the browser, and it is not firmware for the Uno R3. An `asa_robot` Python runtime
is not bundled. A future ASA integration must provide that host API before
claiming standalone Python execution.

Manipulator command fields are `JOINT` 1–4 / `ANGLE` in degrees and `GRIPPER` in
percent. The runtime returns `armTargets` in degrees and `armGripper` in 0–1.
The main simulation advances the actual joints smoothly. Limits are:

| Joint | Minimum | Maximum |
|---|---:|---:|
| 1 | −90° | 90° |
| 2 | 0° | 85° |
| 3 | −60° | 85° |
| 4 | −90° | 90° |

The C++ arm example maps joints to Servo pins D3, D5, D6, D9 with angle offsets
90, 0, 90, 90. D10 controls the gripper from Servo angle 20 to 100. This is an
educational four-servo calibration example, not Dobot firmware.
`templateArmProgramV15(robotOrKind)` supplies the initial connected arm example.

## Rendering and offline operation

A workspace is mounted once and disposed when the view is destroyed. Telemetry
updates highlight the active block without rebuilding the SVG editor. Native
resizing runs only when the host dimensions change, when its mode becomes
visible, or when a user changes the palette.

ASA uses a flat always-visible flyout. Upstream ContinuousMetrics considers that
flyout an overlay. The application's fit command therefore computes the free
viewport to the right of the flyout, following ASA's code-panel centering
approach. It handles initial load, the toolbar fit button and native zoom reset.
On narrow views fit collapses the palette; the menu button and category buttons
reopen it.

Four original engine assets (`sprites.png` and the three zoom SVGs) are embedded
as data URLs. The engine, theme and assets do not require a CDN or external
network request. `qa/build-scratch-assets-v15.mjs` regenerates the definitions,
media module and source hashes from the retained originals and exact pinned
package. The production build embeds this dependency in the self-contained HTML.

## Verification

Run:

```sh
node --test qa/program-v14.test.mjs qa/program-scratch-v15.test.mjs
```

The native tests instantiate the real Scratch engine in a headless workspace
using Blockly's XML dependency injection. They cover all 63 original block IDs,
native connection and disconnection, Number/Boolean compatibility, template
round-trips with equal simulated drive outputs, preservation of IDs and layouts,
variable execution, bounded loops, missing hardware errors, arm clamping and
pause, C++ syntax, Python syntax and source hashes. They are not a browser drag
or visual test; the application's desktop/mobile UI is separately reviewed in
the live preview.
