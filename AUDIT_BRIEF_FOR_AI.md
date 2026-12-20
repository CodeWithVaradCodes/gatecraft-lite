# Audit Brief — GateCraft (Lite)

## 1. How to use this brief

- **Audience:** another AI auditor (or a human reviewer) evaluating this project.
- **Instruction:** report findings first, edit only if asked.
- **Required output format:** list findings grouped by area (core logic, UI/UX, persistence/import-export, repo hygiene/tests). For each finding state severity, evidence (file + function/line), and a concrete fix. If an area has no issues, explicitly state "No issues found".
- Flag any change to required IDs, required function names, or the JSON/data shape as **breaking**.

## 2. Project identity

- **Name:** GateCraft (Lite) — Script Wars 2026 Task 05 (digital logic simulator).
- **What it is:** a browser-based fixed-grid digital circuit workbench. Users place/drag/wire/delete logic gates, simulate feedback circuits with a double-buffered tick engine, and save/load circuits as JSON + localStorage autosave. The UI shell provides a component palette, an evaluation inspector, fit-to-view, a status pill with tick readout, Play/Pause/Step and a speed slider.
- **Repo:** https://github.com/CodeWithVaradCodes/gatecraft-lite
- **Branch / sync:** `main`.
- **Commit at brief generation:** `d1468da` ("Print registered test count so 58 (54 numbered + 2b/12a/12b/12c) is verifiable from the output"). The brief-update commit itself is a docs-only follow-up; use `git log -1 -- AUDIT_BRIEF_FOR_AI.md` for its own SHA.
- **Test count note:** the suite has 58 `t()` registrations - labels `1`-`54` plus the lettered variants `2b`, `12a`, `12b`, `12c` - so the highest numbered label (54) is not the number of tests. `node test.mjs` prints `PASS 58 FAIL 0 (58 registered)`.
- **How to run locally:** serve the folder with any static server (no build step), e.g. `python -m http.server 5173`. Verified: `http://localhost:5173/` returns HTTP 200.
- **How to run tests:** `node test.mjs` (Node.js, `node:assert` only).
- **Current test result (verified in this session):** **58 PASS / 0 FAIL, exit code 0.**
- **Deploy target:** GitHub Pages (legacy build from `main` root, `.nojekyll` present) at https://codewithvaradcodes.github.io/gatecraft-lite/ . Vercel also works as pure static hosting.

## 3. Hard rules / constraints (judge against these)

- Pure Vanilla HTML, CSS, JavaScript (ES2020+). No frameworks, no libraries, no build step, no CDN.
- Static deliverable deployable as-is.
- Architecture: logic in DOM-free ES modules (`engine.js` etc.) that take dependencies (clock, storage, message bus) as injected arguments, so the same file runs in Node for tests and in the browser. UI files only wire DOM events to core functions.
- Tests: a single `test.mjs` using `node:assert`. `node test.mjs` must print PASS/FAIL per test and exit non-zero on failure.
- Zero console errors/warnings: `<link rel="icon" href="data:,">` present; every localStorage read/write and JSON.parse wrapped in try/catch; anything loaded from storage validated.
- Stable ids/classes exactly as named in the task (graders may query them).
- Required engine API: `createCircuit()` with `addGate`, `removeGate`, `addWire`, `removeWire`, `toggle`, `compile`, `step`, `run`, `getState`, `exportJSON`, `importJSON`.
- Required gate types: AND, OR, NOT, XOR, NOR, NAND, TOGGLE, LED.
- Double-buffered tick evaluation; no recursion anywhere (including import and delete).
- Fixed 20px grid, SVG layers (wires under gates), gates as `<g>` with translate, 12px transparent hit path per wire for click-to-delete.
- Pointer events with capture; click vs drag threshold 4px; wiring state machine; Esc/empty click cancels; select + Delete/Backspace removes a gate.
- HIGH/LOW shown with colour AND line width AND pin fill.
- Toolbar: place components, Play/Pause/Step, speed slider (1–20 ticks/s, accumulator with max-ticks-per-frame guard), Export/Import JSON, autosave to localStorage (debounced 200ms on graph change, not per tick), presets: Half Adder, SR Latch (seeded), Ring Oscillator.
- Import errors shown in the UI.

## 4. Original requirements (condensed)

- Checkpoint 1 (150): place/drag/wire/delete AND/OR/NOT/XOR/Toggle Input/LED Output on a fixed grid; visually distinguish HIGH/LOW on wires, pins, LEDs.
- Checkpoint 2 (150): double-buffered tick simulation with Play/Pause/Step/Tick Speed; feedback circuits (SR-Latch, oscillator) simulate without stack overflow.
- Checkpoint 3 (100): export/import circuits as JSON, autosave to localStorage, at least 1 working preset (3 provided).
- Technical: no graph libraries; no naive recursive getOutput(); double-buffered tick loop; deleting a gate cleanly removes connected wires; zero console errors.
- README: screenshots/recording + Q1 (two-tick SR-latch walk-through with actual variables; what breaks without a second buffer) and Q2 (everything cleaned on gate delete; how ID clashes are prevented after import).

## 5. UI screenshots

Captured from the local app via in-app browser tools this session (viewport screenshots at 748x502): `screenshots/ui-main.png` (Half Adder), `screenshots/ui-sr-latch.png` (seeded SR latch), `screenshots/ui-running.png` (ring oscillator running, tick readout advancing). Console errors during capture: 0.

![Half Adder preset loaded (main view)](screenshots/ui-main.png)

![SR-Latch preset loaded (seeded, stable state)](screenshots/ui-sr-latch.png)

![Ring Oscillator running (Play mode, mid-run)](screenshots/ui-running.png)

## 6. Repository layout

| File | Lines | Role |
|---|---:|---|
| `index.html` | 111 | Static shell: toolbar, workspace SVG (`#board` > `#viewport` > SVG grid + `#wiresLayer`/`#gatesLayer`), inspector panel, transport bar; links `style.css`, loads `ui.js`; `data:,` favicon. No CDN fonts. |
| `style.css` | 280 | Dark IDE theme, toolbar/palette/inspector/transport styles, `.wire.high/.wire.low` state classes, narrow-screen layout (presets stay visible). |
| `engine.js` | 484 | DOM-free circuit core (ES module): graph model, dirty-graph compile, double-buffered step/run, import/export, ID safety, no recursion. |
| `clock.js` | 41 | Injected clock wrapper over `globalThis.setInterval/clearInterval` (no-op safe). |
| `storage.js` | 23 | Injected localStorage wrapper; try/catch on load/save/JSON. |
| `messagebus.js` | 37 | Injected pub/sub bus (`on/off/post`), pure JS. |
| `sim.js` | 154 | Frame-loop simulator (accumulator, 1–20 tps, `maxTicksPerFrame` guard, rAF/setTimeout, pause resets timestamp). |
| `render.js` | 496 | SVG renderer (DOM): gate icons, left inputs / right output per layout, wires with both-gate endpoints + non-scaling 12px hit paths, rubber band (single, replaced), pure exported geometry/value helpers. |
| `interaction.js` | 399 | Pointer/wiring/drag/delete interaction (DOM): pointer-capture lifecycle, click-click wiring, 4px threshold, `onSelect` for the inspector. |
| `ui.js` | 446 | UI orchestrator: renderer/sim/interaction wiring, presets, panel-aware fit-to-view, palette/inspector collapse, inspector sync, tick/run/speed readouts, autosave (+ pause and pagehide persistence), guarded import/export; exports pure `placementPosition`, `nextFreePlacement`, `evaluateImport`, `gateLayoutSize`, `computeFitViewBox`. |
| `test.mjs` | 1158 | Node `node:assert` tests (58). |
| `latch-demo.mjs` | 25 | CLI tick-table demo for the NOR SR latch. |
| `package.json` | 3 | `{"type":"module"}` for Node ESM resolution; no dependencies. |
| `README.md` | 210 | Docs + Q1/Q2 + screenshots. |
| `screenshots/*.png` | 3 files | UI captures referenced by README/brief. |

## 7. Architecture

```text
index.html (static shell, stable ids)
   -> ui.js (DOM wiring only)
        -> engine.js      (DOM-free graph + simulation)  <-- same file imported by test.mjs
        -> sim.js         (loop; rAF/setTimeout)          depends on engine.step()
        -> render.js      (SVG DOM rendering + pure helpers)
        -> interaction.js (pointer/keyboard DOM events) -> mutates circuit via engine API
        -> storage.js     (injected globalObj.localStorage)
        -> clock.js       (injected globalThis timer)
        -> messagebus.js  (injected pub/sub)

test.mjs / latch-demo.mjs (Node) -> engine.js, sim.js, render.js (pure helpers), interaction.js (fake DOM)
```

Dependency-injection points: `createStorage(globalObj)` (ui passes `window`), `createClock()`, `createMessageBus()`, `createSimulator({ engine, clock, maxTicksPerFrame, onFrame })`, `createRenderer({...callbacks})`, `createInteraction({ svg, renderer, circuit, onStatus, onChange, onSelect })`.

## 8. Core API / data-model contract

### Engine (`engine.js`)

`createCircuit()` returns:
- `addGate(type, opts?) -> id|null` (`opts: {x,y,on}`; `on` seeds output). IDs `"g" + counter`, collision-skipping and safe-integer guarded.
- `addGateWithId(id,type,x,y,on) -> gate|null` (strict: `g<number>` safe-integer id, finite numeric x/y, numeric 0/1 on).
- `removeGate(id) -> boolean` (removes gate, attached wires, wireByTo entries, runtime value; marks dirty).
- `addWire(fromPin, toPin) -> wireId|false`; `addWireWithId(id, from, to)` (preserves imported wire ids); `removeWire(id)`.
- `toggle(id) -> boolean` (only TOGGLE gates; flips value and writes both buffers immediately, or just the per-gate value when dirty).
- `moveGate(id,x,y)`.
- `compile() -> this` (rebuilds index arrays; seeds from latest per-gate values by id; sets `compiledDirty=false`).
- `step()` (double-buffered tick; swaps; syncs changed gate values only when a gate changed).
- `run(n)`, `getState()` (compiles when dirty; returns a copy), `getTick()`.
- `exportJSON() -> {v:1,nextId,gates,wires}` (gates include `out` and current `on`).
- `importJSON(str) -> {circuit, warnings[]}`.
- Also exposed: `isInputPin`, `isOutputPin` (LED is terminal -> false), `hasWireFor`, `setNextId`.

Data model:
- Gate: `{id,type,x,y,on}` in a `Map` (insertion order = state order).
- Wire: `{id,from,to}` in a `Map`; `wireByTo` maps input pin -> wire id.
- Pins: output `"<id>:out"`; inputs per type: AND/OR/XOR/NOR/NAND -> `in0,in1`; NOT/LED -> `in0`; TOGGLE -> none.
- Unconnected input reads `0` (`src = -1`). Self-loops allowed. One wire per input pin; outputs fan out.
- `evalGate` is a pure switch; TOGGLE/LED handled specially in `step()`.

Code essence (actual):
- `step()`: pass 1 computes `next[i] = evalGate(type, state[src0], state[src1])` for non-TOGGLE gates (TOGGLE preserved); pass 2 makes LED passive (`next[i] = next[srcOfInput]`); swaps `state/next`; syncs changed values into `values`/`gate.on`; `tickCount++`. No recursion.
- `compile()`: called lazily when `compiledDirty`; rebuilds `type[]/src0[]/src1[]/state/next` and per-id index maps, seeding each gate from `values`/`gate.on` (never from stale buffer positions).
- `removeGate()`: deletes gate/values and every wire referencing the gate id (also from `wireByTo`).
- `importJSON()`: JSON.parse in try/catch; schema (`v===1`, arrays); drops invalid/unknown/duplicate gates, non-`g<number>` ids, unsafe suffixes, non-finite coordinates, non-0/1 `on`, dangling wires, duplicate wire ids, duplicate input connections; warns instead of `console.error`; `nextId = max(maxNumericId+1, file.nextId)` with safe-integer clamping.

## 9. UI contract

Stable IDs (present in `index.html`): `#runDot`, `#runLabel`, `#tickReadout`, `#btnImport`, `#btnExport`, `#fileInput`, `#workspace`, `#board`, `#viewport`, `#wiresLayer`, `#gatesLayer`, `#inspector`, `#inspectorToggle`, `#inspectorChev`, `#inspectorBody`, `#inspStatus`, `#inspTick`, `#inspSel`, `#inspType`, `#inspInputs`, `#inspOutput`, `#btnAddAND`, `#btnAddOR`, `#btnAddNOT`, `#btnAddXOR`, `#btnAddToggle`, `#btnAddLED`, `#btnPresetHalfAdder`, `#btnPresetSR`, `#btnPresetRing`, `#btnFit`, `#btnStep`, `#btnPlay`, `#btnPause`, `#speedSlider`, `#speedReadout`, `#statusText`.

Classes: `.gate`, `.wire` (+ `.high`/`.low`), `.hit`, `.pin` (+ `.high`/`.low`), `.pin-hit`, `.rubber`, `.inspector`, `.floating-palette`. Data attributes: `data-gate-id`, `data-wire-id`, `data-pin`.

Wiring state machine (`interaction.js`): `idle` -> pointerdown on output pin -> `pickedOutput` (rubber band follows) -> click valid input pin -> `addWire()`, idle. Esc / empty canvas cancels. Normal pointerup clears `activePointerId`, so the implicit `lostpointercapture` after release is ignored and pending wiring survives; an unexpected `lostpointercapture` while a pointer is active cancels. `pointercancel`/window blur clear stale state. Gate click selects (and reports via `onSelect`); TOGGLE click toggles; drag >4px moves on the 20px grid; Delete/Backspace removes the selected gate.

Rendering (`render.js`): every render clears and rebuilds both layers from `getGates/getWires/getValues`; wires under gates; each gate is `<g transform="translate(x,y)" data-gate-id>` with a per-type layout (`layoutFor`): inputs on the left edge, output on the right edge (LED has no output pin; TOGGLE has no inputs). Wire stroke colour+width come from the source value (`class="wire high|low"` plus attributes). Each wire has a transparent 12px `.hit` path sharing the visible path's `d`; hit paths and pin hit rings use `vector-effect: non-scaling-stroke` so they stay usable at any zoom. The 20px dot grid is an SVG pattern in user space (scales with the viewBox). The rubber band replaces the previous one.

Simulation/UI (`ui.js`): `createSimulator` with `maxTicksPerFrame: 5`; speed slider 1–20 with readout; Play/Pause/Step with run-state pill and tick readout; `onFrame` renders and syncs readouts (no autosave per tick); autosave debounced 200ms on graph change and persisted once on Pause; storage load validates shape before import; import warnings/errors surface in `#statusText`; fit-to-view button (and `0` shortcut) sets the SVG viewBox around the gates, fitting into the free canvas area left by the palette/inspector/bottom bar; palette and inspector are collapsible. `placementPosition`, `gateLayoutSize` and `computeFitViewBox` are exported pure helpers.

## 10. Tests

Command: `node test.mjs` (exit 0 on pass, exit 1 on any failure). Latest verified output: `PASS 50 FAIL 0` (exit 0).

Coverage groups:
- 1–8: NOR/OR-NOT latch feedback, metastability, seeded hold, in-place counter-example (with asserted engine sequence), half-adder truth table, NOT self-loop.
- 9: gate deletion removes attached wires only.
- 10: import nextId rule.
- 11: 100,000 ticks of a 500-gate AND chain (499 wires) < 2s, no stack overflow.
- 12a–c: export/import round-trip; corrupted JSON; drops of unknown types/dangling/duplicate inputs.
- 13–16: dirty-graph invalidation on add gate/wire/remove gate/wire.
- 17–19: runtime state persistence through export/import and compile.
- 20: simulator pause/resume does not accumulate paused time (fake clock).
- 21: g<number> id + nextId validation.
- 22a–b: wire id preservation after deleting a middle wire; duplicate wire ids.
- 23: wire HIGH/LOW styling via classes (colour and width differ, no static base override).
- 24: pin separation (inputs left, output right; LED has no output) + wire endpoints from both gates x/y.
- 25: unconnected input reads LOW.
- 26–30: pointer-capture lifecycle, click-click wiring, unexpected loss, cancel, interrupted drag, Escape (fake-DOM harness).
- 31–35: toggle persistence across dirty-graph recompilation sequences and export.
- 36–38: invalid `on`, invalid coordinates, unsafe ids/nextId.
- 39: imported wire ids + auto sequence continuation.
- 40: LED cannot be a wire source (engine + import).
- 41: `toggle()` rejects non-TOGGLE gates.
- 42–43: MAX_SAFE_INTEGER gate/wire id counter boundaries.
- 44: `addGate()` rejects invalid `on` values (same strict rule as import).
- 45: default placement spacing keeps connectors and gate bodies from colliding.
- 46: fit-to-view math (empty, single, negative, large, zoom cap, offset panel area).
- 47: import guard rejects `{}`, `null`, `[]`, wrong version, non-array gates/wires and a fully-rejected non-empty gate list; accepts a valid empty v1 circuit.
- 48–49: placement after the Half Adder / SR Latch presets never overlaps existing gates.
- 50: imported gates at default placement locations are avoided.
- 51: 35 placements are unique and non-overlapping (no six-row wraparound).
- 52: placement fallback outside the circuit bounding box when all scanned slots are occupied.
- 53: UI theme is dark (`color-scheme: dark`, dark background luminance) per Task 05.
- 54: preset panel stays reachable on narrow screens (not hidden).
- Test 11 is best-of-3 timed runs (wall-clock is machine-dependent); the tick-count assertion covers all three runs.

## 11. Recent fixes (regression targets)

- **Pointer capture cancelled click-click wiring:** `lostpointercapture` cancelled `pickedOutput` after normal release. Fix: `pointerup` clears `activePointerId`; `lostpointercapture` cancels only when a pointer is still active; pointercancel/blur clear stale state; cancelled drags persist via `onChange`.
- **Dirty-graph toggle lost:** `compile()` restored stale buffer values over newer toggles. Fix: seed from authoritative `values`/`gate.on`.
- **Stacked rubber bands:** `rubber()` appended a path per pointer move without removing the old one. Fix: replace previous band (both renderer generations).
- **Unsafe ID counter boundary:** `g`/`w` at MAX_SAFE_INTEGER could make the next-id counter unsafe. Fix: safe-integer guards, collision-skipping generators, import warning + generator reset.
- **LED as wire source:** LED `:out` was accepted as an output pin, making LED->LED order-dependent. Fix: `isOutputPin` rejects LED; renderer omits the LED output pin; import drops such wires.
- **`toggle()` accepted any gate:** now TOGGLE-only.
- **Test 6 sequence was computed but never asserted** (and was numeric, not strings): now asserted `['11','00','11','00']`.
- **Test 11 title claimed a random graph** but builds an AND chain: renamed.
- **v2 UI branch reverted backend logic:** the `ui-v2-static` branch carried an older engine/interaction/sim. Merged by taking UI files only (index/styles/ui/render) and keeping the hardened engine/sim/interaction, restoring the helper exports and rubber fix in the new renderer.
- **Mojibake/BOM in extracted UI files:** re-extracted from raw UTF-8 bytes; no CDN font links remain.
- **CSS grid did not scale with the viewBox:** moved the 20px dot grid into the SVG (pattern, `userSpaceOnUse`) so it stays aligned with logical coordinates when zooming.
- **Hit targets shrank when zoomed out:** wire hit paths and pin hit rings now use `vector-effect: non-scaling-stroke` (12px corridor, 14px pin ring).
- **Floating panels blocked gate editing:** palette is collapsible (title click) and Fit now fits into the free canvas area left by the palette/inspector/bottom bar.
- **`addGate()` normalized truthy `on` values:** now rejects anything that is not numeric 0/1, and `createGate` treats only `1` as HIGH.
- **Malformed import could erase the circuit:** `loadFromJsonText()` adopted the engine's empty circuit for payloads like `{}`, `null`, `[]` or `{v:2}` and the autosave then overwrote the saved work. Fix: pure `evaluateImport()` validates the top-level schema before adoption; invalid files change nothing.
- **Placement overlapped loaded gates and wrapped after 30 components:** fixed with `nextFreePlacement()` (scans slots against the current circuit) and unbounded rows.
- **Import/preset left a stale zoomed viewBox:** `adoptCircuit(..., { fit: true })` now fits after loading.
- **Pending autosave lost on page close:** `pagehide` flushes the debounce and persists once.
- **Inspector self-call:** `syncInspector()` no longer calls itself when the selected gate disappears (direct clear).
- **Light theme deviated from Task 05's dark-mode requirement:** converted the shell to a dark IDE palette (renderer gate colours were already dark-oriented); grid dots darkened.
- **Preset panel hidden on narrow screens:** kept visible as a compact panel; the inspector auto-collapses at <980px so they don't overlap.
- **Placement fallback could still collide in an extreme circuit:** after 2,000 occupied slots it now places to the right of the circuit's bounding box (also right of all wire endpoints), which cannot overlap.

Look-alike areas to re-check: pin positions are per-type layout constants, import merge-vs-replace semantics, autosave timing, panel layout at very small viewports, dark-theme contrast of hardcoded colours.

## 12. Intentional deviations & judgment calls

- `step()` (not `stepSimulation`) is the required API name; README maps the challenge example to it.
- Extra engine methods (`moveGate`, `isInputPin/isOutputPin/hasWireFor/setNextId/addGateWithId/addWireWithId`, `getTick`) are additive.
- `toggle()` semantics: flip 0<->1, TOGGLE gates only, both buffers written immediately (release = toggle again).
- LED is passive and a terminal output (no usable output pin).
- Missing (undefined) `x`/`y`/`on` in imported gates default to 0; present-but-invalid values are rejected.
- Three presets (Half Adder, SR Latch seeded, Ring Oscillator) exceed the minimum of one.
- Placement is button-based (staggered grid in `ui.js`), then gates are draggable; no palette drag ghost.
- SR latch symmetric `00` start oscillates `11,00,...` — documented and asserted, not "fixed".
- Interaction regressions are fake-DOM tests in Node; real-browser wiring was verified separately with the in-app browser using real input events.
- No Hand tool exists; only the Fit control (per the current UI).

## 13. Audit checklist

### Core logic
- [ ] Required API present and runs in Node.
- [ ] `step()` double-buffered, no recursion; TOGGLE zero-delay; LED passive.
- [ ] Dirty-graph invalidation on every topology mutation; runtime values preserved by id.
- [ ] `removeGate()` removes all attached wires (no dangling entries).
- [ ] `importJSON()` validates ids/coords/on/nextId/wires; returns warnings; no `console.error`.
- [ ] LED cannot be a wire source; `toggle()` only on TOGGLE.
- [ ] ID counters guard against unsafe integers.
- [ ] Feedback circuits don't overflow.

### UI / browser behavior
- [ ] Page loads with zero console errors (favicon present, no CDN).
- [ ] 20px grid; wires layer under gates layer.
- [ ] Place/drag/wire/delete gates; wiring click-click; Esc/empty click cancels; 4px threshold.
- [ ] HIGH/LOW distinct by colour, width and pin fill.
- [ ] Play/Pause/Step and speed slider work; feedback circuits animate; inspector and tick readout update.
- [ ] Fit-to-view works.
- [ ] Export/import round-trips; import errors shown in the UI.
- [ ] Autosave restores after reload; persists once on pause.
- [ ] Presets load: Half Adder, SR Latch (seeded), Ring Oscillator.

### Repo / hygiene
- [ ] `node test.mjs` passes (58/58) and exits non-zero on failure.
- [ ] No frameworks/CDN/build step/runtime dependencies.
- [ ] Required stable IDs present.
- [ ] README includes tick loop (with dirty-graph recompilation), JSON schema, import validation, pointer lifecycle, Q1, Q2, screenshots.

**Rule:** for each area, explicitly state "no issues found" if none are found. Flag any ID/function/data-shape change as breaking.

## 14. Appendix: README (verbatim)

# GateCraft (Lite) — Script Wars 2026

A vanilla HTML/CSS/JS digital logic simulator (no frameworks, no build step, no CDN). Deploy as static files (GitHub Pages or Vercel).

## Run locally

```bash
# static serve (any static server works)
npx serve .
# or: python -m http.server 5173
```

Open `http://localhost:5173`.

## Tests

```bash
node test.mjs
```

58 tests (58 PASS / 0 FAIL, exit 0): engine semantics, runtime persistence, import validation and import-guard rejection, counter boundaries, simulator pause/resume, pin/wire geometry, placement spacing after presets and fallback, fit-to-view math, dark-theme/narrow-screen CSS, and interaction pointer-capture lifecycle (via a fake-DOM harness). Prints `PASS/FAIL` per test and exits non-zero on failure. No test framework or external dependency (`node:assert` only). Also:

```bash
node latch-demo.mjs
```

Prints the NOR SR-latch tick table (screenshot-friendly for the README).

## What it does

- Fixed 20px-grid SVG workspace (`#board` with `#wiresLayer` under `#gatesLayer`); the dot grid is drawn inside the SVG in user units so it stays aligned with the logical grid when zooming. UI shell: component palette, evaluation inspector (selected gate, inputs, output), fit-to-view control and a status pill with tick readout. The palette and inspector can both be collapsed, and Fit only uses the free canvas area they leave.
- Place/drag/delete gates: **AND, OR, NOT, XOR, Toggle Input, LED Output** (engine also supports NOR/NAND for real latches).
- Wire by clicking an output pin, then an input pin (rubber-band preview). Esc / empty click cancels.
- Delete a wire by clicking it (12px transparent hit path). Select a gate and press Delete/Backspace to remove it.
- HIGH/LOW shown by **colour + line width + pin fill**.
- Double-buffered tick simulation with **Play / Pause / Step** and a speed slider (1–20 ticks/s, accumulator with a max-ticks-per-frame guard).
- Export/Import JSON, autosave to `localStorage` (debounced 200ms on graph changes, persisted once on pause and flushed on `pagehide`, never per tick). Invalid import files are rejected before they can replace the board or the saved circuit.
- Presets: **Half Adder**, **SR Latch (seeded)**, **Ring Oscillator**.

## Files

- `index.html` / `style.css` — static shell (no CDN, favicon is `data:,`).
- `engine.js` — DOM-free core (ES module). The same file runs in Node (`node test.mjs`) and in the browser.
- `clock.js`, `storage.js`, `messagebus.js` — injected dependencies (clock, storage, message bus).
- `sim.js` — tick loop (accumulator, `maxTicksPerFrame` guard, 1–20 ticks/s).
- `render.js` — SVG renderer (gates as `<g transform="translate(x,y)">`).
- `interaction.js` — pointer events + wiring state machine.
- `ui.js` — DOM wiring / toolbar / presets / autosave.
- `test.mjs` — 58 node:assert tests (engine, geometry, fit math, placement, import guard, theme CSS, interaction harness). `latch-demo.mjs` — CLI tick-table demo.

## Tick loop (double-buffered, feedback-safe)

The simulation is **discrete and double-buffered** — there is no recursion (no recursive `getOutput()`), so feedback loops cannot overflow the stack.

Core function: `step()` in `engine.js` (compiled by `compile()`).

```js
// engine.js — step() (simplified)
function step() {
  if (compiledDirty || !this.state) this.compile(); // lazy recompile
  const s = this.state;      // previous tick (read-only during evaluation)
  const n = this.next;       // next tick (write-only during evaluation)
  const ty = this.type, src0 = this.src0, src1 = this.src1;

  // Pass 1: every gate reads ONLY the previous tick's state.
  for (let i = 0; i < s.length; i++) {
    const t = ty[i];
    if (t === 'TOGGLE') { n[i] = s[i]; continue; } // zero-delay source, preserved
    const a = src0[i] >= 0 ? s[src0[i]] : 0;        // -1 = unconnected = 0
    const b = src1[i] >= 0 ? s[src1[i]] : 0;
    n[i] = evalGate(t, a, b) ? 1 : 0;
  }
  // Pass 2: LED is passive — copies its input's NEW value (no extra delay).
  for (let i = 0; i < n.length; i++) {
    if (ty[i] === 'LED') { const si = src0[i]; n[i] = (si >= 0) ? n[si] : 0; }
  }
  // swap buffers
  const tmp = s; this.state = n; this.next = tmp;
  // keep the authoritative per-gate values in sync (only when a gate changed)
  if (changedAny) {
    for (let i = 0; i < this.state.length; i++) {
      const nv = this.state[i], g = compiledGates[i];
      if (g.on !== nv) { g.on = nv; values.set(compiledIds[i], nv); }
    }
  }
  tickCount++;
}
```

A settled tick (no gate changed) skips the value-sync scan entirely, which keeps 100,000-tick runs fast.

Key model decisions (match the engine/tests):
- Gates are compiled into index arrays: `type[]`, `src0[]`, `src1[]` (`-1` = unconnected = `0`) and two `Uint8Array`s `state`/`next`. Wires carry no state; a wire value is the source gate's output.
- **TOGGLE** is a zero-delay source: `toggle(id)` flips the value and writes both buffers immediately (or just the per-gate value when the graph is dirty). **LED** is passive (displays its input's current value, no delay).
- `compile()`/`step()`/`importJSON()`/delete are all iterative (no recursion).
- Self-loops are allowed. An input pin accepts at most one wire; an output fans out.

### Dirty-graph recompilation

- Every topology mutation (`addGate`, `addGateWithId`, `addWire`, `addWireWithId`, `removeWire`, `removeGate`) sets `compiledDirty = true`.
- `getState()` and `step()` call `compile()` only when dirty (or not compiled yet).
- `compile()` rebuilds `type[]`, `src0[]`, `src1[]`, `state`, `next`, `compiledIds`, `compiledGates`, `compiledIndex` from the live graph, seeding each gate from its **latest per-gate runtime value** (`values` Map / `gate.on`, which are updated after every tick and by `toggle()`). Stale `state` buffer values are never used to override newer runtime changes (e.g. a toggle made while the graph was dirty).
- `values`/`gate.on` are authoritative: synchronized after every completed tick (changed gates only) and by `toggle()`, so `exportJSON()` always captures current outputs even without a recompile.

The UI tick loop (`sim.js`, `createSimulator`) uses an accumulator at 1–20 ticks/s with a `maxTicksPerFrame` guard so the tab can't spiral. `stop()` resets the previous-frame timestamp, so a long pause is not accumulated on resume (the fractional sub-tick accumulator is preserved). Pausing the UI persists the circuit to `localStorage` once.

## Interaction: wiring and the pointer-capture lifecycle

`interaction.js` implements the wiring state machine:

- `idle` → pointer down on an **output** pin → `pickedOutput` (rubber-band preview follows the pointer) → click a valid **input** pin → `addWire()`, back to `idle`.
- Wiring is click-to-click (two separate press/release gestures), not press-drag-release. Escape, an empty-canvas click, `pointercancel`, or window blur cancels it.
- `pointerdown` captures the pointer on the `<svg>` (`setPointerCapture`), so moves keep arriving even outside the pin.
- **Normal release:** `pointerup` clears `activePointerId`; the browser then implicitly releases capture and emits `lostpointercapture`. That event is ignored because no pointer is active, so the pending `pickedOutput` survives the first click.
- **Unexpected capture loss:** if `lostpointercapture` arrives while `activePointerId` is still set (capture lost mid-gesture), the gesture is cancelled safely. `pointercancel` and window blur also cancel and clear stale pointer state; a cancelled drag persists any already-made gate movement through `onChange`.
- 4px click-vs-drag threshold; dragging a gate snaps it to the 20px grid (`moveGate`). Delete/Backspace removes the selected gate (and all attached wires).
- Wire and pin hit targets use `vector-effect: non-scaling-stroke`, so they stay usable (12px wire corridor, 14px pin ring) when fit-to-view zooms out.
- Default placement is a staggered 5-column grid with 100px horizontal / 80px vertical spacing that grows without wrapping, so adjacent components' connector hit areas never collide and slots never repeat (`placementPosition()` in `ui.js`, tested).
- `nextFreePlacement()` skips occupied slots, so placing components after loading a preset or importing a circuit never overlaps existing gates (tested for Half Adder, SR Latch, imports and 35 sequential placements).

## JSON schema

```json
{
  "v": 1,
  "nextId": 5,
  "gates": [
    { "id": "g1", "type": "TOGGLE", "x": 60, "y": 60, "out": "g1:out", "on": 0 },
    { "id": "g3", "type": "NOR",    "x": 220, "y": 80, "out": "g3:out", "on": 1 }
  ],
  "wires": [
    { "id": "w1", "from": "g1:out", "to": "g4:in0" }
  ]
}
```

- `v` must be `1`. `gates`/`wires` are arrays.
- Gate: `id` (`"g<number>"`), `type` (`AND|OR|NOT|XOR|NOR|NAND|TOGGLE|LED`), `x,y` (number), `out` (`"<id>:out"`), `on` (0/1, the saved output value so a latch reloads holding its state).
- Wire: `id`, `from` (`"<gateId>:out"`), `to` (`"<gateId>:in0|in1"`). An input accepts at most one wire.

### Import validation and ID safety

`importJSON(str)` (`engine.js`) returns `{ circuit, warnings[] }` and never calls `console.error`:

- **Gate state:** `on` must be the numeric value `0` or `1`. Strings (`"0"`, `"1"`), booleans, `null` and other numbers are rejected with a warning (no truthy string can become HIGH). A missing `on` defaults to `0`.
- **Coordinates:** `x`/`y` must be finite numbers when present; `NaN`, `Infinity`, `null` (what NaN becomes in JSON) and strings are rejected with a warning instead of being coerced to `0`. Missing coordinates default to `0` for legacy files.
- **Gate IDs:** must match `g<number>` with a safe-integer suffix; unsafe numbers are rejected. Duplicate IDs are dropped.
- **`nextId`:** must be a positive safe integer (`Number.isSafeInteger`); otherwise it is warned about and recomputed. Effective rule: `nextId = max(max numeric gate id + 1, file.nextId)`, so new gate IDs can never collide with imported ones.
- **Wire records:** IDs must be non-empty strings, duplicates are rejected, dangling endpoints and duplicate input connections are dropped, and valid imported wire IDs are preserved exactly (the auto-ID sequence continues after the max imported `w<number>`).
- Corrupted JSON or a wrong schema (`v !== 1`, non-array gates/wires) returns warnings and an empty circuit.

## Q1 — SR latch, two ticks (and why double-buffering matters)

Reference: `step()` in `engine.js` (above). Latch built as `NOR(R, Qb) -> Q`, `NOR(S, Q) -> Qb` with `TOGGLE` sources S,R (see `buildPresetSR()` in `ui.js` and the `norLatch()` helper in `test.mjs`).

**Reset-state walk-through (matches the engine):** start seeded `Q=0, Qb=1, S=0, R=0` (state `[S,R,Q,Qb] = [0,0,0,1]`). Press S = `toggle(S)` which flips S and writes both buffers immediately, so the state becomes `[1,0,0,1]`.

> Note: this walk-through is a **separate reset-state example**. The UI's SR-Latch preset (`buildPresetSR()` in `ui.js`) is seeded the other way (`Q=1, Qb=0`), which is also a valid stable latch state and simply holds until S/R are toggled.

- **Tick 1 (`step()`):** reads only the previous buffer `[1,0,0,1]`. `Q = NOR(R,Qb) = NOR(0,1) = 0`. `Qb = NOR(S,Q) = NOR(1,0) = 0`. S/R preserved as TOGGLEs. Next = `[1,0,0,0]` → **(Q,Qb) = 0,0**. Buffers swap.
- **Tick 2 (`step()`):** reads `[1,0,0,0]`. `Q = NOR(R,Qb) = NOR(0,0) = 1`. `Qb = NOR(S,Q) = NOR(1,0) = 0`. Next = `[1,0,1,0]` → **(Q,Qb) = 1,0**. The latch has set.

This is exactly what `latch-demo.mjs` / `test.mjs` exercise (see test 2: after the natural oscillation from zeros, `S=1` yields `10` and it holds after release).

**What would break with a single buffer (in-place updates)?** Order-dependence. `test.mjs` test 6 documents the counter-example: two cross-coupled inverters A,B evaluated in-place from `(0,0)` give `10` if evaluated A then B, but `01` if evaluated B then A — because the second gate reads the *already-updated* value of the first. The double-buffered `step()` computes every `next[i]` from the same immutable `state[]` snapshot and only then swaps, so the result is independent of gate order. A naive recursive/in-place evaluator would also recurse forever on feedback cycles; `step()` never recurses.

## Q2 — Deleting a gate (cleanup) and ID safety on import

Reference: `removeGate(id)` in `engine.js`, and `interaction.js` / `ui.js`.

**When I delete a gate that has 3 wires attached, what gets cleaned up:**

1. **Engine state (graph):** `removeGate(id)` deletes the gate from the `gates` Map, removes it from `values`, then iterates `wires` and deletes **every wire whose `from` or `to` references that gate**, also deleting each from `wireByTo` (the input-pin index). No dangling wire references remain (test 9 asserts: 3 wires attached to the AND removed, exactly the 1 unrelated wire remains, and every remaining wire’s endpoints still resolve to real pins).
2. **Compiled/sim arrays:** the compiled `state/next/type/src0/src1` are rebuilt from the graph on the next `compile()`/`step()` (the engine recompiles from the live graph; no stale indices are kept).
3. **On-screen (SVG):** `interaction.js` calls `onChange()` after `removeGate()`, which triggers `ui.js` `refresh()` → `renderer.render()`. `render()` clears and rebuilds the SVG layers from the current circuit (`getGates/getWires/getValues`), so the gate’s `<g>` and all its wire lines/hit paths disappear. The rubber-band is cleared on cancel/delete paths.
4. **Interaction state:** the selection is cleared (`selectedGateId = null`) and pending wiring is reset (`resetWiring()` clears the rubber band / picked-output state).
5. **Persistence:** `refresh()` schedules a debounced (200ms) autosave to `localStorage` (`gatecraft-autosave`) via `storage.js` (all storage JSON wrapped in try/catch). Autosave is on graph change, not per tick.

**How IDs don’t clash after importing a saved JSON and then placing a new gate:**

- Gates get ids `"g" + nextIdVal++` (`addGate`). On import, `importJSON()` scans imported gate ids for the max numeric value and computes `base = max(maxNumericId + 1, file.nextId)`, then sets the circuit’s counter via `setNextId(base)`. (See test 10: file has `nextId=3` but max id `g12` → next placed gate is `g13`.) This guarantees imported IDs are preserved exactly and any newly placed gate gets a fresh, non-clashing id.

## Notes / deviations

- `toggle(id)` only accepts TOGGLE gates; it flips (0↔1) and writes both buffers immediately (zero-delay source). Release = toggle again.
- LED is a terminal output indicator: it has an input pin but no usable output pin, so it can never be the source of a wire (keeps simulation order-independent).
- The NOR SR latch symmetric all-zero start oscillates `11 00 11 00…` (documented, not “fixed”) because both NORs read the same previous-tick snapshot.
- Test 6’s in-place counter-example is demonstrated as a small local single-buffer simulation (order-dependent) alongside the engine’s order-independent double-buffer result.
- Missing (undefined) `x`/`y`/`on` in imported gates default to `0`; present-but-invalid values are rejected (see import validation). This keeps old saved files loadable.
- `addGate()` applies the same strict `on` rule as import: only numeric `0`/`1` (a truthy string like `"0"` is rejected, never HIGH).
- Fit-to-view is panel-aware (it fits into the canvas area left free by the palette/inspector/bottom bar), and the palette title is clickable to collapse it.
- The UI uses a dark IDE theme (matching the Task 05 tech-stack description) with the v2 layout. On narrow screens the preset panel stays visible (compact) and the inspector auto-collapses so the two never overlap.
- Component placement is button-based (staggered grid positions), then gates are draggable. There is no drag-from-palette ghost.
- Node server for local hosting: a dependency-free `node` static server was used during development.

## Demo / screenshots

Captured from the local app (`http://localhost:5173/`) via browser tools (viewport screenshots; console errors: 0).

![Half Adder preset loaded (main view)](screenshots/ui-main.png)

![SR-Latch preset loaded (seeded, stable state)](screenshots/ui-sr-latch.png)

![Ring Oscillator running (Play mode, mid-run)](screenshots/ui-running.png)

CLI tick table (also screenshot-friendly):

```bash
node latch-demo.mjs
```
