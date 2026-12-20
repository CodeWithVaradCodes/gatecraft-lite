// GateCraft (Lite) engine — DOM-free ES module.
// Pure logic only; all I/O (DOM, storage, clock) is injected by the UI layer.
// No recursion anywhere (compile / step / import / delete are all iterative).

const INPUT_PINS = {
  AND: ['in0', 'in1'],
  OR: ['in0', 'in1'],
  XOR: ['in0', 'in1'],
  NOR: ['in0', 'in1'],
  NAND: ['in0', 'in1'],
  NOT: ['in0'],
  LED: ['in0'],
  TOGGLE: []
};

function isKnownType(t) {
  return Object.prototype.hasOwnProperty.call(INPUT_PINS, t);
}

function evalGate(type, a, b) {
  switch (type) {
    case 'AND': return (a && b) ? 1 : 0;
    case 'OR': return (a || b) ? 1 : 0;
    case 'XOR': return (a ^ b) ? 1 : 0;
    case 'NOR': return (a || b) ? 0 : 1;
    case 'NAND': return (a && b) ? 0 : 1;
    case 'NOT': return a ? 0 : 1;
    case 'LED': return a ? 1 : 0;
    default: return 0;
  }
}

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function createCircuit() {
  const gates = new Map(); // id -> {id, type, x, y, on}
  const wires = new Map(); // wireId -> {id, from, to}
  const wireByTo = new Map(); // target pin -> wireId
  const values = new Map(); // gateId -> 0|1
  let wireSeq = 1;
  let nextIdVal = 1;
  let tickCount = 0;

  function inputPinName(gateId, pin) {
    return gateId + ':' + pin;
  }
  function outputPinName(gateId) {
    return gateId + ':out';
  }

  function isOutputPin(pin) {
    if (typeof pin !== 'string') return false;
    const i = pin.indexOf(':');
    if (i < 0) return false;
    const id = pin.slice(0, i);
    const g = gates.get(id);
    return !!g && pin === outputPinName(id);
  }

  function isInputPin(pin) {
    if (typeof pin !== 'string') return false;
    const i = pin.indexOf(':');
    if (i < 0) return false;
    const id = pin.slice(0, i);
    const g = gates.get(id);
    if (!g || !isKnownType(g.type)) return false;
    return INPUT_PINS[g.type].indexOf(pin.slice(i + 1)) !== -1;
  }

  // ---------- gate creation ----------

  function createGate(id, type, x, y, on) {
    if (!isKnownType(type)) return null;
    if (gates.has(id)) return null;
    const g = { id: id, type: type, x: isNum(x) ? x : 0, y: isNum(y) ? y : 0, on: on ? 1 : 0 };
    gates.set(id, g);
    values.set(id, g.on ? 1 : 0);
    return g;
  }

  function addGate(type, opts) {
    if (!isKnownType(type)) return null;
    const o = (opts && typeof opts === 'object') ? opts : {};
    const id = 'g' + nextIdVal++;
    return createGate(id, type, o.x, o.y, o.on) ? id : null;
  }

  function addGateWithId(id, type, x, y, on) {
    return createGate(id, type, x, y, on);
  }

  // ---------- wires ----------

  function addWire(from, to) {
    if (!isOutputPin(from)) return false;
    if (!isInputPin(to)) return false;
    if (wireByTo.has(to)) return false; // an input pin accepts at most one wire
    const id = 'w' + wireSeq++;
    const w = { id: id, from: from, to: to };
    wires.set(id, w);
    wireByTo.set(to, id);
    return id;
  }

  function removeWire(id) {
    const w = wires.get(id);
    if (!w) return false;
    wires.delete(id);
    wireByTo.delete(w.to);
    return true;
  }

  function removeGate(id) {
    if (!gates.has(id)) return false;
    gates.delete(id);
    for (const w of Array.from(wires.values())) {
      if (w.from.indexOf(id + ':') === 0 || w.to.indexOf(id + ':') === 0) {
        wires.delete(w.id);
        wireByTo.delete(w.to);
      }
    }
    values.delete(id);
    return true;
  }

  // ---------- simulation ----------

  function compile() {
    const ids = [];
    for (const id of gates.keys()) ids.push(id);
    const n = ids.length;
    const type = new Array(n);
    const src0 = new Array(n).fill(-1);
    const src1 = new Array(n).fill(-1);
    const index = new Map();
    for (let i = 0; i < n; i++) index.set(ids[i], i);

    for (let i = 0; i < n; i++) {
      const g = gates.get(ids[i]);
      type[i] = g.type;
      const ips = INPUT_PINS[g.type];
      for (let k = 0; k < ips.length; k++) {
        const pin = ips[k];
        const wid = wireByTo.get(inputPinName(ids[i], pin));
        if (wid !== undefined) {
          const w = wires.get(wid);
          const fromId = w.from.slice(0, w.from.indexOf(':'));
          const si = index.get(fromId);
          if (si !== undefined) {
            if (k === 0) src0[i] = si;
            else if (k === 1) src1[i] = si;
          }
        }
      }
    }

    const state = new Uint8Array(n);
    const next = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const v = values.get(ids[i]);
      state[i] = (v === 1) ? 1 : 0;
      next[i] = state[i];
    }
    this.state = state;
    this.next = next;
    this.type = type;
    this.src0 = src0;
    this.src1 = src1;
    return this;
  }

  function step() {
    if (!this.state) this.compile();
    const s = this.state;
    const n = this.next;
    const ty = this.type;
    const src0 = this.src0;
    const src1 = this.src1;
    // Pass 1: every gate reads only the previous tick's state (double buffering).
    for (let i = 0; i < s.length; i++) {
      const t = ty[i];
      if (t === 'TOGGLE') {
        // zero-delay source: keep the toggled value
        n[i] = s[i];
        continue;
      }
      const a = src0[i] >= 0 ? s[src0[i]] : 0;
      const b = src1[i] >= 0 ? s[src1[i]] : 0;
      n[i] = evalGate(t, a, b) ? 1 : 0;
    }
    // Pass 2: LED is passive — it copies its input's new value (no extra delay).
    for (let i = 0; i < n.length; i++) {
      if (ty[i] === 'LED') {
        const si = src0[i];
        n[i] = (si >= 0) ? n[si] : 0;
      }
    }
    // swap buffers
    const tmp = s;
    this.state = n;
    this.next = tmp;
    tickCount++;
  }

  function run(n) {
    if (typeof n !== 'number' || n < 0 || !Number.isFinite(n)) n = 0;
    for (let i = 0; i < n; i++) this.step();
  }

  function toggle(id) {
    const g = gates.get(id);
    if (!g) return false;
    const cur = (values.get(id) === 1) ? 1 : 0;
    const nv = cur ? 0 : 1;
    values.set(id, nv);
    if (this.state) {
      // find index of gate id (state arrays follow gate insertion order)
      let i = -1;
      let k = 0;
      for (const gid of gates.keys()) {
        if (gid === id) { i = k; break; }
        k++;
      }
      if (i >= 0) {
        this.state[i] = nv;
        this.next[i] = nv;
      }
    }
    return true;
  }

  function getState() {
    if (!this.state) this.compile();
    return Array.prototype.slice.call(this.state);
  }

  function getTick() {
    return tickCount;
  }

  // ---------- serialization ----------

  function exportJSON() {
    const gatesArr = [];
    for (const [id, g] of gates) {
      gatesArr.push({ id: id, type: g.type, x: g.x, y: g.y, out: outputPinName(id), on: g.on ? 1 : 0 });
    }
    const wiresArr = [];
    for (const [id, w] of wires) {
      wiresArr.push({ id: id, from: w.from, to: w.to });
    }
    return { v: 1, nextId: nextIdVal, gates: gatesArr, wires: wiresArr };
  }

  function importJSON(str) {
    let data;
    try {
      data = JSON.parse(str);
    } catch (e) {
      return { circuit: createCircuit(), warnings: ['Invalid JSON'] };
    }
    if (!data || typeof data !== 'object' || data.v !== 1 || !Array.isArray(data.gates) || !Array.isArray(data.wires)) {
      return { circuit: createCircuit(), warnings: ['Invalid schema'] };
    }
    const c = createCircuit();
    const warnings = [];
    const ids = new Set();
    let maxNum = 0;
    for (const g of data.gates) {
      if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !isKnownType(g.type)) {
        warnings.push('Dropped invalid gate entry');
        continue;
      }
      if (ids.has(g.id)) {
        warnings.push('Dropped duplicate gate id: ' + g.id);
        continue;
      }
      const m = /^g(\d+)$/.exec(g.id);
      if (m) {
        const num = parseInt(m[1], 10);
        if (num > maxNum) maxNum = num;
      }
      const ok = c.addGateWithId(g.id, g.type, g.x, g.y, g.on);
      if (!ok) {
        warnings.push('Dropped gate (invalid data): ' + g.id);
        continue;
      }
      ids.add(g.id);
    }
    for (const w of data.wires) {
      if (!w || typeof w !== 'object' || typeof w.id !== 'string') {
        warnings.push('Dropped invalid wire entry');
        continue;
      }
      if (!c.isOutputPin(w.from) || !c.isInputPin(w.to)) {
        warnings.push('Dropped dangling wire: ' + w.id);
        continue;
      }
      if (c.hasWireFor(w.to)) {
        warnings.push('Dropped duplicate input wire: ' + w.id);
        continue;
      }
      const wid = c.addWire(w.from, w.to);
      if (!wid) {
        warnings.push('Dropped invalid wire: ' + w.id);
        continue;
      }
    }
    // nextId rule: nextId = max(file.nextId, max numeric id) + 1
    // nextId rule: nextId = max(max numeric id + 1, file.nextId)
    let base = maxNum + 1;
    const fileNext = (typeof data.nextId === 'number' && isNum(data.nextId)) ? data.nextId : 0;
    if (base < fileNext) base = fileNext;
    c.setNextId(base);
    return { circuit: c, warnings: warnings };
  }

  function hasWireFor(pin) {
    return wireByTo.has(pin);
  }

  function moveGate(id, x, y) {
    const g = gates.get(id);
    if (!g) return false;
    g.x = isNum(x) ? x : g.x;
    g.y = isNum(y) ? y : g.y;
    return true;
  }

  return {
    isOutputPin: isOutputPin,
    isInputPin: isInputPin,
    hasWireFor: hasWireFor,
    setNextId: function (v) { nextIdVal = v; },
    addGate: addGate,
    addGateWithId: addGateWithId,
    removeGate: removeGate,
    addWire: addWire,
    removeWire: removeWire,
    toggle: toggle,
    moveGate: moveGate,
    compile: compile,
    step: step,
    run: run,
    getState: getState,
    getTick: getTick,
    exportJSON: exportJSON,
    importJSON: importJSON
  };
}
