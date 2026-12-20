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
  const values = new Map(); // gateId -> 0|1 (mirror of the runtime state)
  let wireSeq = 1;
  let nextIdVal = 1;
  let tickCount = 0;

  // Compiled-graph bookkeeping. Any topology mutation sets compiledDirty;
  // getState()/step() recompile lazily, preserving runtime values by gate id.
  let compiledDirty = true;
  let compiledIds = []; // gate ids in the same order as state/next
  let compiledGates = []; // gate object refs in the same order
  let compiledIndex = new Map(); // gate id -> index in state/next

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
    // LED is a terminal output indicator: it has no usable output pin, so
    // an LED can never be the source of a wire (keeps simulation order-free).
    return !!g && g.type !== 'LED' && pin === outputPinName(id);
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
    // Only the numeric 1 is HIGH: truthy strings like "0" never become HIGH.
    const g = { id: id, type: type, x: isNum(x) ? x : 0, y: isNum(y) ? y : 0, on: on === 1 ? 1 : 0 };
    gates.set(id, g);
    values.set(id, g.on ? 1 : 0);
    compiledDirty = true;
    return g;
  }

  function addGate(type, opts) {
    if (!isKnownType(type)) return null;
    const o = (opts && typeof opts === 'object') ? opts : {};
    // Same strict state rule as import: only numeric 0 or 1.
    if (typeof o.on !== 'undefined' && !(o.on === 0 || o.on === 1)) return null;
    // Counter-exhaustion/collision guard: skip taken ids and refuse to
    // generate once the counter can no longer be a safe integer.
    let id = null;
    while (Number.isSafeInteger(nextIdVal)) {
      const cand = 'g' + nextIdVal;
      nextIdVal++;
      if (!gates.has(cand)) { id = cand; break; }
    }
    if (!id) return null;
    return createGate(id, type, o.x, o.y, o.on) ? id : null;
  }

  function addGateWithId(id, type, x, y, on) {
    // Strict validation for imported records: documented id format, safe
    // integer suffix, finite numeric coordinates and a numeric 0/1 state.
    if (typeof id !== 'string' || !/^g\d+$/.test(id)) return null;
    if (!Number.isSafeInteger(parseInt(id.slice(1), 10))) return null;
    if (!isNum(x) || !isNum(y)) return null;
    if (!(on === 0 || on === 1)) return null;
    return createGate(id, type, x, y, on);
  }

  // ---------- wires ----------

  function wireCore(id, from, to) {
    if (typeof id !== 'string' || !id) return false;
    if (!isOutputPin(from)) return false;
    if (!isInputPin(to)) return false;
    if (wireByTo.has(to)) return false; // an input pin accepts at most one wire
    if (wires.has(id)) return false; // duplicate wire id
    const w = { id: id, from: from, to: to };
    wires.set(id, w);
    wireByTo.set(to, id);
    // keep the auto-id sequence ahead of any explicit (imported) wire id,
    // but never let it overflow into an unsafe integer
    const m = /^w(\d+)$/.exec(id);
    if (m) {
      const num = parseInt(m[1], 10);
      if (Number.isSafeInteger(num + 1) && num >= wireSeq) wireSeq = num + 1;
    }
    compiledDirty = true;
    return id;
  }

  function addWire(from, to) {
    // Counter-exhaustion/collision guard (see addGate).
    let id = null;
    while (Number.isSafeInteger(wireSeq)) {
      const cand = 'w' + wireSeq;
      wireSeq++;
      if (!wires.has(cand)) { id = cand; break; }
    }
    if (!id) return false;
    return wireCore(id, from, to);
  }

  function addWireWithId(id, from, to) {
    return wireCore(id, from, to);
  }

  function removeWire(id) {
    const w = wires.get(id);
    if (!w) return false;
    wires.delete(id);
    wireByTo.delete(w.to);
    compiledDirty = true;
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
    compiledDirty = true;
    return true;
  }

  // ---------- simulation ----------

  function compile() {
    // Preserve current runtime outputs by gate id before rebuilding. The
    // per-gate values (values Map / gate.on) are kept authoritative: they are
    // updated after every tick and by toggle(), including while the graph is
    // dirty. The old state buffer may be stale (e.g. a toggle after addGate
    // but before recompilation), so it is never used to override them.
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
    const gateRefs = new Array(n);
    let hasLED = false;
    for (let i = 0; i < n; i++) {
      const id = ids[i];
      const g = gates.get(id);
      if (g.type === 'LED') hasLED = true;
      // Latest per-gate runtime value (authoritative), by gate id.
      let v = values.has(id) ? values.get(id) : (g.on ? 1 : 0);
      v = v ? 1 : 0;
      state[i] = v;
      next[i] = v;
      g.on = v; // keep gate.on in sync with the runtime state
      values.set(id, v);
      gateRefs[i] = g;
    }
    this.state = state;
    this.next = next;
    this.type = type;
    this.src0 = src0;
    this.src1 = src1;
    compiledIds = ids;
    compiledGates = gateRefs;
    compiledIndex = index;
    this.hasLED = hasLED;
    compiledDirty = false;
    return this;
  }

  function step() {
    if (compiledDirty || !this.state) this.compile();
    const s = this.state;
    const n = this.next;
    const ty = this.type;
    const src0 = this.src0;
    const src1 = this.src1;
    // Pass 1: every gate reads only the previous tick's state (double buffering).
    let changedAny = false;
    for (let i = 0; i < s.length; i++) {
      const t = ty[i];
      if (t === 'TOGGLE') {
        // zero-delay source: keep the toggled value
        n[i] = s[i];
        continue;
      }
      const a = src0[i] >= 0 ? s[src0[i]] : 0;
      const b = src1[i] >= 0 ? s[src1[i]] : 0;
      const nv = evalGate(t, a, b) ? 1 : 0;
      n[i] = nv;
      if (nv !== s[i]) changedAny = true;
    }
    // Pass 2: LED is passive — it copies its input's new value (no extra delay).
    // Skipped entirely when the circuit has no LED gates.
    if (this.hasLED) {
      for (let i = 0; i < n.length; i++) {
        if (ty[i] === 'LED') {
          const si = src0[i];
          const nv = (si >= 0) ? n[si] : 0;
          n[i] = nv;
          if (nv !== s[i]) changedAny = true;
        }
      }
    }
    // swap buffers
    const tmp = s;
    this.state = n;
    this.next = tmp;
    // Synchronize the authoritative per-gate values (values Map + gate.on)
    // after the completed tick. Only changed gates are written, and a settled
    // tick (nothing changed) skips the scan entirely.
    if (changedAny) {
      for (let i = 0; i < this.state.length; i++) {
        const nv = this.state[i];
        const g = compiledGates[i];
        if (g.on !== nv) {
          g.on = nv;
          values.set(compiledIds[i], nv);
        }
      }
    }
    tickCount++;
  }

  function run(n) {
    if (typeof n !== 'number' || n < 0 || !Number.isFinite(n)) n = 0;
    for (let i = 0; i < n; i++) this.step();
  }

  function toggle(id) {
    const g = gates.get(id);
    // Only TOGGLE inputs are user-settable sources.
    if (!g || g.type !== 'TOGGLE') return false;
    let nv;
    if (!compiledDirty && this.state && this.next && compiledIndex.has(id)) {
      // Zero-delay source: write both buffers immediately.
      const i = compiledIndex.get(id);
      nv = this.state[i] ? 0 : 1;
      this.state[i] = nv;
      this.next[i] = nv;
    } else {
      // Not compiled (or stale): record on the gate; compile() will seed it.
      nv = g.on ? 0 : 1;
    }
    g.on = nv;
    values.set(id, nv);
    return true;
  }

  function getState() {
    if (compiledDirty || !this.state) this.compile();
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
      // Enforce the documented g<number> gate id format.
      if (!/^g\d+$/.test(g.id)) {
        warnings.push('Dropped gate id (invalid format): ' + g.id);
        continue;
      }
      if (ids.has(g.id)) {
        warnings.push('Dropped duplicate gate id: ' + g.id);
        continue;
      }
      const num = parseInt(g.id.slice(1), 10);
      if (!Number.isSafeInteger(num)) {
        warnings.push('Dropped gate id (unsafe number): ' + g.id);
        continue;
      }
      // Missing legacy fields default; present-but-invalid values are rejected
      // (never silently coerced to 0).
      const gx = (typeof g.x === 'undefined') ? 0 : g.x;
      const gy = (typeof g.y === 'undefined') ? 0 : g.y;
      const gon = (typeof g.on === 'undefined') ? 0 : g.on;
      if (!isNum(gx) || !isNum(gy)) {
        warnings.push('Dropped gate (invalid coordinates): ' + g.id);
        continue;
      }
      if (!(gon === 0 || gon === 1)) {
        warnings.push('Dropped gate (invalid on, must be numeric 0 or 1): ' + g.id);
        continue;
      }
      if (num > maxNum) maxNum = num;
      const ok = c.addGateWithId(g.id, g.type, gx, gy, gon);
      if (!ok) {
        warnings.push('Dropped gate (invalid data): ' + g.id);
        continue;
      }
      ids.add(g.id);
    }

    // Validate nextId as a positive safe integer (warn and recompute otherwise).
    const fileNextValid =
      typeof data.nextId === 'number' && Number.isSafeInteger(data.nextId) && data.nextId > 0;
    if (typeof data.nextId !== 'undefined' && !fileNextValid) {
      warnings.push('Invalid nextId (' + data.nextId + '), recomputed');
    }

    const wireIds = new Set();
    for (const w of data.wires) {
      if (!w || typeof w !== 'object' || typeof w.id !== 'string' || !w.id) {
        warnings.push('Dropped invalid wire entry');
        continue;
      }
      if (wireIds.has(w.id)) {
        warnings.push('Dropped duplicate wire id: ' + w.id);
        continue;
      }
      wireIds.add(w.id);
      if (!c.isOutputPin(w.from) || !c.isInputPin(w.to)) {
        warnings.push('Dropped dangling wire: ' + w.id);
        continue;
      }
      if (c.hasWireFor(w.to)) {
        warnings.push('Dropped duplicate input wire: ' + w.id);
        continue;
      }
      // Preserve the imported wire id exactly.
      const wid = c.addWireWithId(w.id, w.from, w.to);
      if (!wid) {
        warnings.push('Dropped invalid wire: ' + w.id);
        continue;
      }
    }
    // nextId rule: nextId = max(max numeric gate id + 1, file.nextId)
    let base = maxNum + 1;
    if (!Number.isSafeInteger(base)) {
      // The imported id is at the safe-integer ceiling: no safe next id exists.
      warnings.push('Imported gate id leaves no safe next id; generator reset');
      base = 1;
    }
    if (fileNextValid && data.nextId > base) base = data.nextId;
    if (!(base >= 1)) base = 1;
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
    addWireWithId: addWireWithId,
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
