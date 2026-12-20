// Prototype renderer: same API as ../render.js but draws recognizable gate icons
// (MechSimulator-style clean gate symbols) and a cleaner board look.
// Pin coordinates are DOM-driven (interaction uses getBoundingClientRect), so
// we can improve layout as long as we render pin elements at the right positions.

const SVG_NS = 'http://www.w3.org/2000/svg';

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

const COLORS = {
  high: '#5fd98a',
  highStroke: '#5fd98a',
  low: '#6f7a8a',
  lowStroke: '#6f7a8a',
  wireHigh: '#5fd98a',
  wireLow: '#5b6575',
  gateStroke: '#8aa4bf',
  gateFill: '#1e2632',
  gateFillHover: '#243041',
  text: '#c9d5e3',
  textMuted: '#8ea0b5',
  pinFill: '#1a202a',
  pinStroke: '#7f8ea3',
  accent: '#7dcfff'
};

function layoutFor(type) {
  const pins = Object.prototype.hasOwnProperty.call(INPUT_PINS, type) ? INPUT_PINS[type] : [];
  const n = pins.length;
  if (type === 'TOGGLE') {
    return { w: 56, h: 36, inputs: [], output: { x: 56, y: 18 }, label: 'IN', kind: 'toggle' };
  }
  if (type === 'LED') {
    return { w: 56, h: 36, inputs: [{ name: 'in0', x: 0, y: 18 }], output: null, label: 'OUT', kind: 'led' };
  }
  const h = n <= 1 ? 40 : 20 + n * 24;
  const outY = h / 2;
  const inputs = [];
  for (let i = 0; i < n; i++) {
    const y = n === 1 ? outY : 22 + i * 24;
    inputs.push({ name: pins[i], x: 0, y });
  }
  return { w: 72, h, inputs, output: { x: 72, y: outY }, label: type, kind: 'gate' };
}

// ---------- pure helpers (exported for Node tests) ----------

export function layoutOf(type) { return layoutFor(type); }

export function inputPinsOf(type) {
  return Object.prototype.hasOwnProperty.call(INPUT_PINS, type) ? INPUT_PINS[type].slice() : [];
}

// Local offset of a pin inside a gate, or null if the pin does not exist.
export function pinOffset(type, pinName) {
  const layout = layoutFor(type);
  const ci = typeof pinName === 'string' ? pinName.indexOf(':') : -1;
  const pin = ci >= 0 ? pinName.slice(ci + 1) : pinName;
  if (pin === 'out') return layout.output ? { x: layout.output.x, y: layout.output.y } : null;
  for (let k = 0; k < layout.inputs.length; k++) {
    if (layout.inputs[k].name === pin) return { x: layout.inputs[k].x, y: layout.inputs[k].y };
  }
  return null;
}

// Absolute endpoints of a wire from a source gate output to a destination input.
// Both gates' positions are included, so wires stay attached when either moves.
export function wireEndpoints(fromInfo, toInfo, toPin) {
  const fromLayout = layoutFor(fromInfo.type);
  const toLayout = layoutFor(toInfo.type);
  const outPos = fromLayout.output || { x: fromLayout.w, y: fromLayout.h / 2 };
  let inPos = null;
  for (let k = 0; k < toLayout.inputs.length; k++) {
    if (toLayout.inputs[k].name === toPin) { inPos = toLayout.inputs[k]; break; }
  }
  if (!inPos) return null;
  return {
    x1: (fromInfo.x || 0) + outPos.x,
    y1: (fromInfo.y || 0) + outPos.y,
    x2: (toInfo.x || 0) + inPos.x,
    y2: (toInfo.y || 0) + inPos.y
  };
}

// Value shown at a pin. Unconnected inputs read LOW (0), like the engine.
export function pinValueOf(pinName, wireByTo, getGateValue) {
  if (typeof pinName !== 'string') return 0;
  const ci = pinName.indexOf(':');
  if (ci < 0) return 0;
  const gid = pinName.slice(0, ci);
  const pin = pinName.slice(ci + 1);
  if (pin === 'out') return getGateValue(gid) ? 1 : 0;
  const w = wireByTo.get(pinName);
  if (w && typeof w.from === 'string') {
    const srcId = w.from.slice(0, w.from.indexOf(':'));
    return getGateValue(srcId) ? 1 : 0;
  }
  return 0;
}

function docOf(el) {
  if (el && el.ownerDocument && typeof el.ownerDocument.createElementNS === 'function') return el.ownerDocument;
  if (typeof document !== 'undefined') return document;
  throw new Error('render: no document');
}
function svgOf(el) {
  let p = el;
  while (p) {
    if (p.nodeType === 1 && typeof p.tagName === 'string' && p.tagName.toLowerCase() === 'svg') return p;
    if (!p.parentNode) break;
    p = p.parentNode;
  }
  return null;
}
function newEl(doc, tag) { return doc.createElementNS(SVG_NS, tag); }
function setAttrs(el, attrs) {
  for (const k in attrs) {
    if (Object.prototype.hasOwnProperty.call(attrs, k)) el.setAttribute(k, attrs[k]);
  }
}
function normalizeInfo(info) {
  if (!info || typeof info !== 'object') return null;
  return {
    x: (typeof info.x === 'number') ? info.x : 0,
    y: (typeof info.y === 'number') ? info.y : 0,
    type: (typeof info.type === 'string') ? info.type : null,
    pins: (Array.isArray(info.pins)) ? info.pins : null
  };
}
function inputPinNames(info) {
  if (info.pins) return info.pins;
  if (info.type && Object.prototype.hasOwnProperty.call(INPUT_PINS, info.type)) return INPUT_PINS[info.type];
  return [];
}
function clearLayer(el) { if (!el || !el.firstChild) return; while (el.firstChild) el.removeChild(el.firstChild); }
function collectChildren(el) {
  const out = [];
  if (!el) return out;
  if (el.children) { for (let i = 0; i < el.children.length; i++) out.push(el.children[i]); return out; }
  let n = el.firstChild; while (n) { out.push(n); n = n.nextSibling || null; }
  return out;
}
function clearLayers(wiresLayer, gatesLayer) {
  clearLayer(wiresLayer);
  clearLayer(gatesLayer);
  // Preserve viewport/defs structure; only clear the two drawing layers.
}

function gateBodyPath(type, w, h) {
  // Body sits between x=10 and x=w-10 to leave room for pin stubs.
  const l = 12, r = w - 12, mid = h / 2;
  if (type === 'AND' || type === 'NAND') {
    const flatR = l + 18;
    return `M ${l} 6 L ${flatR} 6 A ${mid - 6} ${mid - 6} 0 0 1 ${flatR} ${h - 6} L ${l} ${h - 6} Z`;
  }
  if (type === 'OR' || type === 'NOR' || type === 'XOR') {
    // OR-like curve
    return `M ${l} 6 Q ${l + 10} ${mid} ${l} ${h - 6} Q ${l + 26} ${h - 4} ${r} ${mid} Q ${l + 26} 4 ${l} 6 Z`;
  }
  if (type === 'NOT') {
    return `M ${l} 8 L ${r - 10} ${mid} L ${l} ${h - 8} Z`;
  }
  // fallback box
  return `M ${l} 6 L ${r} 6 L ${r} ${h - 6} L ${l} ${h - 6} Z`;
}

export function createRenderer(options) {
  options = options || {};
  let wiresLayer = options.wiresLayer;
  let gatesLayer = options.gatesLayer;
  if (!wiresLayer && options.getLayers && typeof options.getLayers === 'object') {
    wiresLayer = options.getLayers.wires;
    gatesLayer = options.getLayers.gates;
  }
  const externalRegister = (typeof options.registerGate === 'function') ? options.registerGate : null;
  const getGatesOpt = options.getGates;

  const registry = new Map();
  const order = [];

  function register(id, info) {
    const ni = normalizeInfo(info);
    if (!registry.has(id)) {
      registry.set(id, ni);
      order.push(id);
    } else {
      const prev = registry.get(id);
      if (prev && ni) {
        if (ni.x !== 0 || info.x === 0) prev.x = ni.x;
        if (ni.y !== 0 || info.y === 0) prev.y = ni.y;
        if (ni.type) prev.type = ni.type;
        if (ni.pins) prev.pins = ni.pins;
        registry.set(id, prev);
      }
    }
    if (externalRegister) externalRegister(id, info);
  }

  function readValues() {
    const v = options.getValues;
    if (typeof v === 'function') return v() || [];
    if (v && typeof v.getState === 'function') return v.getState() || [];
    return [];
  }
  function readWires() {
    const w = options.getWires;
    if (typeof w === 'function') return w() || [];
    if (Array.isArray(w)) return w;
    return [];
  }
  function readGates() {
    const g = getGatesOpt;
    if (typeof g === 'function') return g() || [];
    if (Array.isArray(g)) return g;
    return null;
  }
  function infoOf(id) { return registry.get(id); }

  function render() {
    clearLayers(wiresLayer, gatesLayer);
    rubberEl = null;

    const values = readValues();
    const wires = readWires();
    const gateList = readGates();
    let ids;
    if (gateList && Array.isArray(gateList)) {
      ids = [];
      for (let gi = 0; gi < gateList.length; gi++) {
        const gd = gateList[gi];
        if (!gd || !gd.id) continue;
        const nid = normalizeInfo({ x: gd.x, y: gd.y, type: gd.type });
        registry.set(gd.id, nid);
        ids.push(gd.id);
      }
      order.length = 0;
      for (let oi = 0; oi < ids.length; oi++) order.push(ids[oi]);
    } else {
      ids = order.slice();
    }

    function valOf(id) {
      for (let i = 0; i < ids.length; i++) {
        if (ids[i] === id) return (i < values.length && values[i]) ? 1 : 0;
      }
      return 0;
    }

    const wireByTo = new Map();
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      if (w && typeof w.to === 'string') wireByTo.set(w.to, w);
    }

    function pinValue(pinName) {
      return pinValueOf(pinName, wireByTo, valOf);
    }

    const doc = docOf(gatesLayer || wiresLayer);

    function addPin(g, pinName, x, y, v, role) {
      // visible lead
      const lead = newEl(doc, 'line');
      setAttrs(lead, {
        x1: role === 'out' ? String(x - 8) : String(x + 8),
        y1: String(y),
        x2: String(x),
        y2: String(y),
        stroke: v ? COLORS.high : '#7d8898',
        'stroke-width': '2',
        'stroke-linecap': 'round'
      });
      g.appendChild(lead);

      const hit = newEl(doc, 'circle');
      setAttrs(hit, {
        'class': 'pin-hit',
        'data-pin': pinName,
        cx: String(x), cy: String(y), r: '7',
        fill: 'transparent',
        // transparent stroke kept at a constant screen width: the hit target
        // stays usable when the viewBox zooms out.
        stroke: 'transparent',
        'stroke-width': '14',
        'vector-effect': 'non-scaling-stroke',
        'pointer-events': 'all'
      });
      g.appendChild(hit);
      const vis = newEl(doc, 'circle');
      setAttrs(vis, {
        'class': v ? 'pin high' : 'pin low',
        'data-pin': pinName,
        cx: String(x), cy: String(y), r: v ? '5' : '4',
        fill: v ? COLORS.high : COLORS.pinFill,
        stroke: v ? COLORS.high : '#8a96a8',
        'stroke-width': v ? '1.8' : '1.4'
      });
      g.appendChild(vis);
    }

    // 2. Gates
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const info = infoOf(id);
      if (!info || !info.type) continue;
      const type = info.type;
      const layout = layoutFor(type);
      const value = valOf(id);

      const g = newEl(doc, 'g');
      setAttrs(g, {
        'transform': 'translate(' + info.x + ',' + info.y + ')',
        'class': 'gate',
        'data-gate-id': id
      });

      if (type === 'LED') {
        const on = value === 1;
        // body
        const body = newEl(doc, 'rect');
        setAttrs(body, { x: '8', y: '4', width: '40', height: '28', rx: '8', fill: on ? 'rgba(95,217,138,0.16)' : '#1f2733', stroke: on ? COLORS.high : '#6d7a8d', 'stroke-width': '1.6' });
        g.appendChild(body);
        const lens = newEl(doc, 'circle');
        setAttrs(lens, { cx: '30', cy: '18', r: '8', fill: on ? COLORS.high : '#2d3542', stroke: on ? '#c8f5d8' : '#6f7b8d', 'stroke-width': on ? '2' : '1.5' });
        g.appendChild(lens);
        if (on) {
          const glow = newEl(doc, 'circle');
          setAttrs(glow, { cx: '30', cy: '18', r: '14', fill: 'rgba(79,217,122,0.20)' });
          g.insertBefore(glow, body);
          const rays = newEl(doc, 'path');
          setAttrs(rays, { d: 'M30 6v3 M40 10l-2 2 M44 18h-3 M40 26l-2-2 M30 30v-3 M20 26l2-2 M16 18h3 M20 10l2 2', stroke: '#8fe8ae', 'stroke-width': '1.2', 'stroke-linecap': 'round', fill: 'none' });
          g.appendChild(rays);
        } else {
          // dim cross to indicate OFF
          const off = newEl(doc, 'circle');
          setAttrs(off, { cx: '30', cy: '18', r: '3', fill: '#566071' });
          g.appendChild(off);
        }
        const label = newEl(doc, 'text');
        setAttrs(label, { x: '30', y: '46', 'text-anchor': 'middle', fill: on ? '#bdeccb' : '#8e9aab', 'font-size': '9', 'font-family': 'IBM Plex Mono, ui-monospace, monospace' });
        label.textContent = on ? 'LED ON' : 'LED OFF';
        g.appendChild(label);
        addPin(g, id + ':in0', layout.inputs[0].x, layout.inputs[0].y, pinValue(id + ':in0'), 'in');
      } else if (type === 'TOGGLE') {
        const on = value === 1;
        const body = newEl(doc, 'rect');
        setAttrs(body, { x: '0', y: '4', width: '46', height: '28', rx: '8', fill: on ? 'rgba(125,207,255,0.16)' : '#202834', stroke: on ? '#7dcfff' : '#6d7a8d', 'stroke-width': '1.6' });
        g.appendChild(body);
        const track = newEl(doc, 'rect');
        setAttrs(track, { x: '8', y: '12', width: '20', height: '12', rx: '6', fill: on ? '#3f8fb8' : '#3a4352' });
        g.appendChild(track);
        const knob = newEl(doc, 'circle');
        setAttrs(knob, { cx: on ? '24' : '12', cy: '18', r: '4.5', fill: '#eef4fb' });
        g.appendChild(knob);
        const txt = newEl(doc, 'text');
        setAttrs(txt, { x: '36', y: '22', 'text-anchor': 'middle', fill: on ? '#d8f1ff' : '#9aa7b8', 'font-size': '10', 'font-weight': '600', 'font-family': 'IBM Plex Mono, ui-monospace, monospace' });
        txt.textContent = on ? '1' : '0';
        g.appendChild(txt);
        const label = newEl(doc, 'text');
        setAttrs(label, { x: '23', y: '46', 'text-anchor': 'middle', fill: on ? '#a9dcff' : '#8e9aab', 'font-size': '9', 'font-family': 'IBM Plex Mono, ui-monospace, monospace' });
        label.textContent = on ? 'IN: ON' : 'IN: OFF';
        g.appendChild(label);
        addPin(g, id + ':out', layout.output.x, layout.output.y, value, 'out');
      } else {
        const w = layout.w;
        const h = layout.h;
        // input stubs
        for (let k = 0; k < layout.inputs.length; k++) {
          const inp = layout.inputs[k];
          const stub = newEl(doc, 'line');
          setAttrs(stub, { x1: String(inp.x + 6), y1: String(inp.y), x2: '12', y2: String(inp.y), stroke: '#7d8898', 'stroke-width': '2', 'stroke-linecap': 'round' });
          g.appendChild(stub);
        }
        // output stub
        const outStub = newEl(doc, 'line');
        setAttrs(outStub, { x1: String(w - 12), y1: String(layout.output.y), x2: String(w - 6), y2: String(layout.output.y), stroke: '#7d8898', 'stroke-width': '2', 'stroke-linecap': 'round' });
        g.appendChild(outStub);

        if (type === 'XOR') {
          // extra XOR curve
          const xorCurve = newEl(doc, 'path');
          const mid = h / 2;
          setAttrs(xorCurve, { d: `M 8 6 Q 18 ${mid} 8 ${h - 6}`, fill: 'none', stroke: COLORS.gateStroke, 'stroke-width': '1.8', 'stroke-linecap': 'round' });
          g.appendChild(xorCurve);
        }

        const body = newEl(doc, 'path');
        setAttrs(body, {
          d: gateBodyPath(type, w, h),
          fill: COLORS.gateFill,
          stroke: COLORS.gateStroke,
          'stroke-width': '1.8',
          'stroke-linejoin': 'round'
        });
        g.appendChild(body);

        // inversion bubble for NOT/NAND/NOR
        if (type === 'NOT' || type === 'NAND' || type === 'NOR') {
          const bubble = newEl(doc, 'circle');
          const bx = type === 'NOT' ? (w - 10) : (w - 9);
          const by = layout.output.y;
          setAttrs(bubble, { cx: String(bx), cy: String(by), r: '3.5', fill: COLORS.gateFill, stroke: COLORS.gateStroke, 'stroke-width': '1.6' });
          g.appendChild(bubble);
        }

        // label
        const label = newEl(doc, 'text');
        const lx = type === 'NOT' ? (w / 2 - 5) : (w / 2 - 2);
        setAttrs(label, { x: String(lx), y: String(layout.output.y + 4), 'text-anchor': 'middle', fill: '#d7e2ef', 'font-size': '10', 'font-weight': '700', 'font-family': 'IBM Plex Sans, system-ui, sans-serif', 'letter-spacing': '0.02em' });
        label.textContent = type;
        g.appendChild(label);

        // pins
        for (let k = 0; k < layout.inputs.length; k++) {
          const inp = layout.inputs[k];
          const pinName = id + ':' + inp.name;
          addPin(g, pinName, inp.x, inp.y, pinValue(pinName), 'in');
        }
        addPin(g, id + ':out', layout.output.x, layout.output.y, value, 'out');
      }

      if (gatesLayer) gatesLayer.appendChild(g);
    }

    // 3. Wires
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      if (!w || typeof w.id !== 'string') continue;
      if (typeof w.from !== 'string' || typeof w.to !== 'string') continue;

      const fromId = w.from.slice(0, w.from.indexOf(':'));
      const fromInfo = infoOf(fromId);
      if (!fromInfo || !fromInfo.type) continue;
      const toId = w.to.slice(0, w.to.indexOf(':'));
      const toInfo = infoOf(toId);
      if (!toInfo || !toInfo.type) continue;

      const toPin = w.to.slice(w.to.indexOf(':') + 1);
      const ends = wireEndpoints(fromInfo, toInfo, toPin);
      if (!ends) continue;
      const x1 = ends.x1;
      const y1 = ends.y1;
      const x2 = ends.x2;
      const y2 = ends.y2;
      const srcVal = valOf(fromId) ? 1 : 0;
      const stroke = srcVal ? COLORS.wireHigh : COLORS.wireLow;
      const strokeWidth = srcVal ? 3.2 : 1.8;
      const dx = Math.max(28, Math.abs(x2 - x1) * 0.45);
      const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

      const path = newEl(doc, 'path');
      const wireAttrs = { 'class': srcVal ? 'wire high' : 'wire low', 'data-wire-id': w.id, d, stroke, 'stroke-width': String(strokeWidth), fill: 'none', 'stroke-linecap': 'round' };
      if (!srcVal) wireAttrs['stroke-dasharray'] = '6 4';
      setAttrs(path, wireAttrs);
      const hit = newEl(doc, 'path');
      // non-scaling stroke: the 12px hit corridor stays 12 screen px at any zoom
      setAttrs(hit, { 'class': 'hit', 'data-wire-id': w.id, d, stroke: 'transparent', 'stroke-width': '12', 'vector-effect': 'non-scaling-stroke', fill: 'none', 'pointer-events': 'stroke' });
      if (wiresLayer) {
        wiresLayer.appendChild(path);
        wiresLayer.appendChild(hit);
      }
    }
  }

  let rubberEl = null;
  function rubber(from, to) {
    if (!wiresLayer || !from || !to) return;
    clearRubber(); // replace the previous band instead of stacking stale paths
    const rdoc = docOf(wiresLayer);
    const dx = Math.max(28, Math.abs(to.x - from.x) * 0.45);
    const d = `M ${from.x} ${from.y} C ${from.x + dx} ${from.y}, ${to.x - dx} ${to.y}, ${to.x} ${to.y}`;
    const p = newEl(rdoc, 'path');
    setAttrs(p, { 'class': 'rubber', d, stroke: '#7dcfff', 'stroke-width': '2', 'stroke-dasharray': '5 4', fill: 'none', 'stroke-linecap': 'round' });
    wiresLayer.appendChild(p);
    rubberEl = p;
  }
  function clearRubber() {
    if (rubberEl && wiresLayer) {
      try { wiresLayer.removeChild(rubberEl); } catch (err) { /* ignore */ }
      rubberEl = null;
    }
  }
  function reset() { registry.clear(); order.length = 0; clearRubber(); }

  return { registerGate: register, render, rubber, clearRubber, reset };
}

