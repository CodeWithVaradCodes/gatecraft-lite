# Audit Brief — GateCraft (Lite)

## 1. How to use this brief

- **Audience:** another AI auditor (or a human reviewer) evaluating this project.
- **Instruction:** report findings first, edit only if asked.
- **Required output format:** list findings grouped by area (core logic, UI/UX, persistence/import-export, repo hygiene/tests). For each finding state severity, evidence (file + function/line), and a concrete fix. If an area has no issues, explicitly state "No issues found".
- Flag any change to required IDs, required function names, or the JSON/data shape as **breaking**.

## 2. Project identity

- **Name:** GateCraft (Lite) — Script Wars 2026 Task 05 (digital logic simulator).
- **What it is:** a browser-based fixed-grid digital circuit workbench. Users place/drag/wire/delete logic gates, simulate feedback circuits with a double-buffered tick engine, and save/load circuits as JSON + localStorage autosave.
- **Repo:** https://github.com/CodeWithVaradCodes/gatecraft-lite
- **Branch / sync:** `main`, up to date with `origin/main` (verified this session: `git status` clean, `git remote -v` matches).
- **Commit at audit time:** `69cfe67` ("Add README with tick loop, schema, and Q1/Q2 answers") on top of `06a0e39` ("Add GateCraft Lite logic simulator (Phase 1+2)").
- **How to run locally:** serve the folder with any static server (no build step). Verified this session: `node` static server on `http://localhost:5173/` returned HTTP 200. Example: `npx serve .` or `python -m http.server 5173`.
- **How to run tests:** `node test.mjs` (Node.js, uses `node:assert` only). Current result (verified this session): **PASS 15 / FAIL 0**, exit code 0.
- **Deploy target:** static site (Vercel) — `index.html` + `style.css` + JS modules.

## 3. Hard rules / constraints (judge against these)

- Pure Vanilla HTML, CSS, JavaScript (ES2020+). No frameworks, no libraries, no build step, no CDN.
- Static deliverable deployable to Vercel as-is.
- Architecture: logic in DOM-free ES modules (`engine.js` etc.) that take dependencies (clock, storage, message bus) as injected arguments, so the same file runs in Node for tests and in the browser. UI files only wire DOM events to core functions.
- Tests: a single `test.mjs` using `node:assert`. `node test.mjs` must print PASS/FAIL per test and exit non-zero on failure.
- Zero console errors/warnings: `<link rel="icon" href="data:,">` present; every localStorage read/write and JSON.parse wrapped in try/catch; anything loaded from storage validated.
- Stable ids/classes exactly as named in the task (graders may query them).
- Required engine exports/names: `createCircuit()` with `addGate`, `removeGate`, `addWire`, `removeWire`, `toggle`, `compile`, `step`, `run`, `getState`, `exportJSON`, `importJSON`.
- Required gate types: AND, OR, NOT, XOR, NOR, NAND, TOGGLE, LED.
- Double-buffered tick evaluation (no naive recursive evaluation). No recursion anywhere (including import and delete).
- Fixed 20px grid, SVG layers (wires under gates), gates as `<g>` with translate, 12px transparent hit path per wire for click-to-delete.
- Pointer events with capture; click vs drag threshold 4px. Wiring state machine: idle -> picked output pin -> rubber-band wire -> click input pin to finish; Esc or empty click cancels. Select + Delete/Backspace removes a gate.
- HIGH/LOW shown with colour AND line width AND pin fill.
- Toolbar: place components, Play/Pause/Step, speed slider (1-20 ticks/s, accumulator with max-ticks-per-frame guard), Export/Import JSON, autosave to localStorage (debounced 200ms on graph change, not per tick), presets: Half Adder, SR Latch (seeded), Ring Oscillator.
- Import errors shown in the UI.

## 4. Original requirements (condensed)

- Checkpoint 1 (150): place/drag/wire/delete AND/OR/NOT/XOR/Toggle Input/LED Output on fixed grid; visually distinguish HIGH/LOW on wires, pins, LEDs.
- Checkpoint 2 (150): double-buffered tick simulation with Play/Pause/Step/Tick Speed; feedback circuits (SR-Latch, oscillator) simulate without stack overflow.
- Checkpoint 3 (100): export/import circuits as JSON, autosave to localStorage, at least 1 working preset (we provide 3).
- Technical: no graph libraries; do not use naive recursive getOutput(); use double-buffered tick loop (`stepSimulation`-style example given); deleting a gate cleanly removes all connected wires; zero console errors.
- README: screenshots/screen recording + answers to Q1 (walk through 2 ticks of SR-Latch referencing actual variables/functions; what breaks without second buffer) and Q2 (everything cleaned up on gate delete; how ID clashes are prevented after import).

## 5. UI screenshots

Captured this session from `http://localhost:5173/` (local static server, HTTP 200). Browser console errors observed during capture: **0**. Viewport screenshots (748x502). The toolbar/controls are visible in every shot. Sample content was seeded through the app's own preset buttons (which build circuits via `createCircuit()`/`addGate()`/`addWire()`), not by faking DOM.

![Half Adder preset loaded (main view with content)](screenshots/ui-main.png)
*Half Adder preset loaded via "Load Half Adder" button; shows placed gates, wires, and HIGH/LOW pin/wire rendering.*

![SR-Latch preset loaded (seeded, stable state)](screenshots/ui-sr-latch.png)
*SR-Latch (NOR) preset loaded via "Load SR-Latch" button; seeded Q=1,Qb=0 holding state.*

![Ring Oscillator running (Play mode, mid-run)](screenshots/ui-running.png)
*Ring Oscillator preset loaded, Play pressed, captured mid-run (animated/running state).*

> Note: browser tool access was used for capture; the screenshot files were copied into `screenshots/` and dimensions verified (748x502 each). The running-state shot was taken after clicking Play and waiting ~800ms.

## 6. Repository layout

| File | Lines | Role |
|---|---:|---|
| `index.html` | 37 | Static shell: required toolbar ids/buttons, `#workspace` > `#board` SVG with `#wiresLayer`/`#gatesLayer`, module script `ui.js`, `data:,` favicon. |
| `style.css` | 170 | Dark IDE theme, 20px CSS grid background, toolbar flex layout, `.gate/.wire/.hit/.pin/.pin-high/.pin-low/.high/.low` styles. |
| `engine.js` | 343 | DOM-free circuit core (ES module). Graph model, compile/step/run, import/export, no recursion. |
| `clock.js` | 41 | Injected clock wrapper over `globalThis.setInterval/clearInterval` (no-op safe). |
| `storage.js` | 23 | Injected localStorage wrapper; try/catch on load/save/JSON. |
| `messagebus.js` | 37 | Injected pub/sub bus (`on/off/post`), pure JS. |
| `sim.js` | 150 | Frame-loop simulator (accumulator, 1–20 tps, `maxTicksPerFrame` guard, rAF/setTimeout). |
| `render.js` | 434 | SVG renderer (DOM). Draws gates/wires/pins/hit paths; rebuilds layers on render. |
| `interaction.js` | 351 | Pointer/wiring/drag/delete interaction (DOM). |
| `ui.js` | 291 | UI orchestrator: binds DOM to engine; presets; autosave; import/export. |
| `test.mjs` | 259 | Node `node:assert` tests (15 assertions). |
| `latch-demo.mjs` | 28 | CLI tick-table demo for NOR SR latch. |
| `package.json` | 1 | `{"type":"module"}` for Node ESM resolution. |
| `README.md` | 158 | Docs + Q1/Q2 + screenshots. |
| `screenshots/*.png` | 3 files | UI captures referenced by README/brief. |

## 7. Architecture

```text
index.html (static shell, stable ids)
   -> ui.js (DOM wiring only)
        -> engine.js      (DOM-free graph + simulation)  <-- same file imported by test.mjs
        -> sim.js         (DOM-free-ish loop; uses rAF/setTimeout)  depends on engine.step()
        -> render.js      (SVG DOM rendering)
        -> interaction.js (pointer/keyboard DOM events) -> mutates circuit via engine API
        -> storage.js     (injected globalObj.localStorage)
        -> clock.js       (injected globalThis timer)
        -> messagebus.js  (injected pub/sub)

test.mjs / latch-demo.mjs (Node) -> engine.js only
```

Dependency-injection points:
- `createStorage(globalObj)` — `ui.js` passes `window`.
- `createClock()` — wraps `globalThis.setInterval/clearInterval`; `ui.js` passes it into `createSimulator`.
- `createMessageBus()` — created in `ui.js` and used for status posts.
- `createSimulator({ engine, clock, maxTicksPerFrame, onFrame })` — engine + clock injected.
- Renderer/interaction receive DOM elements and the circuit/renderer callbacks (UI layer).

## 8. Core API / data-model contract

### Engine (`engine.js`)

`createCircuit()` returns an object with:
- `addGate(type, opts?) -> id|null` (`opts: {x,y,on}`; `on` seeds output value). IDs are `"g" + nextIdVal++`.
- `addGateWithId(id,type,x,y,on) -> gate|null` (used by import).
- `removeGate(id) -> boolean`.
- `addWire(fromPin, toPin) -> wireId|false` (`"gX:out"` -> `"gY:in0|in1"`). Rejects invalid pins; rejects if target input already has a wire.
- `removeWire(id) -> boolean`.
- `toggle(id) -> boolean` (flips TOGGLE/output value and writes both compiled buffers immediately).
- `moveGate(id,x,y) -> boolean` (added for drag; pure data mutation).
- `compile() -> this` (builds `type[]/src0[]/src1[]` index arrays + `Uint8Array state/next`).
- `step() -> void` (double-buffer tick; swaps buffers; increments tickCount).
- `run(n) -> void` (calls `step()` n times).
- `getState() -> number[]` (copy of current `state` buffer, insertion order).
- `getTick() -> number`.
- `exportJSON() -> {v:1,nextId,gates,wires}`.
- `importJSON(str) -> {circuit, warnings[]}`.
- Also exposed (used by UI/tests): `isInputPin`, `isOutputPin`, `hasWireFor`, `setNextId`.

Data model:
- Gate: `{id,type,x,y,on}` in `Map` (insertion order = state order).
- Wire: `{id,from,to}` in `Map`; `wireByTo` maps input pin -> wireId.
- Pins: output `"<id>:out"`; inputs per type: AND/OR/XOR/NOR/NAND => `in0,in1`; NOT/LED => `in0`; TOGGLE => none.
- Unconnected input reads as `0` (`src = -1`). Self-loop allowed.
- `evalGate` is pure switch; LED/TOGGLE handled specially in `step()`.

Code essence (actual):
- `step()`: pass 1 computes `next[i] = evalGate(type, state[src0], state[src1])` for non-TOGGLE gates (TOGGLE preserved); pass 2 makes LED passive (`next[i] = next[srcOfInput]`); swaps `state/next`; `tickCount++`. No recursion.
- `removeGate()`: deletes gate/values and iterates wires to delete any wire referencing the gate id, also deleting from `wireByTo`.
- `importJSON()`: JSON.parse in try/catch; schema validation (`v===1`, arrays); drops invalid/unknown/duplicate gates, dangling wires, duplicate input-pin wires with warnings; computes `nextId = max(maxNumericId+1, file.nextId)`; returns new circuit.

## 9. UI contract

Stable IDs (all present in `index.html`): `#toolbar`, `#btnPresetHalfAdder`, `#btnPresetSR`, `#btnPresetRing`, `#btnAddAND`, `#btnAddOR`, `#btnAddNOT`, `#btnAddXOR`, `#btnAddToggle`, `#btnAddLED`, `#btnPlay`, `#btnPause`, `#btnStep`, `#speedSlider`, `#btnExport`, `#btnImport`, `#fileInput`, `#importStatus`, `#workspace`, `#board`, `#wiresLayer`, `#gatesLayer`.

Classes used by renderer/CSS: `.gate`, `.wire`, `.hit`, `.pin`, `.pin-high`/`.pin-low` (CSS), `.high`/`.low` (CSS + pin visual circles), `.rubber` (temporary wire), `.pin-hit` (transparent pin hit targets). `data-*`: `data-gate-id`, `data-wire-id`, `data-pin`, `data-component`.

Wiring state machine (`interaction.js`): `idle` -> `pickedOutput` on output-pin pointerdown -> rubber band follows pointer -> pointerup on valid input pin calls `addWire()` and resets; Esc / empty click cancels; clicking same output keeps pending, different output switches. Wire hit deletes wire. Gate body click selects; TOGGLE click toggles. Drag threshold 4px (gate drag moves on 20px grid via `moveGate()`; wiring uses click-click completion). Pointer capture used on pointerdown.

Rendering (`render.js`): clears/rebuilds layer children every render; draws wires under gates (wires into `#wiresLayer`, gates into `#gatesLayer`); wire stroke color/width reflects source value (HIGH red/thick, LOW gray/thin); pins have fill color and class; each wire has a transparent `.hit` path (`stroke-width: 12`, `pointer-events: stroke`). Rubber band drawn/cleared as needed.

Simulation/UI (`ui.js`): `createSimulator` with `maxTicksPerFrame:5`; speed slider clamps 1-20; Play calls `sim.start()`, Pause `sim.stop()`, Step calls `sim.step()` + render. `onFrame` renders only (no autosave). Autosave is debounced 200ms via `setTimeout` and triggered by graph-change refreshes (`scheduleAutosave()`), not per tick. Storage load validates shape (`saved && typeof saved === 'object' && Array.isArray(saved.gates)`) before import. Import errors/warnings surfaced to `#importStatus`.

## 10. Tests

Command: `node test.mjs` (exit 0 on pass, exit 1 on any failure). Verified output this session:

```text
PASS 1. NOR latch, symmetric all-zero start oscillates 11 00 11 00
PASS 2. NOR latch, S=1 from zeros: 11 00 10; release S: 10 10 10 (holds)
PASS 2b. NOR latch, R=1: settles Q=0 and holds; release R holds
PASS 3. NOR latch seeded with out Q=1,Qb=0, S=R=0: 10 forever
PASS 4. S=R=1 then both released: metastable 00 11 00 11
PASS 5. OR+NOT latch settles: S=1 -> Q=1 holds; R=1 -> Q=0 holds
PASS 6. in-place (single-buffer) variant is order-dependent: order A,B -> 10; B,A -> 01
PASS 7. half adder truth table correct after 1 tick (zero-delay toggles, passive LED)
PASS 8. NOT gate wired to its own input alternates every tick
PASS 9. delete an AND gate with 3 wires attached: exactly the other 1 wire remains, zero dangling references
PASS 10. import file with nextId=3 but max id 12, then addGate: new id is g13
PASS 11. 100,000 ticks of a 500-gate random graph finish without stack overflow in < 2 seconds
PASS 12a. export then import round-trips to an identical graph
PASS 12b. corrupted JSON returns warnings and an empty circuit
PASS 12c. import drops unknown types, dangling wires and duplicate input wires with warnings
----
PASS 15 FAIL 0
```

What each test asserts (intent): 1-4 NOR SR-latch feedback/metastability/seeded hold behavior; 5 OR+NOT latch settles/holds; 6 documents in-place single-buffer order dependence (counter-example) vs double-buffer; 7 half-adder truth table after 1 tick with zero-delay toggles and passive LED; 8 NOT self-loop oscillation; 9 delete cleans attached wires leaving unrelated wire and no dangling refs; 10 import nextId rule prevents clashes; 11 100k ticks / 500-gate graph no stack overflow and under 2s; 12a export/import round-trip identical; 12b corrupted JSON => warnings + empty circuit; 12c invalid/duplicate/dangling import entries dropped with warnings.

## 11. Recent fixes (regression targets)

- **Engine import used outer-circuit pin/wire maps (`wireByTo`) instead of the imported circuit.** Symptom: round-trip import reported "Dropped duplicate input wire" for valid wires. Root cause: validation referenced closure `wireByTo` (outer circuit) not `c`. Fix: added `hasWireFor()`/used `c.isOutputPin/isInputPin/hasWireFor`; added `setNextId()` and corrected nextId calculation to `max(maxNumericId+1, file.nextId)`.
- **Test harness string/format mismatch.** Symptom: failing comparisons like `2 !== '11'`. Root cause: test helper pushed numbers/booleans instead of `'0'/'1'` strings. Fix: normalized helper output.
- **`run()` called `step()` without binding / wrong `this`.** Symptom: 100k-tick test crashed. Fix: `for (...) this.step();`.
- **Wiring click-click canceled on pointerup.** Symptom (reasoned during integration): first output-pin click would reset on pointerup. Fix: pointerup on same output pin keeps `pickedOutput`; empty click / Esc cancels; input-pin click completes.
- **Renderer stale registry on circuit replacement / delete.** Symptom risk: deleted/moved gates lingering or wrong positions. Fix: renderer supports `getGates()` as source of truth and resets rubber on clear; drag updates `moveGate()` then re-renders.
- **Rubber band stale after render clear.** Fix: `rubberEl = null` on render clear.
- **Interaction did not notify UI on mutations.** Fix: `onChange` callback; UI refreshes/autosaves on graph changes.

Look-alike areas to re-check: any other place comparing gate/wire ownership across circuits; any render path that assumes registry order without syncing; any autosave path firing per tick; import merge vs replace semantics.

## 12. Intentional deviations & judgment calls

- **`step()` named `step()` (not `stepSimulation`)**: the task's example shows `stepSimulation(gates,wires)`; the required API names `step()`. README maps the example to the actual `step()` function and shows equivalent logic.
- **Extra engine methods** (`moveGate`, `isInputPin/isOutputPin/hasWireFor/setNextId/addGateWithId`, `getTick`): additive, used by UI/import/drag; required methods all present.
- **`toggle()` semantics:** implemented as flip (0↔1) writing both buffers immediately; release is another toggle. Documented (matches tests).
- **LED passive same-tick display:** LED copies its input's *new* value during the step (pass 2) so a half-adder settles in 1 tick as specified.
- **Preset count:** 3 presets provided (Half Adder, SR Latch seeded, Ring Oscillator) — exceeds "at least 1".
- **Placement UI:** buttons place gates at staggered grid positions; gates can then be dragged on the 20px grid. (Spec says "place, drag..." — dragging/moving is supported; there is no drag-from-palette ghost.)
- **SR latch symmetric 00 start oscillates 11,00,...** This is documented and asserted by tests (physical/metastable behavior of simultaneous evaluation) — not "fixed".
- **Browser automation not re-run after screenshot capture:** browser tool namespace became unavailable mid-session after screenshots were already saved; console error count was observed as 0 at page load before that.

## 13. Audit checklist

### Core logic
- [ ] `engine.js` exports/contains required API (`createCircuit`, add/remove gate/wire, toggle, compile, step, run, getState, exportJSON, importJSON) and runs in Node.
- [ ] `step()` is double-buffered (reads only `state`, writes only `next`, then swaps) and has no recursion.
- [ ] TOGGLE is zero-delay (both buffers) and LED is passive as documented; confirm this matches intended grading.
- [ ] `removeGate()` removes all wires referencing the gate (no dangling wireByTo/wires entries).
- [ ] `importJSON()` handles invalid JSON/schema, unknown types, dangling wires, duplicate input wires; returns warnings; no `console.error`.
- [ ] `nextId` rule prevents ID clashes after import (`max(maxNumericId+1, file.nextId)`).
- [ ] Feedback circuits (SR latch / ring oscillator / NOT self-loop) do not overflow stack.

### UI / browser behavior
- [ ] Page loads with zero console errors (favicon present, no missing assets).
- [ ] Fixed 20px grid visible; SVG has wires layer under gates layer.
- [ ] Can place AND/OR/NOT/XOR/Toggle/LED, drag gates, wire output->input, delete wire by click, delete selected gate with Delete/Backspace.
- [ ] Wiring state machine: output click starts rubber band, input click completes, Esc/empty click cancels; 4px drag threshold.
- [ ] HIGH/LOW visually distinct by colour + line width + pin fill.
- [ ] Play/Pause/Step and speed slider (1-20) work; running mode animates.
- [ ] Export downloads JSON; import loads and shows warnings/errors in `#importStatus`.
- [ ] Autosave restores after reload (localStorage key `gatecraft-autosave`), debounced on graph changes.
- [ ] Presets load: Half Adder, SR Latch (seeded), Ring Oscillator.

### Repo / hygiene
- [ ] `node test.mjs` passes (15/15) and exits non-zero on failure.
- [ ] No frameworks/CDN/build step/package runtime deps.
- [ ] Required stable IDs present in `index.html`.
- [ ] README contains tick-loop explanation, JSON schema, Q1/Q2, and screenshots.

**Rule:** for each area, explicitly state "no issues found" if none are found. Flag any ID/function/data-shape change as breaking.

## 14. Appendix: README (verbatim)

# GateCraft (Lite) â€” Script Wars 2026

A vanilla HTML/CSS/JS digital logic simulator (no frameworks, no build step, no CDN). Deploy as static files to Vercel.

## Run locally

```bash
# static serve (any static server works)
npx serve .
# or: python -m http.server 5173
```

Open `http://localhost:5173`.

## Tests (Phase 1 engine)

```bash
node test.mjs
```

Prints `PASS/FAIL` per test and exits non-zero on failure. Also:

```bash
node latch-demo.mjs
```

Prints the NOR SR-latch tick table (screenshot-friendly for the README).

## What it does

- Fixed 20px-grid SVG workspace (`#board` with `#wiresLayer` under `#gatesLayer`).
- Place/drag/delete gates: **AND, OR, NOT, XOR, Toggle Input, LED Output** (engine also supports NOR/NAND for real latches).
- Wire by clicking an output pin, then an input pin (rubber-band preview). Esc / empty click cancels.
- Delete a wire by clicking it (12px transparent hit path). Select a gate and press Delete/Backspace to remove it.
- HIGH/LOW shown by **colour + line width + pin fill**.
- Double-buffered tick simulation with **Play / Pause / Step** and a speed slider (1â€“20 ticks/s, accumulator with a max-ticks-per-frame guard).
- Export/Import JSON, autosave to `localStorage` (debounced 200ms on graph changes, not per tick).
- Presets: **Half Adder**, **SR Latch (seeded)**, **Ring Oscillator**.

## Files

- `index.html` / `style.css` â€” static shell (no CDN, favicon is `data:,`).
- `engine.js` â€” DOM-free core (ES module). The same file runs in Node (`node test.mjs`) and in the browser.
- `clock.js`, `storage.js`, `messagebus.js` â€” injected dependencies (clock, storage, message bus).
- `sim.js` â€” tick loop (accumulator, `maxTicksPerFrame` guard, 1â€“20 ticks/s).
- `render.js` â€” SVG renderer (gates as `<g transform="translate(x,y)">`).
- `interaction.js` â€” pointer events + wiring state machine.
- `ui.js` â€” DOM wiring / toolbar / presets / autosave.
- `test.mjs` â€” node:assert tests. `latch-demo.mjs` â€” CLI tick-table demo.

## Tick loop (double-buffered, feedback-safe)

The simulation is **discrete and double-buffered** â€” there is no recursion (no recursive `getOutput()`), so feedback loops cannot overflow the stack.

Core function: `step()` in `engine.js` (compiled by `compile()`).

```js
// engine.js â€” step() (simplified)
function step() {
  if (!this.state) this.compile();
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
  // Pass 2: LED is passive â€” copies its input's NEW value (no extra delay).
  for (let i = 0; i < n.length; i++) {
    if (ty[i] === 'LED') { const si = src0[i]; n[i] = (si >= 0) ? n[si] : 0; }
  }
  // swap buffers
  const tmp = s; this.state = n; this.next = tmp;
  tickCount++;
}
```

Key model decisions (match the engine/tests):
- Gates are compiled into index arrays: `type[]`, `src0[]`, `src1[]` (`-1` = unconnected = `0`) and two `Uint8Array`s `state`/`next`. Wires carry no state; a wire value is the source gate's output.
- **TOGGLE** is a zero-delay source: `toggle(id)` flips the value and writes both buffers immediately. **LED** is passive (displays its input's current value, no delay).
- `compile()`/`step()`/`importJSON()`/delete are all iterative (no recursion).
- Self-loops are allowed. An input pin accepts at most one wire; an output fans out.

The UI tick loop (`sim.js`, `createSimulator`) uses an accumulator at 1â€“20 ticks/s with a `maxTicksPerFrame` guard so the tab can't spiral.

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
- `importJSON(str)` (`engine.js`) validates the schema, drops unknown types / dangling wires / duplicate input wires and returns `{ circuit, warnings[] }` (never `console.error`). Corrupted JSON / bad schema returns warnings and an empty circuit.
- `nextId` rule on import: `nextId = max(max numeric gate id + 1, file.nextId)` so imported IDs never clash with newly placed gates.

## README Question 1 â€” SR latch, two ticks (and why double-buffering matters)

Reference: `step()` in `engine.js` (above). Latch built as `NOR(R, Qb) -> Q`, `NOR(S, Q) -> Qb` with `TOGGLE` sources S,R (see `buildPresetSR()` in `ui.js` and the `norLatch()` helper in `test.mjs`).

**Reset-state walk-through (matches the engine):** start seeded `Q=0, Qb=1, S=0, R=0` (state `[S,R,Q,Qb] = [0,0,0,1]`). Press S = `toggle(S)` which flips S and writes both buffers immediately, so the state becomes `[1,0,0,1]`.

- **Tick 1 (`step()`):** reads only the previous buffer `[1,0,0,1]`. `Q = NOR(R,Qb) = NOR(0,1) = 0`. `Qb = NOR(S,Q) = NOR(1,0) = 0`. S/R preserved as TOGGLEs. Next = `[1,0,0,0]` â†’ **(Q,Qb) = 0,0**. Buffers swap.
- **Tick 2 (`step()`):** reads `[1,0,0,0]`. `Q = NOR(R,Qb) = NOR(0,0) = 1`. `Qb = NOR(S,Q) = NOR(1,0) = 0`. Next = `[1,0,1,0]` â†’ **(Q,Qb) = 1,0**. The latch has set.

This is exactly what `latch-demo.mjs` / `test.mjs` exercise (see test 2: after the natural oscillation from zeros, `S=1` yields `10` and it holds after release).

**What would break with a single buffer (in-place updates)?** Order-dependence. `test.mjs` test 6 documents the counter-example: two cross-coupled inverters A,B evaluated in-place from `(0,0)` give `10` if evaluated A then B, but `01` if evaluated B then A â€” because the second gate reads the *already-updated* value of the first. The double-buffered `step()` computes every `next[i]` from the same immutable `state[]` snapshot and only then swaps, so the result is independent of gate order. A naive recursive/in-place evaluator would also recurse forever on feedback cycles; `step()` never recurses.

## README Question 2 â€” Deleting a gate (cleanup) and ID safety on import

Reference: `removeGate(id)` in `engine.js`, and `interaction.js` / `ui.js`.

**When I delete a gate that has 3 wires attached, what gets cleaned up:**

1. **Engine state (graph):** `removeGate(id)` deletes the gate from the `gates` Map, removes it from `values`, then iterates `wires` and deletes **every wire whose `from` or `to` references that gate**, also deleting each from `wireByTo` (the input-pin index). No dangling wire references remain (test 9 asserts: 3 wires attached to the AND removed, exactly the 1 unrelated wire remains, and every remaining wireâ€™s endpoints still resolve to real pins).
2. **Compiled/sim arrays:** the compiled `state/next/type/src0/src1` are rebuilt from the graph on the next `compile()`/`step()` (the engine recompiles from the live graph; no stale indices are kept).
3. **On-screen (SVG):** `interaction.js` calls `onChange()` after `removeGate()`, which triggers `ui.js` `refresh()` â†’ `renderer.render()`. `render()` clears and rebuilds the SVG layers from the current circuit (`getGates/getWires/getValues`), so the gateâ€™s `<g>` and all its wire lines/hit paths disappear. The rubber-band is cleared on cancel/delete paths.
4. **Interaction state:** the selection is cleared (`selectedGateId = null`) and pending wiring is reset (`resetWiring()` clears the rubber band / picked-output state).
5. **Persistence:** `refresh()` schedules a debounced (200ms) autosave to `localStorage` (`gatecraft-autosave`) via `storage.js` (all storage JSON wrapped in try/catch). Autosave is on graph change, not per tick.

**How IDs donâ€™t clash after importing a saved JSON and then placing a new gate:**

- Gates get ids `"g" + nextIdVal++` (`addGate`). On import, `importJSON()` scans imported gate ids for the max numeric value and computes `base = max(maxNumericId + 1, file.nextId)`, then sets the circuitâ€™s counter via `setNextId(base)`. (See test 10: file has `nextId=3` but max id `g12` â†’ next placed gate is `g13`.) This guarantees imported IDs are preserved exactly and any newly placed gate gets a fresh, non-clashing id.

## Notes / deviations

- `toggle(id)` flips (0â†”1) and writes both buffers immediately (zero-delay source). Release = toggle again.
- The NOR SR latch symmetric all-zero start oscillates `11 00 11 00â€¦` (documented, not â€œfixedâ€) because both NORs read the same previous-tick snapshot.
- Test 6â€™s in-place counter-example is demonstrated as a small local single-buffer simulation (order-dependent) alongside the engineâ€™s order-independent double-buffer result.
- Node server for local hosting: `node -e "..."` static server used during development (no dependency).

## Demo / screenshots

Captured from the local app (`http://localhost:5173/`) via browser tools (viewport screenshots; console errors: 0).

![Half Adder preset loaded (main view)](screenshots/ui-main.png)

![SR-Latch preset loaded (seeded, stable state)](screenshots/ui-sr-latch.png)

![Ring Oscillator running (Play mode, mid-run)](screenshots/ui-running.png)

CLI tick table (also screenshot-friendly):

```bash
node latch-demo.mjs
```

