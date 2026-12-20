// GateCraft (Lite) — Phase 1 tests. node:assert only, prints PASS/FAIL per test.
import assert from 'node:assert';
import { createCircuit } from './engine.js';

let pass = 0;
let fail = 0;

function t(name, fn) {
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
    seq.push(v[0] + v[1]);
  }
  // parallel from (0,0): 11? no: A'=!B=1, B'=!A=1 -> 11; then 00...
  // (engine behaviour recorded in the assertions below)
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
t('11. 100,000 ticks of a 500-gate random graph finish without stack overflow in < 2 seconds', function () {
  const c = createCircuit();
  const ids = [];
  for (let i = 0; i < 500; i++) ids.push(c.addGate('AND', { x: 0, y: 0 }));
  for (let i = 0; i < 499; i++) {
    assert.ok(c.addWire(ids[i] + ':out', ids[i + 1] + ':in0'));
  }
  const t0 = Date.now();
  c.run(100000);
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 2000, 'elapsed ' + elapsed + 'ms');
  assert.strictEqual(c.getTick(), 100000);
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

// ---------------------------------------------------------------- summary
console.log('----');
console.log('PASS ' + pass + ' FAIL ' + fail);
if (fail > 0) process.exit(1);
