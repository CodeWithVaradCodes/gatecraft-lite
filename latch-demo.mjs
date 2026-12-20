// GateCraft (Lite) — tiny CLI demo: prints the tick table of the NOR SR latch.
import { createCircuit } from './engine.js';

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
  return { c: c, S: S, R: R };
}

const { c, S, R } = norLatch();
console.log('NOR SR latch — tick table (S=0, R=0; the symmetric zero state oscillates)');
for (let t = 1; t <= 8; t++) {
  c.step();
  const v = c.getState(); // [S, R, Q, Qb]
  console.log(
    'tick ' + t + '  S=' + (v[0] ? 1 : 0) + ' R=' + (v[1] ? 1 : 0) + ' Q=' + (v[2] ? 1 : 0) + ' Qb=' + (v[3] ? 1 : 0)
  );
}
