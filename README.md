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

60 tests: `node test.mjs` prints `PASS 60 FAIL 0 (60 registered)` and exits 0. Coverage: engine semantics, NOR/NAND truth tables, a hand-built 2-NOR latch, runtime persistence, import validation and import-guard rejection, counter boundaries, simulator pause/resume, pin/wire geometry, placement spacing after presets and fallback, fit-to-view math, dark-theme/narrow-screen CSS, and interaction pointer-capture lifecycle (via a fake-DOM harness). Prints `PASS/FAIL` per test and exits non-zero on failure. No test framework or external dependency (`node:assert` only). Also:

```bash
node latch-demo.mjs
```

Prints the NOR SR-latch tick table (screenshot-friendly for the README).

## What it does

- Fixed 20px-grid SVG workspace (`#board` with `#wiresLayer` under `#gatesLayer`); the dot grid is drawn inside the SVG in user units so it stays aligned with the logical grid when zooming. UI shell: component palette, evaluation inspector (selected gate, inputs, output), fit-to-view control and a status pill with tick readout. The palette and inspector can both be collapsed, and Fit only uses the free canvas area they leave.
- Place/drag/delete gates: **AND, OR, NOT, XOR, NOR, NAND, Toggle Input, LED Output** (NOR/NAND make real 2-gate SR latches buildable).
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
- `test.mjs` — 60 node:assert tests (engine, NOR/NAND truth tables, hand-built latch, geometry, fit math, placement, import guard, theme CSS, interaction harness). `latch-demo.mjs` — CLI tick-table demo.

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

![Hand-built NOR latch (no preset): S/R toggles and two cross-coupled NOR gates, Q held HIGH after S released](screenshots/ui-nor-latch.png)

CLI tick table (also screenshot-friendly):

```bash
node latch-demo.mjs
```
