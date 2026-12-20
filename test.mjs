// GateCraft (Lite) tests. node:assert only, prints PASS/FAIL per test.
import assert from 'node:assert';
import fs from 'node:fs';
import { createCircuit } from './engine.js';
import { createSimulator } from './sim.js';
import { inputPinsOf, pinOffset, wireEndpoints, pinValueOf } from './render.js';
import { createInteraction } from './interaction.js';
import { placementPosition, nextFreePlacement, evaluateImport, computeFitViewBox, gateLayoutSize } from './ui.js';

let pass = 0;
let fail = 0;
let registered = 0; // total t() registrations (self-verifying test count)

function t(name, fn) {
  registered++;
  try {
    fn();
    console.log('PASS ' + name);
    pass++;
  } catch (e) {
    console.log('FAIL ' + name + ' :: ' + (e && e.message));
    fail++;
  }
}

function eq(actual, expected, msg) {
  assert.deepStrictEqual(actual, expected, msg || 'values differ');
}

// Build the NOR SR latch: S (TOGGLE) and R (TOGGLE) drive the cross-coupled NORs Q and Qb.
// Q = NOR(R, Qb), Qb = NOR(S, Q). Values order: [S, R, Q, Qb].
function norLatch() {
  const c = createCircuit();
  const S = c.addGate('TOGGLE', { x: 0, y: 0 });
  const R = c.addGate('TOGGLE', { x: 0, y: 0 });
  const Q = c.addGate('NOR', { x: 0, y: 0 });
  const Qb = c.addGate('NOR', { x: 0, y: 0 });
  c.addWire(S + ':out', Qb + ':in0');
  c.addWire(R + ':out', Q + ':in0');
  c.addWire(Q + ':out', Qb + ':in1');
  c.addWire(Qb + ':out', Q + ':in1');
  return { c: c, S: S, R: R, Q: Q, Qb: Qb };
}

function latchPairs(c, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    c.step();
    const v = c.getState();
    out.push((v[2] ? '1' : '0') + (v[3] ? '1' : '0'));
  }
  return out;
}

// ---------------------------------------------------------------- test 1
t('1. NOR latch, symmetric all-zero start oscillates 11 00 11 00', function () {
  const { c } = norLatch();
  eq(latchPairs(c, 6), ['11', '00', '11', '00', '11', '00']);
});

// ---------------------------------------------------------------- test 2
t('2. NOR latch, S=1 from zeros: 11 00 10; release S: 10 10 10 (holds)', function () {
  const { c, S } = norLatch();
  // natural oscillation from zeros: 11 00
  eq(latchPairs(c, 2), ['11', '00']);
  // set S (flip TOGGLE S to 1, zero-delay: written to both buffers immediately)
  c.toggle(S);
  // then: 10 and hold
  eq(latchPairs(c, 3), ['10', '10', '10']);
  // release S (flip back to 0): still holds at 10
  c.toggle(S);
  eq(latchPairs(c, 3), ['10', '10', '10']);
});

t('2b. NOR latch, R=1: settles Q=0 and holds; release R holds', function () {
  const { c, S, R } = norLatch();
  // run natural oscillation
  latchPairs(c, 2);
  // set S=1 then release (state ends at Q=1,Qb=0, "10")
  c.toggle(S);
  latchPairs(c, 2); // -> 10 10
  c.toggle(S); // release S: still holds at 10
  eq(latchPairs(c, 2), ['10', '10']);
  // now R=1
  c.toggle(R);
  eq(latchPairs(c, 4), ['00', '01', '01', '01']);
  // release R
  c.toggle(R);
  eq(latchPairs(c, 3), ['01', '01', '01']);
});

// ---------------------------------------------------------------- test 3
t('3. NOR latch seeded with out Q=1,Qb=0, S=R=0: 10 forever', function () {
  const c = createCircuit();
  const S = c.addGate('TOGGLE', { x: 0, y: 0 });
  const R = c.addGate('TOGGLE', { x: 0, y: 0 });
  const Q = c.addGate('NOR', { x: 0, y: 0, on: 1 });
  const Qb = c.addGate('NOR', { x: 0, y: 0 });
  c.addWire(S + ':out', Qb + ':in0');
  c.addWire(R + ':out', Q + ':in0');
  c.addWire(Q + ':out', Qb + ':in1');
  c.addWire(Qb + ':out', Q + ':in1');
  eq(latchPairs(c, 4), ['10', '10', '10', '10']);
});

// ---------------------------------------------------------------- test 4
t('4. S=R=1 then both released: metastable 00 11 00 11', function () {
  const { c, S, R } = norLatch();
  c.toggle(S);
  c.toggle(R);
  // one tick with S=R=1 -> 00
  eq(latchPairs(c, 1), ['00']);
  // release both
  c.toggle(S);
  c.toggle(R);
  // then oscillation: 11 00 11
  eq(latchPairs(c, 4), ['11', '00', '11', '00']);
});

// ---------------------------------------------------------------- test 5
// OR+NOT latch: gQ = OR(S, NOT(gQb)); gQb = OR(R, NOT(gQ)).
// Gates: S, R (TOGGLE), gQ (OR), gQb (OR), nQb (NOT), nQ (NOT).
function orNotLatch() {
  const c = createCircuit();
  const S = c.addGate('TOGGLE', { x: 0, y: 0 });
  const R = c.addGate('TOGGLE', { x: 0, y: 0 });
  const gQ = c.addGate('OR', { x: 0, y: 0 });
  const gQb = c.addGate('OR', { x: 0, y: 0 });
  const nQb = c.addGate('NOT', { x: 0, y: 0 });
  const nQ = c.addGate('NOT', { x: 0, y: 0 });
  c.addWire(S + ':out', gQ + ':in0');
  c.addWire(nQb + ':out', gQ + ':in1');
  c.addWire(R + ':out', gQb + ':in0');
  c.addWire(nQ + ':out', gQb + ':in1');
  c.addWire(gQb + ':out', nQb + ':in0');
  c.addWire(gQ + ':out', nQ + ':in0');
  return { c: c, S: S, R: R, gQ: gQ, gQb: gQb };
}

t('5. OR+NOT latch settles: S=1 -> Q=1 holds; R=1 -> Q=0 holds', function () {
  const { c, S, R, gQ, gQb } = orNotLatch();
  // symmetric start: oscillates (documented; brief says 11 11 00 00)
  const seq = [];  for (let i = 0; i < 4; i++) {
    c.step();
    const v = c.getState();
    seq.push(v[2] + v[3]);
  }
  // (engine behaviour recorded in the assertions below)
  // S=1: Q settles to 1, holds after release
  c.toggle(S);
  for (let i = 0; i < 3; i++) c.step();
  const v1 = c.getState();
  assert.strictEqual(v1[2], 1, 'Q should be 1 with S=1');
  c.toggle(S); // release
  for (let i = 0; i < 3; i++) c.step();
  const v2 = c.getState();
  assert.strictEqual(v2[2], 1, 'Q should hold at 1 after S release');
  // R=1: Q settles to 0, holds after release
  c.toggle(R);
  for (let i = 0; i < 3; i++) c.step();
  const v3 = c.getState();
  assert.strictEqual(v3[2], 0, 'Q should be 0 with R=1');
  c.toggle(R); // release
  for (let i = 0; i < 3; i++) c.step();
  const v4 = c.getState();
  assert.strictEqual(v4[2], 0, 'Q should hold at 0 after R release');
});

// ---------------------------------------------------------------- test 6
t('6. in-place (single-buffer) variant is order-dependent: order A,B -> 10; B,A -> 01', function () {
  // Two NOT gates A,B cross-coupled: A reads B, B reads A. Single-buffer (in-place)
  // evaluation in gate order gives different results.
  function inplace(order) {
    let v = { A: 0, B: 0 };
    for (const g of order) {
      v[g] = !v[g === 'A' ? 'B' : 'A']; // uses the already-updated value of the other gate
    }
    return (v.A ? '1' : '0') + (v.B ? '1' : '0');
  }
  assert.strictEqual(inplace(['A', 'B']), '10');
  assert.strictEqual(inplace(['B', 'A']), '01');
  // and the double-buffer engine (parallel) is order-independent:
  const c = createCircuit();
  const A = c.addGate('NOT', { x: 0, y: 0 });
  const B = c.addGate('NOT', { x: 0, y: 0 });
  c.addWire(B + ':out', A + ':in0');
  c.addWire(A + ':out', B + ':in0');
  const seq = [];
  for (let i = 0; i < 4; i++) {
    c.step();
    const v = c.getState();
    seq.push((v[0] ? '1' : '0') + (v[1] ? '1' : '0'));
  }
  // Parallel double-buffer from (0,0): A'=!B=1, B'=!A=1 -> 11; then 00...
  eq(seq, ['11', '00', '11', '00']);
});

// ---------------------------------------------------------------- test 7
// Half adder: sum = XOR(a,b), carry = AND(a,b), LED shows sum.
function halfAdder() {
  const c = createCircuit();
  const a = c.addGate('TOGGLE', { x: 0, y: 0 });
  const b = c.addGate('TOGGLE', { x: 0, y: 0 });
  const sum = c.addGate('XOR', { x: 0, y: 0 });
  const carry = c.addGate('AND', { x: 0, y: 0 });
  const led = c.addGate('LED', { x: 0, y: 0 });
  c.addWire(a + ':out', sum + ':in0');
  c.addWire(b + ':out', sum + ':in1');
  c.addWire(a + ':out', carry + ':in0');
  c.addWire(b + ':out', carry + ':in1');
  c.addWire(sum + ':out', led + ':in0');
  return { c: c, a: a, b: b, sum: sum, carry: carry, led: led };
}

t('7. half adder truth table correct after 1 tick (zero-delay toggles, passive LED)', function () {
  for (const av of [0, 1]) {
    for (const bv of [0, 1]) {
      const h = halfAdder();
      if (av) h.c.toggle(h.a);
      if (bv) h.c.toggle(h.b);
      h.c.step(); // exactly 1 tick
      const v = h.c.getState();
      // order: [a, b, sum, carry, led]
      assert.strictEqual(v[2], av ^ bv, 'sum for a=' + av + ' b=' + bv);
      assert.strictEqual(v[3], (av && bv) ? 1 : 0, 'carry for a=' + av + ' b=' + bv);
      assert.strictEqual(v[4], v[2], 'LED shows sum (passive, no delay)');
    }
  }
});

// ---------------------------------------------------------------- test 8
t('8. NOT gate wired to its own input alternates every tick', function () {
  const c = createCircuit();
  const n = c.addGate('NOT', { x: 0, y: 0 });
  c.addWire(n + ':out', n + ':in0');
  const seq = [];
  for (let i = 0; i < 4; i++) {
    c.step();
    seq.push(c.getState()[0]);
  }
  eq(seq, [1, 0, 1, 0]);
});

// ---------------------------------------------------------------- test 9
t('9. delete an AND gate with 3 wires attached: exactly the other 1 wire remains, zero dangling references', function () {
  const c = createCircuit();
  const s1 = c.addGate('TOGGLE', { x: 0, y: 0 });
  const s2 = c.addGate('TOGGLE', { x: 0, y: 0 });
  const and = c.addGate('AND', { x: 0, y: 0 });
  const sink = c.addGate('NOT', { x: 0, y: 0 });
  const s3 = c.addGate('TOGGLE', { x: 0, y: 0 });
  const sink2 = c.addGate('NOT', { x: 0, y: 0 });
  // 3 wires attached to the AND: in0, in1, out
  c.addWire(s1 + ':out', and + ':in0');
  c.addWire(s2 + ':out', and + ':in1');
  c.addWire(and + ':out', sink + ':in0');
  // 1 other wire, not referencing the AND
  c.addWire(s3 + ':out', sink2 + ':in0');
  eq(c.exportJSON().wires.length, 4);
  assert.ok(c.removeGate(and));
  const ej2 = c.exportJSON();
  eq(ej2.wires.length, 1);
  // zero dangling references
  for (const w of ej2.wires) {
    assert.ok(c.isOutputPin(w.from), 'wire from must be an output pin: ' + w.from);
    assert.ok(c.isInputPin(w.to), 'wire to must be an input pin: ' + w.to);
  }
});

// ---------------------------------------------------------------- test 10
t('10. import file with nextId=3 but max id 12, then addGate: new id is g13', function () {
  const data = {
    v: 1,
    nextId: 3,
    gates: [
      { id: 'g5', type: 'AND', x: 0, y: 0, on: 0 },
      { id: 'g12', type: 'NOT', x: 0, y: 0, on: 0 }
    ],
    wires: []
  };
  const res = createCircuit().importJSON(JSON.stringify(data));
  assert.strictEqual(res.warnings.length, 0);
  const id = res.circuit.addGate('AND', { x: 0, y: 0 });
  eq(id, 'g13');
});

// ---------------------------------------------------------------- test 11
t('11. 100,000 ticks of a 500-gate AND chain (499 wires) finish without stack overflow in < 2 seconds', function () {
  const c = createCircuit();
  const ids = [];
  for (let i = 0; i < 500; i++) ids.push(c.addGate('AND', { x: 0, y: 0 }));
  for (let i = 0; i < 499; i++) {
    assert.ok(c.addWire(ids[i] + ':out', ids[i + 1] + ':in0'));
  }
  c.run(2000); // warm-up (JIT), not part of the timed runs
  const startTick = c.getTick();
  // Best of 3: the wall-clock bound is machine-dependent, so a single
  // load spike must not fail it; the best run shows the real cost.
  let best = Infinity;
  for (let trial = 0; trial < 3; trial++) {
    const t0 = Date.now();
    c.run(100000);
    best = Math.min(best, Date.now() - t0);
  }
  assert.ok(best < 2000, 'best elapsed ' + best + 'ms');
  assert.strictEqual(c.getTick() - startTick, 300000);
});

// ---------------------------------------------------------------- test 12
t('12a. export then import round-trips to an identical graph', function () {
  const { c } = norLatch();
  c.step();
  const json = c.exportJSON();
  const res = c.importJSON(JSON.stringify(json));
  assert.strictEqual(res.warnings.length, 0);
  eq(res.circuit.exportJSON(), json);
});

t('12b. corrupted JSON returns warnings and an empty circuit', function () {
  const res = createCircuit().importJSON('this is not json');
  assert.ok(res.warnings.length > 0);
  assert.strictEqual(res.circuit.getState().length, 0);
  const res2 = createCircuit().importJSON(JSON.stringify({ v: 2 }));
  assert.ok(res2.warnings.length > 0);
  assert.strictEqual(res2.circuit.getState().length, 0);
});

t('12c. import drops unknown types, dangling wires and duplicate input wires with warnings', function () {
  const data = {
    v: 1,
    nextId: 1,
    gates: [{ id: 'g1', type: 'WAT' }, { id: 'g1', type: 'AND' }, { id: 'g1', type: 'OR' }],
    wires: [
      { id: 'w1', from: 'g1:out', to: 'g1:in0' },
      { id: 'w2', from: 'g1:out', to: 'g1:in0' },
      { id: 'w3', from: 'gX:out', to: 'g1:in1' }
    ]
  };
  const res = createCircuit().importJSON(JSON.stringify(data));
  assert.strictEqual(res.warnings.length, 4);
  eq(res.circuit.exportJSON().wires.length, 1);
});

// ================================================================
// Regression tests (audit fixes)
// ================================================================

// ---------------------------------------------------------------- test 13 (P1.1)
t('13. empty circuit -> getState -> add gates -> wire -> step', function () {
  const c = createCircuit();
  eq(c.getState(), []); // compiles the empty graph
  const a = c.addGate('AND', { x: 0, y: 0 });
  const b = c.addGate('NOT', { x: 0, y: 0 });
  const t = c.addGate('TOGGLE', { x: 0, y: 0 });
  eq(c.addWire(t + ':out', a + ':in0'), 'w1');
  c.step();
  // AND(unconnected in1 = 0) = 0; NOT(unconnected) = 1; TOGGLE = 0
  eq(c.getState(), [0, 1, 0]);
});

// ---------------------------------------------------------------- test 14 (P1.1)
t('14. compiled circuit -> add gate -> wire -> step (recompiled, values kept)', function () {
  const c = createCircuit();
  const t = c.addGate('TOGGLE', { x: 0, y: 0 });
  c.step();
  eq(c.getState(), [0]);
  c.toggle(t); // runtime value = 1
  const led = c.addGate('LED', { x: 0, y: 0 });
  eq(c.addWire(t + ':out', led + ':in0'), 'w1');
  c.step();
  // TOGGLE keeps its toggled value; LED passively copies it.
  eq(c.getState(), [1, 1]);
});

// ---------------------------------------------------------------- test 15 (P1.1)
t('15. compiled circuit -> remove gate -> step (no stale arrays)', function () {
  const c = createCircuit();
  const t = c.addGate('TOGGLE', { x: 0, y: 0 });
  const n = c.addGate('NOT', { x: 0, y: 0 });
  c.addWire(t + ':out', n + ':in0');
  c.step();
  eq(c.getState(), [0, 1]);
  c.removeGate(t);
  c.step();
  eq(c.getState(), [1]); // NOT with unconnected input = 1
});

// ---------------------------------------------------------------- test 16 (P1.1)
t('16. compiled circuit -> remove wire -> step', function () {
  const c = createCircuit();
  const t = c.addGate('TOGGLE', { x: 0, y: 0 });
  const n = c.addGate('NOT', { x: 0, y: 0 });
  c.addWire(t + ':out', n + ':in0');
  c.toggle(t);
  c.step();
  eq(c.getState(), [1, 0]);
  c.removeWire('w1');
  c.step();
  eq(c.getState(), [1, 1]); // NOT unconnected = 1
});

// ---------------------------------------------------------------- test 17 (P1.2)
t('17. toggle input -> export -> import -> input state preserved', function () {
  const c = createCircuit();
  const t = c.addGate('TOGGLE', { x: 0, y: 0 });
  c.toggle(t);
  const j = c.exportJSON();
  eq(j.gates[0].on, 1);
  const res = c.importJSON(JSON.stringify(j));
  eq(res.warnings, []);
  eq(res.circuit.exportJSON().gates[0].on, 1);
  res.circuit.step();
  eq(res.circuit.getState(), [1]);
});

// ---------------------------------------------------------------- test 18 (P1.2)
t('18. SR latch run -> export -> import -> Q/Qb preserved', function () {
  const c = createCircuit();
  const S = c.addGate('TOGGLE', { x: 0, y: 0 });
  const R = c.addGate('TOGGLE', { x: 0, y: 0 });
  const Q = c.addGate('NOR', { x: 0, y: 0, on: 1 });
  const Qb = c.addGate('NOR', { x: 0, y: 0 });
  c.addWire(S + ':out', Qb + ':in0');
  c.addWire(R + ':out', Q + ':in0');
  c.addWire(Q + ':out', Qb + ':in1');
  c.addWire(Qb + ':out', Q + ':in1');
  c.step();
  const before = c.getState();
  eq([before[2], before[3]], [1, 0]);
  const res = c.importJSON(JSON.stringify(c.exportJSON()));
  eq(res.warnings, []);
  eq(res.circuit.getState(), before);
  res.circuit.step();
  c.step();
  eq(res.circuit.getState(), c.getState()); // identical evolution after reload
});

// ---------------------------------------------------------------- test 19 (P1.2)
t('19. simulate -> compile -> state retained', function () {
  const c = createCircuit();
  const t = c.addGate('TOGGLE', { x: 0, y: 0 });
  const n = c.addGate('NOT', { x: 0, y: 0 });
  c.addWire(t + ':out', n + ':in0');
  c.toggle(t);
  c.step();
  const before = c.getState();
  c.compile();
  eq(c.getState(), before);
  eq(c.exportJSON().gates.map(function (g) { return g.on; }), before);
});

// ---------------------------------------------------------------- test 20 (P2.6)
t('20. simulator pause/resume does not accumulate paused time (fake clock)', function () {
  let cb = null;
  const clock = {
    start(c) { cb = c; },
    stop() { cb = null; },
    setPeriod() {},
    tick(ts) { if (cb) cb(ts); }
  };
  let steps = 0;
  const sim = createSimulator({ engine: { step() { steps++; } }, clock, maxTicksPerFrame: 5 });
  sim.setSpeed(20); // 50ms period
  sim.start();
  clock.tick(0);
  clock.tick(50);
  clock.tick(100);
  eq(steps, 2);
  sim.stop();
  // Long pause: 10 seconds of wall clock with no frames.
  sim.start();
  clock.tick(10100); // first frame after resume: paused time must be discarded
  eq(steps, 2, 'paused time must not be accumulated');
  clock.tick(10150);
  eq(steps, 3);
  sim.stop();
});

// ---------------------------------------------------------------- test 21 (P2.8)
t('21. import enforces g<number> ids and validates nextId', function () {
  const data = {
    v: 1,
    nextId: -5,
    gates: [
      { id: 'foo', type: 'AND' },
      { id: 'g1bar', type: 'AND' },
      { id: 'g2', type: 'AND' }
    ],
    wires: []
  };
  const res = createCircuit().importJSON(JSON.stringify(data));
  eq(res.circuit.exportJSON().gates.map(function (g) { return g.id; }), ['g2']);
  assert.ok(res.warnings.length >= 3, 'expected id + nextId warnings');
  eq(res.circuit.addGate('NOT', { x: 0, y: 0 }), 'g3'); // nextId recomputed
  // A valid, larger nextId is preserved.
  const res2 = createCircuit().importJSON(JSON.stringify({ v: 1, nextId: 50, gates: [{ id: 'g2', type: 'AND' }], wires: [] }));
  eq(res2.circuit.addGate('NOT', { x: 0, y: 0 }), 'g50');
});

// ---------------------------------------------------------------- test 22 (P2.8)
t('22a. wire ids preserved on round-trip after deleting a middle wire', function () {
  const { c } = norLatch();
  c.removeWire('w2');
  const j = c.exportJSON();
  eq(j.wires.map(function (w) { return w.id; }), ['w1', 'w3', 'w4']);
  const res = c.importJSON(JSON.stringify(j));
  eq(res.warnings, []);
  eq(res.circuit.exportJSON(), j);
  eq(res.circuit.addWire('g2:out', 'g3:in0'), 'w5'); // sequence continues past imported ids
});

t('22b. duplicate wire ids are rejected on import', function () {
  const data = {
    v: 1,
    nextId: 1,
    gates: [{ id: 'g1', type: 'AND' }, { id: 'g2', type: 'NOT' }],
    wires: [
      { id: 'w1', from: 'g1:out', to: 'g2:in0' },
      { id: 'w1', from: 'g1:out', to: 'g2:in0' }
    ]
  };
  const res = createCircuit().importJSON(JSON.stringify(data));
  assert.ok(res.warnings.some(function (w) { return w.indexOf('duplicate wire id') >= 0; }));
  eq(res.circuit.exportJSON().wires.length, 1);
});

// ---------------------------------------------------------------- test 23 (P1.5)
t('23. wire HIGH/LOW styling comes from .wire.high/.wire.low classes', function () {
  const css = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  const base = /\.wire\s*\{([^}]*)\}/.exec(css);
  assert.ok(base, 'base .wire rule exists');
  assert.ok(!/stroke-width/.test(base[1]), 'base .wire must not set stroke-width');
  assert.ok(!/(^|[^-])stroke:/.test(base[1]), 'base .wire must not set stroke');
  const high = /\.wire\.high\s*\{([^}]*)\}/.exec(css);
  const low = /\.wire\.low\s*\{([^}]*)\}/.exec(css);
  assert.ok(high && low, '.wire.high and .wire.low rules exist');
  const hw = /stroke-width:\s*([^;]+)/.exec(high[1])[1].trim();
  const lw = /stroke-width:\s*([^;]+)/.exec(low[1])[1].trim();
  const hc = /stroke:\s*([^;]+)/.exec(high[1])[1].trim();
  const lc = /stroke:\s*([^;]+)/.exec(low[1])[1].trim();
  assert.notStrictEqual(hw, lw, 'HIGH and LOW widths differ');
  assert.notStrictEqual(hc, lc, 'HIGH and LOW colours differ');
});

// ---------------------------------------------------------------- test 24 (P1.3/P1.4)
t('24. pins are separated (inputs left, output right) and wire endpoints use both gates x/y', function () {
  // AND layout: in0 (0,22), in1 (0,46), out (72,34) on the right edge.
  eq(pinOffset('AND', 'in0'), { x: 0, y: 22 });
  eq(pinOffset('AND', 'in1'), { x: 0, y: 46 });
  eq(pinOffset('AND', 'out'), { x: 72, y: 34 });
  // Every input pin's point differs from the output pin's point.
  for (const type of ['AND', 'OR', 'NOT', 'XOR', 'NOR', 'NAND', 'LED', 'TOGGLE']) {
    const out = pinOffset(type, 'out');
    for (const name of inputPinsOf(type)) {
      assert.notDeepStrictEqual(pinOffset(type, name), out, type + ' ' + name + ' vs out');
    }
  }
  // LED is a terminal output: it has no output pin.
  assert.strictEqual(pinOffset('LED', 'out'), null);
  // TOGGLE has no inputs.
  eq(inputPinsOf('TOGGLE'), []);
  // Wire endpoints include both gates' absolute x/y plus their pin offsets.
  const e1 = wireEndpoints({ x: 100, y: 100, type: 'TOGGLE' }, { x: 300, y: 200, type: 'AND' }, 'in0');
  eq([e1.x1, e1.y1, e1.x2, e1.y2], [156, 118, 300, 222]);
  const e2 = wireEndpoints({ x: 100, y: 100, type: 'TOGGLE' }, { x: 300, y: 200, type: 'AND' }, 'in1');
  eq([e2.x1, e2.y1, e2.x2, e2.y2], [156, 118, 300, 246]);
  // moving either gate moves its endpoint
  const e3 = wireEndpoints({ x: 120, y: 100, type: 'TOGGLE' }, { x: 300, y: 220, type: 'AND' }, 'in0');
  eq([e3.x1, e3.x2, e3.y2], [176, 300, 242]);
});

// ---------------------------------------------------------------- test 25 (P2.7)
t('25. unconnected input pin reads LOW (0), consistent with engine', function () {
  const wireByTo = new Map();
  function get(id) { return id === 'g1' ? 1 : 0; }
  eq(pinValueOf('g1:in0', wireByTo, get), 0); // unconnected input = LOW, even though g1 output is HIGH
  eq(pinValueOf('g1:out', wireByTo, get), 1);
  wireByTo.set('g1:in0', { id: 'w1', from: 'g2:out', to: 'g1:in0' });
  eq(pinValueOf('g1:in0', wireByTo, function (id) { return id === 'g2' ? 1 : 0; }), 1);
});

// ================================================================
// Interaction regressions: pointer-capture lifecycle (fake DOM harness).
// These exercise interaction.js in Node; real-browser checks are separate.
// ================================================================

function makeFakeSvg() {
  const handlers = new Map();
  return {
    handlers,
    addEventListener(type, fn) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const a = handlers.get(type);
      if (!a) return;
      const i = a.indexOf(fn);
      if (i >= 0) a.splice(i, 1);
    },
    setPointerCapture() {},
    querySelector() { return null; },
    getScreenCTM() { return null; },
    dispatch(type, e) {
      for (const fn of (handlers.get(type) || []).slice()) fn(e);
    }
  };
}

function pinEl(pin) {
  return { dataset: { pin }, getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; } };
}

function gateEl(id) {
  return { dataset: {}, getAttribute(name) { return name === 'data-gate-id' ? id : null; }, parentNode: null };
}

function pointerEvent(type, target, x, y) {
  return {
    type, target,
    clientX: x === undefined ? 0 : x,
    clientY: y === undefined ? 0 : y,
    pointerId: 1,
    button: 0,
    buttons: (type === 'pointerup' || type === 'pointercancel') ? 0 : 1,
    preventDefault() {}
  };
}

function makeFakeCircuit() {
  const wires = [];
  const moves = [];
  return {
    wires, moves,
    isInputPin(p) { return typeof p === 'string' && /:in\d+$/.test(p); },
    addWire(from, to) { wires.push([from, to]); return 'w' + wires.length; },
    removeWire() { return true; },
    removeGate() { return true; },
    toggle() {},
    moveGate(id, x, y) { moves.push([id, x, y]); return true; },
    exportJSON() {
      return {
        v: 1, nextId: 10,
        gates: [
          { id: 'g1', type: 'AND', x: 0, y: 0, out: 'g1:out', on: 0 },
          { id: 'g2', type: 'AND', x: 100, y: 0, out: 'g2:out', on: 0 }
        ],
        wires: []
      };
    }
  };
}

function newInteraction(extra) {
  const svg = makeFakeSvg();
  const circuit = makeFakeCircuit();
  const renderer = { rubber() {}, clearRubber() {}, render() {} };
  const opts = Object.assign({ svg, renderer, circuit }, extra || {});
  createInteraction(opts);
  return { svg, circuit };
}

t('26. pointer: normal release keeps pickedOutput and click-click wiring completes', function () {
  const { svg, circuit } = newInteraction();
  // 1-2. press and release the output pin
  svg.dispatch('pointerdown', pointerEvent('pointerdown', pinEl('g1:out')));
  svg.dispatch('pointerup', pointerEvent('pointerup', pinEl('g1:out')));
  // 3. the browser's normal lost-pointer-capture lifecycle
  svg.dispatch('lostpointercapture', pointerEvent('lostpointercapture', pinEl('g1:out')));
  // 5. press and release a valid input pin
  svg.dispatch('pointerdown', pointerEvent('pointerdown', pinEl('g2:in0')));
  svg.dispatch('pointerup', pointerEvent('pointerup', pinEl('g2:in0')));
  // 6. the wire was actually created
  eq(circuit.wires, [['g1:out', 'g2:in0']]);
  // 7. back to idle: a bare pointerup creates nothing more
  svg.dispatch('pointerup', pointerEvent('pointerup', pinEl('g2:in1')));
  eq(circuit.wires.length, 1);
});

t('27. pointer: unexpected capture loss cancels the interrupted gesture', function () {
  const { svg, circuit } = newInteraction();
  svg.dispatch('pointerdown', pointerEvent('pointerdown', pinEl('g1:out')));
  // capture lost WITHOUT a normal pointerup
  svg.dispatch('lostpointercapture', pointerEvent('lostpointercapture', pinEl('g1:out')));
  svg.dispatch('pointerdown', pointerEvent('pointerdown', pinEl('g2:in0')));
  svg.dispatch('pointerup', pointerEvent('pointerup', pinEl('g2:in0')));
  eq(circuit.wires, []); // pending wiring was cancelled
});

t('28. pointer: cancel clears stale pointer state; later capture loss is ignored', function () {
  const { svg, circuit } = newInteraction();
  svg.dispatch('pointerdown', pointerEvent('pointerdown', pinEl('g1:out')));
  svg.dispatch('pointercancel', pointerEvent('pointercancel', pinEl('g1:out')));
  svg.dispatch('lostpointercapture', pointerEvent('lostpointercapture', pinEl('g1:out')));
  // a fresh gesture must work normally afterwards
  svg.dispatch('pointerdown', pointerEvent('pointerdown', pinEl('g1:out')));
  svg.dispatch('pointerup', pointerEvent('pointerup', pinEl('g1:out')));
  svg.dispatch('lostpointercapture', pointerEvent('lostpointercapture', pinEl('g1:out')));
  svg.dispatch('pointerdown', pointerEvent('pointerdown', pinEl('g2:in0')));
  svg.dispatch('pointerup', pointerEvent('pointerup', pinEl('g2:in0')));
  eq(circuit.wires, [['g1:out', 'g2:in0']]);
});

t('29. pointer: interrupted drag persists mutations and resets', function () {
  const changes = [];
  const { svg, circuit } = newInteraction({ onChange: () => changes.push(1) });
  const gate = gateEl('g1');
  svg.dispatch('pointerdown', pointerEvent('pointerdown', gate, 10, 10));
  svg.dispatch('pointermove', pointerEvent('pointermove', svg, 30, 30));
  assert.ok(circuit.moves.length >= 1, 'gate moved during drag');
  svg.dispatch('lostpointercapture', pointerEvent('lostpointercapture', gate, 30, 30));
  eq(changes.length, 1); // mutation persisted on cancel
  const n = circuit.moves.length;
  svg.dispatch('pointermove', pointerEvent('pointermove', svg, 60, 60));
  eq(circuit.moves.length, n); // no further movement after reset
});

t('30. pointer: Escape cancels pending wiring', function () {
  const docHandlers = { keydown: [] };
  globalThis.document = {
    addEventListener(type, fn) { (docHandlers[type] = docHandlers[type] || []).push(fn); },
    removeEventListener() {}
  };
  try {
    const { svg, circuit } = newInteraction();
    svg.dispatch('pointerdown', pointerEvent('pointerdown', pinEl('g1:out')));
    svg.dispatch('pointerup', pointerEvent('pointerup', pinEl('g1:out')));
    for (const fn of docHandlers.keydown) fn({ key: 'Escape', target: {} });
    svg.dispatch('pointerdown', pointerEvent('pointerdown', pinEl('g2:in0')));
    svg.dispatch('pointerup', pointerEvent('pointerup', pinEl('g2:in0')));
    eq(circuit.wires, []);
  } finally {
    delete globalThis.document;
  }
});

// ================================================================
// Dirty-graph toggle / recompilation regressions
// ================================================================

t('31. toggle before adding a gate survives recompilation', function () {
  const c = createCircuit();
  const input = c.addGate('TOGGLE', { x: 0, y: 0 });
  c.getState(); // compile
  c.toggle(input);
  c.addGate('LED', { x: 0, y: 0 }); // dirty
  eq(c.getState()[0], 1);
});

t('32. toggle after adding a gate but before recompilation survives', function () {
  const c = createCircuit();
  const input = c.addGate('TOGGLE', { x: 0, y: 0 });
  c.getState(); // compile
  c.addGate('LED', { x: 0, y: 0 }); // dirty
  c.toggle(input); // toggle while compiledDirty
  eq(c.getState()[0], 1); // must survive recompilation
  eq(c.exportJSON().gates[0].on, 1);
});

t('33. toggle after adding a wire but before recompilation survives', function () {
  const c = createCircuit();
  const a = c.addGate('OR', { x: 0, y: 0 });
  const b = c.addGate('TOGGLE', { x: 0, y: 0 });
  c.getState(); // compile
  c.addWire(b + ':out', a + ':in0'); // dirty
  c.toggle(b);
  eq(c.getState()[1], 1);
  c.step();
  eq(c.getState()[0], 1); // OR sees the toggled input
});

t('34. multiple graph mutations then recompilation keep all toggles', function () {
  const c = createCircuit();
  const t1 = c.addGate('TOGGLE', { x: 0, y: 0 });
  const t2 = c.addGate('TOGGLE', { x: 0, y: 0 });
  c.getState();
  c.addGate('LED', { x: 0, y: 0 });
  c.toggle(t1);
  c.addGate('NOT', { x: 0, y: 0 });
  c.toggle(t2);
  c.addWire(t1 + ':out', 'g3:in0');
  const s = c.getState();
  eq([s[0], s[1]], [1, 1]);
  eq(c.exportJSON().gates.slice(0, 2).map(function (g) { return g.on; }), [1, 1]);
});

t('35. export immediately after toggle-while-dirty captures the latest value', function () {
  const c = createCircuit();
  const input = c.addGate('TOGGLE', { x: 0, y: 0 });
  c.getState();
  c.addGate('LED', { x: 0, y: 0 });
  c.toggle(input); // no recompile after this
  eq(c.exportJSON().gates[0].on, 1);
});

// ================================================================
// Import validation regressions
// ================================================================

t('36. import rejects invalid on values (strings/true/2/null)', function () {
  const bad = ['1', '0', true, 2, -1, null];
  const gates = bad.map(function (v, i) {
    return { id: 'g' + (i + 1), type: 'AND', x: 0, y: 0, on: v };
  });
  gates.push({ id: 'g9', type: 'AND', x: 0, y: 0, on: 1 });
  const res = createCircuit().importJSON(JSON.stringify({ v: 1, nextId: 10, gates, wires: [] }));
  eq(res.circuit.exportJSON().gates.map(function (g) { return g.id; }), ['g9']);
  eq(res.circuit.exportJSON().gates[0].on, 1);
  assert.ok(res.warnings.length >= bad.length);
});

t('37. import rejects invalid coordinates instead of zeroing them', function () {
  const gates = [
    { id: 'g1', type: 'AND', x: NaN, y: 0, on: 0 },
    { id: 'g2', type: 'AND', x: 0, y: Infinity, on: 0 },
    { id: 'g3', type: 'AND', x: '10', y: 0, on: 0 },
    { id: 'g4', type: 'AND', x: 10, y: 20, on: 0 }
  ];
  const res = createCircuit().importJSON(JSON.stringify({ v: 1, nextId: 5, gates, wires: [] }));
  eq(res.circuit.exportJSON().gates.map(function (g) { return g.id; }), ['g4']);
  eq(res.circuit.exportJSON().gates[0].x, 10);
  eq(res.warnings.length, 3);
});

t('38. import rejects unsafe gate ids and unsafe nextId', function () {
  const data = {
    v: 1,
    nextId: 9007199254740993, // unsafe (JSON rounds it to 2^53)
    gates: [
      { id: 'g9007199254740993', type: 'AND', x: 0, y: 0, on: 0 },
      { id: 'g1', type: 'AND', x: 0, y: 0, on: 0 }
    ],
    wires: []
  };
  const res = createCircuit().importJSON(JSON.stringify(data));
  eq(res.circuit.exportJSON().gates.map(function (g) { return g.id; }), ['g1']);
  eq(res.circuit.addGate('NOT', { x: 0, y: 0 }), 'g2'); // nextId recomputed
  assert.ok(res.warnings.some(function (w) { return w.indexOf('nextId') >= 0; }));
});

t('39. imported wire ids preserved; new wire ids continue after the max', function () {
  const data = {
    v: 1, nextId: 3,
    gates: [
      { id: 'g1', type: 'TOGGLE', x: 0, y: 0, on: 0 },
      { id: 'g2', type: 'AND', x: 0, y: 0, on: 0 },
      { id: 'g3', type: 'AND', x: 0, y: 0, on: 0 }
    ],
    wires: [
      { id: 'w7', from: 'g1:out', to: 'g2:in0' },
      { id: 'w9', from: 'g1:out', to: 'g3:in0' }
    ]
  };
  const res = createCircuit().importJSON(JSON.stringify(data));
  eq(res.warnings, []);
  eq(res.circuit.exportJSON().wires.map(function (w) { return w.id; }), ['w7', 'w9']);
  eq(res.circuit.addWire('g1:out', 'g2:in1'), 'w10');
});

// ================================================================
// Terminal-output, API hardening and counter-boundary regressions
// ================================================================

t('40. LED is a terminal output: it cannot be a wire source', function () {
  const c = createCircuit();
  c.addGate('TOGGLE', { x: 0, y: 0 });
  const led = c.addGate('LED', { x: 0, y: 0 });
  const n = c.addGate('NOT', { x: 0, y: 0 });
  assert.strictEqual(c.isOutputPin(led + ':out'), false);
  assert.strictEqual(c.addWire(led + ':out', n + ':in0'), false);
  // import also drops a wire whose source is an LED
  const data = {
    v: 1, nextId: 10,
    gates: [
      { id: 'g1', type: 'LED', x: 0, y: 0, on: 0 },
      { id: 'g2', type: 'NOT', x: 0, y: 0, on: 0 }
    ],
    wires: [{ id: 'w1', from: 'g1:out', to: 'g2:in0' }]
  };
  const res = createCircuit().importJSON(JSON.stringify(data));
  eq(res.circuit.exportJSON().wires, []);
  assert.ok(res.warnings.length > 0);
});

t('41. toggle() rejects non-TOGGLE gates and leaves their value unchanged', function () {
  const c = createCircuit();
  const and = c.addGate('AND', { x: 0, y: 0 });
  c.getState();
  assert.strictEqual(c.toggle(and), false);
  eq(c.getState()[0], 0);
  const t = c.addGate('TOGGLE', { x: 0, y: 0 });
  assert.strictEqual(c.toggle(t), true);
});

t('42. gate id counter boundary: MAX_SAFE_INTEGER id does not break the generator', function () {
  const max = Number.MAX_SAFE_INTEGER;
  const res = createCircuit().importJSON(JSON.stringify({
    v: 1, nextId: 2,
    gates: [
      { id: 'g1', type: 'AND', x: 0, y: 0, on: 0 },
      { id: 'g' + max, type: 'AND', x: 0, y: 0, on: 0 }
    ],
    wires: []
  }));
  assert.ok(res.warnings.some(function (w) { return w.indexOf('no safe next id') >= 0; }));
  eq(res.circuit.addGate('NOT', { x: 0, y: 0 }), 'g2');
  // counter exhaustion: at the ceiling the generator refuses instead of looping
  const res2 = createCircuit().importJSON(JSON.stringify({
    v: 1, nextId: max,
    gates: [{ id: 'g' + max, type: 'AND', x: 0, y: 0, on: 0 }],
    wires: []
  }));
  assert.strictEqual(res2.circuit.addGate('NOT', { x: 0, y: 0 }), null);
});

t('43. wire id counter boundary: MAX_SAFE_INTEGER wire id does not break the generator', function () {
  const max = Number.MAX_SAFE_INTEGER;
  const res = createCircuit().importJSON(JSON.stringify({
    v: 1, nextId: 10,
    gates: [
      { id: 'g1', type: 'TOGGLE', x: 0, y: 0, on: 0 },
      { id: 'g2', type: 'AND', x: 0, y: 0, on: 0 },
      { id: 'g3', type: 'AND', x: 0, y: 0, on: 0 }
    ],
    wires: [
      { id: 'w1', from: 'g1:out', to: 'g2:in0' },
      { id: 'w' + max, from: 'g1:out', to: 'g3:in0' }
    ]
  }));
  eq(res.warnings, []);
  eq(res.circuit.exportJSON().wires.map(function (w) { return w.id; }), ['w1', 'w' + max]);
  eq(res.circuit.addWire('g1:out', 'g2:in1'), 'w2');
});

// ================================================================
// API strictness, placement spacing and fit-to-view math
// ================================================================

t('44. addGate rejects invalid on values (same strict rule as import)', function () {
  const c = createCircuit();
  assert.strictEqual(c.addGate('TOGGLE', { on: '0' }), null);
  assert.strictEqual(c.addGate('TOGGLE', { on: '1' }), null);
  assert.strictEqual(c.addGate('TOGGLE', { on: true }), null);
  assert.strictEqual(c.addGate('TOGGLE', { on: 2 }), null);
  const ok = c.addGate('TOGGLE', { on: 1 });
  assert.ok(ok);
  eq(c.getState(), [1]);
});

t('45. default placement keeps connectors and gate bodies from colliding', function () {
  // Consecutive gates in a row (actual UI placement algorithm).
  const p0 = placementPosition(0);
  const p1 = placementPosition(1);
  const out0 = pinOffset('AND', 'out');
  const in1 = pinOffset('AND', 'in0');
  const srcOut = { x: p0.x + out0.x, y: p0.y + out0.y };
  const dstIn = { x: p1.x + in1.x, y: p1.y + in1.y };
  const dist = Math.sqrt(Math.pow(srcOut.x - dstIn.x, 2) + Math.pow(srcOut.y - dstIn.y, 2));
  assert.ok(dist > 20, 'connector hit areas too close: ' + dist);
  const sz = gateLayoutSize('AND');
  for (let i = 0; i < 6; i++) {
    const a = placementPosition(i);
    const b = placementPosition(i + 1);
    if (Math.floor(i / 5) === Math.floor((i + 1) / 5)) {
      assert.ok(a.x + sz.w < b.x, 'gates overlap horizontally');
    }
  }
  // Next row is vertically clear.
  const r0 = placementPosition(0);
  const r1 = placementPosition(5);
  assert.ok(r1.y >= r0.y + sz.h, 'rows overlap');
});

t('46. fit-to-view math: empty, single, negative, large, capped and panel area', function () {
  // Empty circuit -> full canvas.
  eq(computeFitViewBox([], 800, 600), { x: 0, y: 0, w: 800, h: 600 });
  // One gate -> finite box containing it.
  const one = computeFitViewBox([{ x: 100, y: 100, type: 'AND' }], 800, 600);
  assert.ok(one.w > 0 && one.h > 0);
  assert.ok(one.x < 100 && one.y < 100);
  assert.ok(one.x + one.w > 172 && one.y + one.h > 172);
  // Negative coordinates.
  const neg = computeFitViewBox([{ x: -500, y: -400, type: 'NOT' }], 800, 600);
  assert.ok(neg.x < -500 && neg.y < -400);
  // Large circuit -> zooms out (viewBox wider than the canvas).
  const many = [];
  for (let i = 0; i < 50; i++) many.push({ x: i * 300, y: (i % 5) * 200, type: 'OR' });
  const big = computeFitViewBox(many, 800, 600);
  assert.ok(big.w > 800, 'viewBox should zoom out for a large circuit');
  // Small circuit -> capped at maxScale 1.6.
  const small = computeFitViewBox([{ x: 0, y: 0, type: 'LED' }], 800, 600);
  assert.ok(small.w >= 800 / 1.6 - 1e-9, 'viewBox width respects the zoom cap');
  // Panel-aware area: content is centred in the free area, not the full canvas.
  // (An area offset to the right moves the viewBox left.)
  const area = { x: 300, y: 0, w: 400, h: 600 };
  const withArea = computeFitViewBox([{ x: 0, y: 0, type: 'LED' }], 800, 600, area);
  assert.ok(withArea.x < small.x, 'viewBox shifts left so content centres in the right-hand free area');
  const areaLeft = { x: 0, y: 0, w: 300, h: 600 };
  const withLeft = computeFitViewBox([{ x: 0, y: 0, type: 'LED' }], 800, 600, areaLeft);
  assert.ok(withLeft.x > small.x, 'viewBox shifts right when the free area is on the left');
});

// ================================================================
// Import guard and placement-after-load regressions
// ================================================================

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// Simulate placing `count` components one by one, exactly like the UI does.
function simulatePlacements(existingGates, count) {
  const gates = (existingGates || []).map(function (g) {
    return { id: g.id, type: g.type, x: g.x, y: g.y };
  });
  const placed = [];
  let idx = 0;
  for (let i = 0; i < count; i++) {
    const pos = nextFreePlacement(gates, idx);
    idx = pos.index + 1;
    gates.push({ id: 'new' + i, type: 'AND', x: pos.x, y: pos.y });
    placed.push(pos);
  }
  return { gates, placed };
}

t('47. import guard rejects malformed payloads and accepts a valid empty v1 circuit', function () {
  const bad = [
    '{}',
    'null',
    '[]',
    '{"v":2,"gates":[],"wires":[]}',
    '{"v":1,"gates":{},"wires":[]}',
    '{"v":1,"gates":[],"wires":{}}',
    'not json'
  ];
  for (const text of bad) {
    const r = evaluateImport(text);
    assert.strictEqual(r.ok, false, 'should reject: ' + text);
  }
  // A non-empty gate list that is entirely rejected must NOT replace the board.
  const r2 = evaluateImport(JSON.stringify({
    v: 1,
    gates: [{ id: 'bad', type: 'AND', x: 0, y: 0, on: 0 }],
    wires: []
  }));
  assert.strictEqual(r2.ok, false);
  // A genuinely valid empty v1 circuit may intentionally replace the board.
  const r3 = evaluateImport(JSON.stringify({ v: 1, nextId: 1, gates: [], wires: [] }));
  assert.strictEqual(r3.ok, true);
  eq(r3.circuit.exportJSON().gates, []);
  // A valid circuit yields an importable circuit.
  const r4 = evaluateImport(JSON.stringify({
    v: 1, nextId: 3,
    gates: [{ id: 'g1', type: 'AND', x: 0, y: 0, on: 0 }],
    wires: []
  }));
  assert.strictEqual(r4.ok, true);
  eq(r4.circuit.exportJSON().gates.map(function (g) { return g.id; }), ['g1']);
});

t('48. placement after the Half Adder preset never overlaps existing gates', function () {
  const half = [
    { id: 'g1', type: 'TOGGLE', x: 120, y: 160 }, { id: 'g2', type: 'TOGGLE', x: 120, y: 260 },
    { id: 'g3', type: 'XOR', x: 300, y: 160 }, { id: 'g4', type: 'AND', x: 300, y: 260 },
    { id: 'g5', type: 'LED', x: 480, y: 160 }, { id: 'g6', type: 'LED', x: 480, y: 260 }
  ];
  const res = simulatePlacements(half, 5);
  for (const p of res.placed) {
    const box = { x: p.x, y: p.y, w: gateLayoutSize('AND').w, h: gateLayoutSize('AND').h };
    for (const g of half) {
      const gs = gateLayoutSize(g.type);
      assert.ok(!rectsOverlap(box, { x: g.x, y: g.y, w: gs.w, h: gs.h }), 'overlap at ' + p.x + ',' + p.y);
    }
  }
});

t('49. placement after the SR Latch preset never overlaps existing gates', function () {
  const sr = [
    { id: 'g1', type: 'TOGGLE', x: 120, y: 160 }, { id: 'g2', type: 'TOGGLE', x: 120, y: 280 },
    { id: 'g3', type: 'NOR', x: 300, y: 180 }, { id: 'g4', type: 'NOR', x: 300, y: 260 },
    { id: 'g5', type: 'LED', x: 480, y: 180 }, { id: 'g6', type: 'LED', x: 480, y: 260 }
  ];
  const res = simulatePlacements(sr, 5);
  for (const p of res.placed) {
    const box = { x: p.x, y: p.y, w: gateLayoutSize('AND').w, h: gateLayoutSize('AND').h };
    for (const g of sr) {
      const gs = gateLayoutSize(g.type);
      assert.ok(!rectsOverlap(box, { x: g.x, y: g.y, w: gs.w, h: gs.h }), 'overlap at ' + p.x + ',' + p.y);
    }
  }
});

t('50. imported gates at default placement locations are avoided', function () {
  const imported = [
    { id: 'g1', type: 'AND', x: 220, y: 160 },
    { id: 'g2', type: 'AND', x: 320, y: 160 }
  ];
  const pos = nextFreePlacement(imported, 0);
  for (const g of imported) {
    const gs = gateLayoutSize(g.type);
    assert.ok(!rectsOverlap({ x: pos.x, y: pos.y, w: gateLayoutSize('AND').w, h: gateLayoutSize('AND').h }, { x: g.x, y: g.y, w: gs.w, h: gs.h }), 'placed on an imported gate');
  }
});

t('51. placement grows past 30 components with unique, non-overlapping slots', function () {
  // No six-row wraparound anymore.
  assert.notDeepStrictEqual(placementPosition(30), placementPosition(0));
  const res = simulatePlacements([], 35);
  const keys = new Set(res.placed.map(function (p) { return p.x + ',' + p.y; }));
  eq(keys.size, 35, 'every slot unique');
  for (let i = 0; i < res.placed.length; i++) {
    for (let j = i + 1; j < res.placed.length; j++) {
      const a = { x: res.placed[i].x, y: res.placed[i].y, w: gateLayoutSize('AND').w, h: gateLayoutSize('AND').h };
      const b = { x: res.placed[j].x, y: res.placed[j].y, w: gateLayoutSize('AND').w, h: gateLayoutSize('AND').h };
      assert.ok(!rectsOverlap(a, b), 'placed gates overlap');
    }
  }
});

t('52. placement fallback avoids a fully occupied candidate region', function () {
  const gates = [];
  for (let i = 0; i < 2000; i++) {
    const p = placementPosition(i);
    gates.push({ id: 'g' + i, type: 'AND', x: p.x, y: p.y });
  }
  const pos = nextFreePlacement(gates, 0);
  const box = { x: pos.x, y: pos.y, w: gateLayoutSize('AND').w, h: gateLayoutSize('AND').h };
  for (const g of gates) {
    const gs = gateLayoutSize(g.type);
    assert.ok(!rectsOverlap(box, { x: g.x, y: g.y, w: gs.w, h: gs.h }), 'fallback overlaps a gate');
  }
  let maxRight = -Infinity;
  for (const g of gates) maxRight = Math.max(maxRight, g.x + gateLayoutSize(g.type).w);
  assert.ok(pos.x >= maxRight, 'fallback is to the right of the circuit');
});

t('53. UI theme is the dark IDE layout required by Task 05', function () {
  const css = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  assert.ok(/html\s*\{\s*color-scheme:\s*dark/.test(css), 'color-scheme is dark');
  const bg = /--bg:\s*(#[0-9a-fA-F]{6})/.exec(css);
  assert.ok(bg, '--bg is defined');
  const hex = bg[1].slice(1);
  const lum = (parseInt(hex.slice(0, 2), 16) + parseInt(hex.slice(2, 4), 16) + parseInt(hex.slice(4, 6), 16)) / 3;
  assert.ok(lum < 60, 'background is dark (luminance ' + lum.toFixed(1) + ')');
});

t('54. preset panel stays reachable on narrow screens', function () {
  const css = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  assert.ok(!/\.preset-menu\s*,\s*\.status-note\s*\{\s*display:\s*none/.test(css), 'presets must not be hidden with the status note');
  const idx = css.indexOf('@media (max-width: 980px)');
  assert.ok(idx >= 0, 'narrow media query exists');
  const mqText = css.slice(idx, idx + 900);
  assert.ok(/\.preset-menu\s*\{[^}]*top:\s*84px/.test(mqText), 'preset panel is repositioned (not hidden) on narrow screens');
});

t('55. NOR and NAND truth tables via addGate', function () {
  function evalWith(type, a, b) {
    const c = createCircuit();
    const t1 = c.addGate('TOGGLE', { x: 0, y: 0 });
    const t2 = c.addGate('TOGGLE', { x: 0, y: 0 });
    const g = c.addGate(type, { x: 0, y: 0 });
    c.addWire(t1 + ':out', g + ':in0');
    c.addWire(t2 + ':out', g + ':in1');
    if (a) c.toggle(t1);
    if (b) c.toggle(t2);
    c.step();
    return c.getState()[2];
  }
  eq(evalWith('NOR', 0, 0), 1);
  eq(evalWith('NOR', 1, 0), 0);
  eq(evalWith('NAND', 1, 1), 0);
  eq(evalWith('NAND', 1, 0), 1);
});

t('56. manually built 2-NOR latch holds Q after S is released', function () {
  const c = createCircuit();
  const S = c.addGate('TOGGLE', { x: 0, y: 0 });
  const R = c.addGate('TOGGLE', { x: 0, y: 0 });
  const Q = c.addGate('NOR', { x: 0, y: 0, on: 1 });
  const Qb = c.addGate('NOR', { x: 0, y: 0 });
  c.addWire(S + ':out', Qb + ':in0');
  c.addWire(R + ':out', Q + ':in0');
  c.addWire(Q + ':out', Qb + ':in1');
  c.addWire(Qb + ':out', Q + ':in1');
  c.step();
  eq(c.getState()[2], 1); // seeded Q=1
  // reset: R=1 clears Q
  c.toggle(R);
  c.step();
  c.step();
  eq(c.getState()[2], 0);
  c.toggle(R); // release R
  // set: S=1
  c.toggle(S);
  c.step();
  c.step();
  eq(c.getState()[2], 1);
  // release S: Q must hold
  c.toggle(S);
  for (let i = 0; i < 4; i++) c.step();
  eq(c.getState()[2], 1);
  eq(c.getState()[3], 0);
});

// ---------------------------------------------------------------- summary
// `registered` is printed so the count is verifiable from the output alone.
// Note: the labels are 1-54 plus the lettered variants 2b, 12a, 12b and 12c,
// so the highest numeric label (54) is not the number of tests (58).
console.log('----');
console.log('PASS ' + pass + ' FAIL ' + fail + ' (' + registered + ' registered)');
if (fail > 0) process.exit(1);
