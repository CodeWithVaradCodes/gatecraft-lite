// render.js — GateCraft (Lite) SVG renderer.
//
// Pure ES2020 module. DOM APIs are allowed (this module builds SVG DOM).
// No recursion anywhere: every loop is iterative.
//
// API
// -----
//   const renderer = createRenderer({
//     wiresLayer,   // <g> element that receives wire elements (e.g. #wiresLayer)
//     gatesLayer,   // <g> element that receives gate groups (e.g. #gatesLayer)
//     registerGate, // optional external hook: (id, info) => void
//     getValues,    // () => state array (one entry per gate, insertion order),
//                    //            or a circuit object exposing getState()
//     getWires      // () => [{id, from, to}] or the array itself
//   });
//   renderer.registerGate(id, { x, y, type }); // store gate metadata
//   renderer.render();
//
// Conventions (decided)
// - Gate group: <g transform="translate(x,y)" class="gate" data-gate-id="g1">.
// - Inside a gate group (local coordinates), inputs LEFT, output RIGHT:
//   * body: rect x=0 y=0 width=40 height=max(20, 20*inputs) (a circle for LED).
//   * input pin k (0-based) at (0, 10 + 20*k) on the left edge.
//   * output pin at (40, bodyHeight/2) on the right edge.
//   * input and output pins never share coordinates, so every hit target
//     (including NOT and LED) is independently usable.
// - Wire from "gA:out" to "gB:inK": endpoints from wireEndpoints():
//   (xA + 40, yA + outputPinY(A)) -> (xB, yB + inputPinY(K)).
//   The visible <line> and the transparent 12px hit path share them exactly.
// - Pin visual circles: HIGH -> #ff5252 with class "pin high";
//   LOW -> #444444 with class "pin low". Pin hit circles are transparent
//   (class "pin-hit"). Hit circles exist for every input pin and for the
//   output pin; visual circles exist for the same pins.
// - Wire style follows the value of the source gate: HIGH -> stroke
//   #ff5252, stroke-width 3; LOW -> stroke #666666, stroke-width 1.
// - Each wire also gets a transparent hit path (class "hit",
//   stroke="transparent", stroke-width="12", pointer-events="stroke")
//   with d="M x1 y1 L x2 y2".
// - render() clears the layer groups: all children of the layer groups are
//   removed, and any svg-level children other than the two layer <g>
//   elements are removed.

const SVG_NS = 'http://www.w3.org/2000/svg';

// Mirrors INPUT_PINS in engine.js (input pin names per gate type).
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

const HIGH_FILL = '#ff5252';
const LOW_FILL = '#444444';
const WIRE_HIGH_STROKE = '#ff5252';
const WIRE_LOW_STROKE = '#666666';
const WIRE_HIGH_WIDTH = 3;
const WIRE_LOW_WIDTH = 1;
const PIN_SPACING = 20;
const PIN_HIT_RADIUS = 8;
const PIN_RADIUS = 4;
const GATE_W = 40; // gate body width: inputs on the left edge, output on the right edge
const GATE_H_MIN = 20;

// ---------- pure geometry / value helpers (exported for Node tests) ----------

// Local y of input pin k (0-based): 10, 30, 50...
export function inputPinY(k) {
  return PIN_SPACING / 2 + PIN_SPACING * k;
}

// Gate body height: tall enough for all input pins (min one row).
export function gateBodyHeight(type) {
  const pins = Object.prototype.hasOwnProperty.call(INPUT_PINS, type) ? INPUT_PINS[type] : [];
  return Math.max(GATE_H_MIN, PIN_SPACING * Math.max(1, pins.length));
}

// Local y of the output pin: right edge, vertically centred.
export function outputPinY(type) {
  return gateBodyHeight(type) / 2;
}

// Local x of the output pin (right edge of the body).
export function outputPinX() {
  return GATE_W;
}

// Endpoints of a wire from a source gate's output pin to a destination input pin.
// Both gates' absolute positions and pin offsets are included, so wires stay
// attached when either gate moves.
export function wireEndpoints(fromInfo, toInfo, toPin) {
  const pins = Object.prototype.hasOwnProperty.call(INPUT_PINS, toInfo.type) ? INPUT_PINS[toInfo.type] : [];
  let k = pins.indexOf(toPin);
  if (k < 0) k = 0;
  return {
    x1: (fromInfo.x || 0) + GATE_W,
    y1: (fromInfo.y || 0) + outputPinY(fromInfo.type),
    x2: (toInfo.x || 0),
    y2: (toInfo.y || 0) + inputPinY(k)
  };
}

// Value shown at a pin. Unconnected inputs read LOW (0), consistent with the
// engine's "-1 = unconnected = 0" rule. getGateValue(id) returns a gate output.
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
  return 0; // unconnected input
}

// ---------- DOM helpers ----------

function docOf(el) {
  if (el && el.ownerDocument && typeof el.ownerDocument.createElementNS === 'function') {
    return el.ownerDocument;
  }
  if (typeof document !== 'undefined') return document;
  throw new Error('render.js: no ownerDocument or document available');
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

function newEl(doc, tag) {
  return doc.createElementNS(SVG_NS, tag);
}

function setAttrs(el, attrs) {
  for (const k in attrs) {
    if (Object.prototype.hasOwnProperty.call(attrs, k)) el.setAttribute(k, attrs[k]);
  }
}

// ---------- info normalization ----------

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

// ---------- layer clearing ----------

function clearLayer(el) {
  if (!el || !el.firstChild) return;
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

// Collect the direct children of an element (works for real DOM and for
// minimal DOM shims used in tests).
function collectChildren(el) {
  const out = [];
  if (!el) return out;
  if (el.children) {
    for (let i = 0; i < el.children.length; i++) out.push(el.children[i]);
    return out;
  }
  let n = el.firstChild;
  while (n) {
    out.push(n);
    n = n.nextSibling || null;
  }
  return out;
}

// Clear the two layer groups: remove all children of each layer group, and
// remove every svg-level child except the two layer <g> elements.
function clearLayers(wiresLayer, gatesLayer) {
  clearLayer(wiresLayer);
  clearLayer(gatesLayer);
  const svg = svgOf(wiresLayer) || svgOf(gatesLayer);
  if (svg) {
    const keep = [];
    if (wiresLayer) keep.push(wiresLayer);
    if (gatesLayer) keep.push(gatesLayer);
    const kids = collectChildren(svg);
    for (let i = 0; i < kids.length; i++) {
      if (keep.indexOf(kids[i]) === -1) svg.removeChild(kids[i]);
    }
  }
}

// ---------- createRenderer ----------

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

  // Registry of gate metadata: id -> normalized info.
  // `order` records registration (insertion) order of gate ids.
  const registry = new Map();
  const order = [];

  function register(id, info) {
    const ni = normalizeInfo(info);
    if (!registry.has(id)) {
      registry.set(id, ni);
      order.push(id);
    } else {
      // update existing (supports drag/move)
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

  function infoOf(id) {
    return registry.get(id);
  }

  // ---------- render ----------

  function render() {
    // 1. Clear both layer groups.
    clearLayers(wiresLayer, gatesLayer);
    rubberEl = null;

    const values = readValues();
    const wires = readWires();
    const gateList = readGates();
    let ids;
    if (gateList && Array.isArray(gateList)) {
      // sync registry from gate list (source of truth)
      ids = [];
      for (let gi = 0; gi < gateList.length; gi++) {
        const gd = gateList[gi];
        if (!gd || !gd.id) continue;
        const nid = normalizeInfo({ x: gd.x, y: gd.y, type: gd.type });
        registry.set(gd.id, nid);
        ids.push(gd.id);
      }
      // rebuild order to match
      order.length = 0;
      for (let oi = 0; oi < ids.length; oi++) order.push(ids[oi]);
    } else {
      ids = order.slice(); // gate ids in registration (insertion) order
    }

    // Value of a gate by id (values are indexed by insertion order).
    function valOf(id) {
      for (let i = 0; i < ids.length; i++) {
        if (ids[i] === id) {
          return (i < values.length && values[i]) ? 1 : 0;
        }
      }
      return 0;
    }

    // Map input pin name -> wire (for pin values).
    const wireByTo = new Map();
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      if (w && typeof w.to === 'string') wireByTo.set(w.to, w);
    }

    // Value of a pin: output pin of g -> value of g;
    // input pin "g:inK" -> value of the source gate of the wire to it,
    // or LOW when unconnected (consistent with engine.js).
    function pinValue(pinName) {
      return pinValueOf(pinName, wireByTo, valOf);
    }

    const doc = docOf(gatesLayer || wiresLayer);

    // Append a pin (hit circle + visual circle) at local position (x, y).
    function addPin(g, pinName, x, y, v) {
      // hit area: transparent circle
      const hit = newEl(doc, 'circle');
      setAttrs(hit, {
        'class': 'pin-hit',
        'data-pin': pinName,
        cx: String(x),
        cy: String(y),
        r: String(PIN_HIT_RADIUS),
        fill: 'transparent',
        stroke: 'none'
      });
      g.appendChild(hit);
      // visual circle
      const vis = newEl(doc, 'circle');
      setAttrs(vis, {
        'class': v ? 'pin high' : 'pin low',
        'data-pin': pinName,
        cx: String(x),
        cy: String(y),
        r: String(PIN_RADIUS),
        fill: v ? HIGH_FILL : LOW_FILL
      });
      g.appendChild(vis);
    }

    // 2. Gates (rendered into gatesLayer, above wires).
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const info = infoOf(id);
      if (!info || !info.type) continue;

      const g = newEl(doc, 'g');
      setAttrs(g, {
        'transform': 'translate(' + info.x + ',' + info.y + ')',
        'class': 'gate',
        'data-gate-id': id
      });

      // body
      const bodyH = gateBodyHeight(info.type);
      if (info.type === 'LED') {
        const c = newEl(doc, 'circle');
        setAttrs(c, {
          cx: String(GATE_W / 2),
          cy: String(bodyH / 2),
          r: '8',
          fill: valOf(id) ? HIGH_FILL : LOW_FILL
        });
        g.appendChild(c);
      } else {
        const r = newEl(doc, 'rect');
        setAttrs(r, { x: '0', y: '0', width: String(GATE_W), height: String(bodyH) });
        g.appendChild(r);
      }

      // input pins: left edge, input pin k at (0, 10 + 20*k)
      const ipins = inputPinNames(info);
      for (let k = 0; k < ipins.length; k++) {
        const pinName = id + ':' + ipins[k];
        addPin(g, pinName, 0, inputPinY(k), pinValue(pinName) ? 1 : 0);
      }

      // output pin: right edge, vertically centred (LED is a terminal output)
      if (info.type !== 'LED') {
        addPin(g, id + ':out', GATE_W, outputPinY(info.type), valOf(id) ? 1 : 0);
      }

      if (gatesLayer) gatesLayer.appendChild(g);
    }

    // 3. Wires (rendered into wiresLayer).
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
      const ipins = inputPinNames(toInfo);
      const k = ipins.indexOf(toPin);
      if (k < 0) continue;

      // Wire endpoints: source gate output pin -> destination input pin,
      // both gates' absolute positions plus pin offsets (attached on move).
      const ends = wireEndpoints(fromInfo, toInfo, toPin);
      const x1 = ends.x1;
      const y1 = ends.y1;
      const x2 = ends.x2;
      const y2 = ends.y2;

      // Style from the source gate's value: class carries stroke + width
      // (.wire.high / .wire.low in style.css), attributes kept as fallback.
      const srcVal = valOf(fromId) ? 1 : 0;
      const stroke = srcVal ? WIRE_HIGH_STROKE : WIRE_LOW_STROKE;
      const strokeWidth = srcVal ? WIRE_HIGH_WIDTH : WIRE_LOW_WIDTH;

      const line = newEl(doc, 'line');
      setAttrs(line, {
        'class': srcVal ? 'wire high' : 'wire low',
        'data-wire-id': w.id,
        x1: String(x1),
        y1: String(y1),
        x2: String(x2),
        y2: String(y2),
        stroke: stroke,
        'stroke-width': String(strokeWidth),
        fill: 'none'
      });

      const path = newEl(doc, 'path');
      setAttrs(path, {
        'class': 'hit',
        'data-wire-id': w.id,
        d: 'M ' + x1 + ' ' + y1 + ' L ' + x2 + ' ' + y2,
        stroke: 'transparent',
        'stroke-width': '12',
        'pointer-events': 'stroke',
        fill: 'none'
      });

      if (wiresLayer) {
        wiresLayer.appendChild(line);
        wiresLayer.appendChild(path);
      }
    }
  }

  // Rubber band (temporary wiring guide), drawn into wiresLayer.
  let rubberEl = null;
  function rubber(from, to) {
    if (!wiresLayer || !from || !to) return;
    // Replace the previous band instead of stacking stale lines.
    clearRubber();
    const rdoc = docOf(wiresLayer);
    const l = newEl(rdoc, 'line');
    setAttrs(l, {
      'class': 'rubber',
      x1: String(from.x),
      y1: String(from.y),
      x2: String(to.x),
      y2: String(to.y),
      stroke: '#4a90d9',
      'stroke-width': '2',
      'stroke-dasharray': '4 4',
      fill: 'none'
    });
    wiresLayer.appendChild(l);
    rubberEl = l;
  }
  function clearRubber() {
    if (rubberEl && wiresLayer) {
      try {
        wiresLayer.removeChild(rubberEl);
      } catch (err) { /* ignore */ }
      rubberEl = null;
    }
  }

  function reset() {
    registry.clear();
    order.length = 0;
    clearRubber();
  }

  return {
    registerGate: function (id, info) {
      register(id, info);
    },
    render: render,
    rubber: rubber,
    clearRubber: clearRubber,
    reset: reset
  };
}
