import { createCircuit } from './engine.js';
import { createClock } from './clock.js';
import { createStorage } from './storage.js';
import { createMessageBus } from './messagebus.js';
import { createSimulator } from './sim.js';
import { createRenderer, inputPinsOf } from './render.js';
import { createInteraction } from './interaction.js';

const STORAGE_KEY = 'gatecraft-autosave';
const AUTOSAVE_MS = 200;
const $ = (id) => document.getElementById(id);

function buildPresetHalfAdder() {
  const c = createCircuit();
  const a = c.addGate('TOGGLE', { x: 120, y: 160, on: 0 });
  const b = c.addGate('TOGGLE', { x: 120, y: 260, on: 0 });
  const xorG = c.addGate('XOR', { x: 300, y: 160 });
  const andG = c.addGate('AND', { x: 300, y: 260 });
  const sumLed = c.addGate('LED', { x: 480, y: 160 });
  const carryLed = c.addGate('LED', { x: 480, y: 260 });
  c.addWire(a + ':out', xorG + ':in0');
  c.addWire(b + ':out', xorG + ':in1');
  c.addWire(a + ':out', andG + ':in0');
  c.addWire(b + ':out', andG + ':in1');
  c.addWire(xorG + ':out', sumLed + ':in0');
  c.addWire(andG + ':out', carryLed + ':in0');
  c.step();
  return c;
}
function buildPresetSR() {
  const c = createCircuit();
  const s = c.addGate('TOGGLE', { x: 120, y: 160, on: 0 });
  const r = c.addGate('TOGGLE', { x: 120, y: 280, on: 0 });
  const q = c.addGate('NOR', { x: 300, y: 180, on: 1 });
  const qb = c.addGate('NOR', { x: 300, y: 260, on: 0 });
  const ledQ = c.addGate('LED', { x: 480, y: 180 });
  const ledQb = c.addGate('LED', { x: 480, y: 260 });
  c.addWire(s + ':out', qb + ':in0');
  c.addWire(r + ':out', q + ':in0');
  c.addWire(q + ':out', qb + ':in1');
  c.addWire(qb + ':out', q + ':in1');
  c.addWire(q + ':out', ledQ + ':in0');
  c.addWire(qb + ':out', ledQb + ':in0');
  c.step();
  return c;
}
function buildPresetRing() {
  const c = createCircuit();
  const n = c.addGate('NOT', { x: 240, y: 200 });
  const led = c.addGate('LED', { x: 400, y: 200 });
  c.addWire(n + ':out', n + ':in0');
  c.addWire(n + ':out', led + ':in0');
  return c;
}

// ---------------- pure helpers (also tested in Node) ----------------

// Staggered placement position for the n-th placed component.
// Rows grow without wrapping (no fixed 6-row repeat after 30 components).
export function placementPosition(index) {
  const i = (typeof index === 'number' && index >= 0) ? Math.floor(index) : 0;
  const col = i % 5;
  const row = Math.floor(i / 5);
  return { x: 220 + col * 100, y: 160 + row * 80 };
}

// First placement slot at/after startIndex whose gate box (with a margin)
// does not intersect any existing gate. Keeps new components clear of loaded
// presets/imports and of wires running between their gates.
export function nextFreePlacement(gates, startIndex) {
  const list = Array.isArray(gates) ? gates : [];
  const margin = 12;
  let i = (typeof startIndex === 'number' && startIndex >= 0) ? Math.floor(startIndex) : 0;
  const limit = i + 2000;
  const cand = gateLayoutSize('AND'); // largest gate box
  for (; i < limit; i++) {
    const p = placementPosition(i);
    const bx = p.x - margin, by = p.y - margin;
    const bw = cand.w + margin * 2, bh = cand.h + margin * 2;
    let clash = false;
    for (const g of list) {
      if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') continue;
      const gs = gateLayoutSize(g.type);
      if (bx < g.x + gs.w && bx + bw > g.x && by < g.y + gs.h && by + bh > g.y) {
        clash = true;
        break;
      }
    }
    if (!clash) return { index: i, x: p.x, y: p.y };
  }
  // Every scanned slot is occupied: place to the right of the whole circuit's
  // bounding box (also right of every wire endpoint, which lies within the
  // gates' boxes). This can never collide with an existing gate.
  let maxRight = -Infinity;
  let minTop = 0;
  for (const g of list) {
    if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') continue;
    const gs = gateLayoutSize(g.type);
    maxRight = Math.max(maxRight, g.x + gs.w);
    minTop = Math.min(minTop, g.y);
  }
  if (!isFinite(maxRight)) return { index: i, ...placementPosition(i) };
  return { index: i, x: maxRight + 40, y: minTop };
}

// Validate and convert import text into a circuit (DOM-free, used by the UI
// and by tests). A malformed payload is rejected instead of replacing the
// current circuit, so a bad file can never erase existing work.
export function evaluateImport(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: 'invalid JSON' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'not a circuit object' };
  }
  if (parsed.v !== 1) {
    return { ok: false, error: 'unsupported schema version (expected v: 1)' };
  }
  if (!Array.isArray(parsed.gates) || !Array.isArray(parsed.wires)) {
    return { ok: false, error: 'gates and wires must be arrays' };
  }
  const res = createCircuit().importJSON(JSON.stringify(parsed));
  const warnings = (res && Array.isArray(res.warnings)) ? res.warnings : [];
  const imported = res && res.circuit ? res.circuit : null;
  if (!imported) {
    return { ok: false, error: warnings.join('; ') || 'could not load circuit' };
  }
  const loaded = imported.exportJSON();
  if (parsed.gates.length > 0 && loaded.gates.length === 0) {
    return { ok: false, error: warnings.join('; ') || 'no valid gates' };
  }
  return { ok: true, circuit: imported, warnings };
}

// Gate bounding-box size used by fit-to-view.
export function gateLayoutSize(type) {
  if (type === 'TOGGLE' || type === 'LED') return { w: 56, h: 46 };
  if (type === 'NOT') return { w: 72, h: 50 };
  return { w: 72, h: 72 };
}

// Pure fit-to-view math. Returns an SVG viewBox {x,y,w,h} that fits every gate
// inside `area` (a sub-rectangle of the svg in CSS px, e.g. the space left free
// by floating panels). width/height are the svg's CSS size.
export function computeFitViewBox(gates, width, height, area, padding, maxScale) {
  const pad = typeof padding === 'number' ? padding : 80;
  const w = (typeof width === 'number' && width > 0) ? width : 800;
  const h = (typeof height === 'number' && height > 0) ? height : 600;
  const a = (area && area.w > 0 && area.h > 0) ? area : { x: 0, y: 0, w: w, h: h };
  const list = Array.isArray(gates) ? gates : [];
  if (list.length === 0) return { x: 0, y: 0, w: w, h: h };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const g of list) {
    if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') continue;
    const sz = gateLayoutSize(g.type);
    minX = Math.min(minX, g.x);
    minY = Math.min(minY, g.y);
    maxX = Math.max(maxX, g.x + sz.w);
    maxY = Math.max(maxY, g.y + sz.h);
  }
  if (!isFinite(minX)) return { x: 0, y: 0, w: w, h: h };
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const bw = Math.max(200, maxX - minX);
  const bh = Math.max(150, maxY - minY);
  const cap = (typeof maxScale === 'number' && maxScale > 0) ? maxScale : 1.6;
  const scale = Math.min(a.w / bw, a.h / bh, cap);
  const vw = w / scale;
  const vh = h / scale;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  // Centre the content inside the free area (it may be offset by panels).
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  return { x: cx - (acx / w) * vw, y: cy - (acy / h) * vh, w: vw, h: vh };
}

function init() {
  const svg = $('board');
  const viewport = $('viewport');
  const wiresLayer = $('wiresLayer');
  const gatesLayer = $('gatesLayer');
  const statusEl = $('statusText');
  const tickEl = $('tickReadout');
  const runDot = $('runDot');
  const runLabel = $('runLabel');
  const speedReadout = $('speedReadout');
  const fileInput = $('fileInput');
  const workspace = $('workspace');

  // Narrow screens: collapse the inspector by default so the (now visible)
  // preset panel does not overlap it. It remains expandable via its toggle.
  if (window.innerWidth < 980) {
    const inspEl = $('inspector');
    const inspBtn = $('inspectorToggle');
    if (inspEl) inspEl.classList.add('collapsed');
    if (inspBtn) inspBtn.setAttribute('aria-expanded', 'false');
  }
  const storage = createStorage(window);
  const bus = createMessageBus();
  const clock = createClock();
  let circuit = createCircuit();
  let sim = null;
  let interaction = null;
  let renderer = null;
  let autosaveTimer = null;
  let placeIndex = 0;
  let selectedGateId = null;

  function ensureViewBox() {
    const w = svg.clientWidth || workspace.clientWidth || 800;
    const h = svg.clientHeight || workspace.clientHeight || 600;
    if (!svg.getAttribute('viewBox')) {
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    }
    return { w, h };
  }
  function getVB() {
    ensureViewBox();
    const vb = svg.viewBox.baseVal;
    return { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
  }
  function setVB(x, y, w, h) { svg.setAttribute('viewBox', x + ' ' + y + ' ' + w + ' ' + h); }

  // The svg area not covered by the floating palette / inspector / bottom bar.
  function freeArea() {
    const br = svg.getBoundingClientRect();
    const W = br.width || svg.clientWidth || 800;
    const H = br.height || svg.clientHeight || 600;
    let left = 0, top = 0, right = W, bottom = H;
    const pal = document.querySelector('.floating-palette');
    if (pal && !pal.classList.contains('collapsed')) {
      const r = pal.getBoundingClientRect();
      if (r.width > 0) left = Math.max(left, r.right - br.left + 12);
    }
    const insp = $('inspector');
    if (insp && !insp.classList.contains('collapsed')) {
      const r = insp.getBoundingClientRect();
      if (r.width > 0) right = Math.min(right, r.left - br.left - 12);
    }
    const bar = document.querySelector('.bottom-bar');
    if (bar) {
      const r = bar.getBoundingClientRect();
      bottom = Math.min(bottom, r.top - br.top - 12);
    }
    if (right - left < 180) { left = 0; right = W; }
    if (bottom - top < 140) { top = 0; bottom = H; }
    return { x: left, y: top, w: right - left, h: bottom - top };
  }
  function fitToContent(padding) {
    const w = svg.clientWidth || workspace.clientWidth || 800;
    const h = svg.clientHeight || workspace.clientHeight || 600;
    const vb = computeFitViewBox(circuit.exportJSON().gates || [], w, h, freeArea(), padding, 1.6);
    setVB(vb.x, vb.y, vb.w, vb.h);
  }

  function setStatus(msg) { statusEl.textContent = msg || ''; try { bus.post('status', msg || null); } catch (e) {} }
  function syncTick() {
    const t = String(circuit.getTick());
    tickEl.textContent = t;
    const it = $('inspTick'); if (it) it.textContent = t;
  }
  function emptyInspector() {
    const sel = $('inspSel');
    const typeEl = $('inspType');
    const insEl = $('inspInputs');
    const outEl = $('inspOutput');
    if (sel) sel.textContent = 'none';
    if (typeEl) typeEl.textContent = '—';
    if (insEl) insEl.textContent = '—';
    if (outEl) outEl.textContent = '—';
  }
  function syncInspector() {
    const id = selectedGateId;
    const sel = $('inspSel');
    const typeEl = $('inspType');
    const insEl = $('inspInputs');
    const outEl = $('inspOutput');
    if (!id) {
      emptyInspector();
      return;
    }
    const j = circuit.exportJSON();
    const gate = (j.gates || []).find(g => g.id === id);
    if (!gate) {
      // Selected gate no longer exists: clear directly (no self-call).
      selectedGateId = null;
      emptyInspector();
      return;
    }
    const state = circuit.getState();
    const ids = (j.gates || []).map(g => g.id);
    const idx = ids.indexOf(id);
    const outVal = idx >= 0 ? (state[idx] ? 1 : 0) : 0;
    // compute input values
    const wires = j.wires || [];
    const inputs = inputPinsOf(gate.type).map(pin => {
      const to = id + ':' + pin;
      const w = wires.find(ww => ww.to === to);
      if (!w) return { pin, v: 0, connected: false };
      const fromId = w.from.split(':')[0];
      const fi = ids.indexOf(fromId);
      return { pin, v: fi >= 0 ? (state[fi] ? 1 : 0) : 0, connected: true };
    });
    if (sel) sel.textContent = id;
    if (typeEl) typeEl.textContent = gate.type || '—';
    if (insEl) {
      if (inputs.length === 0) insEl.textContent = '—';
      else insEl.textContent = inputs.map(x => x.pin.replace('in','in ') + '=' + x.v).join('  ');
    }
    if (outEl) {
      outEl.textContent = (gate.type === 'LED') ? '—' : ('out=' + outVal + (outVal ? ' (HIGH)' : ' (LOW)'));
      outEl.style.color = outVal ? '#1f9d63' : '#6b7280';
    }
  }
  function setSelectedGate(id) {
    selectedGateId = id || null;
    syncInspector();
  }
  function syncRunState() {
    const running = sim && typeof sim.isRunning === 'function' ? sim.isRunning() : false;
    runDot.classList.toggle('live', running);
    runLabel.textContent = running ? 'Running' : 'Paused';
    const inspStatus = $('inspStatus');
    if (inspStatus) inspStatus.textContent = running ? 'Running' : 'Paused';
  }
  function persistNow() { try { storage.save(STORAGE_KEY, circuit.exportJSON()); } catch (e) {} }
  // Debounced 200ms autosave on graph changes; paused persists once, never per tick.
  function scheduleAutosave() { if (autosaveTimer) clearTimeout(autosaveTimer); autosaveTimer = setTimeout(persistNow, AUTOSAVE_MS); }
  function refresh() { if (renderer) renderer.render(); syncTick(); syncInspector(); scheduleAutosave(); }
  function makeRenderer() { return createRenderer({ wiresLayer, gatesLayer, getValues: () => circuit.getState(), getWires: () => circuit.exportJSON().wires, getGates: () => circuit.exportJSON().gates }); }
  function makeInteraction() { return createInteraction({ svg, renderer, circuit, onStatus: setStatus, onChange: () => { refresh(); }, onSelect: (id) => { setSelectedGate(id); } }); }
  function stopSim() { if (sim && typeof sim.stop === 'function') sim.stop(); syncRunState(); }
  function adoptCircuit(newCircuit, statusMsg, opts) {
    stopSim();
    if (interaction && typeof interaction.destroy === 'function') interaction.destroy();
    circuit = newCircuit;
    selectedGateId = null;
    // Recalculate the placement cursor against the adopted circuit so new
    // components never land on top of loaded gates or their wires.
    placeIndex = nextFreePlacement(circuit.exportJSON().gates, 0).index;
    renderer = makeRenderer();
    sim = createSimulator({ engine: circuit, clock, maxTicksPerFrame: 5, onFrame: () => { if (renderer) renderer.render(); syncTick(); syncInspector(); } });
    const slider = $('speedSlider');
    if (slider && sim) { sim.setSpeed(parseInt(slider.value, 10) || 5); speedReadout.textContent = slider.value + ' tps'; }
    interaction = makeInteraction();
    ensureViewBox();
    if (opts && opts.fit) fitToContent(90);
    refresh(); syncRunState();
    if (statusMsg) setStatus(statusMsg);
  }
  function loadFromJsonText(text) {
    // Validate the full payload first: a bad file must never replace (or be
    // autosaved over) the current circuit.
    const r = evaluateImport(text);
    if (!r.ok) { setStatus('Import error: ' + r.error); return; }
    const warnings = r.warnings || [];
    adoptCircuit(r.circuit, warnings.length > 0 ? ('Imported with warnings: ' + warnings.join('; ')) : 'Imported circuit.', { fit: true });
  }
  function downloadJson() {
    try {
      const json = circuit.exportJSON();
      const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'gatecraft-circuit.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
      setStatus('Exported circuit JSON.');
    } catch (e) { setStatus('Export failed: ' + (e && e.message ? e.message : String(e))); }
  }

  renderer = makeRenderer();
  sim = createSimulator({ engine: circuit, clock, maxTicksPerFrame: 5, onFrame: () => { if (renderer) renderer.render(); syncTick(); syncInspector(); } });
  interaction = makeInteraction();
  ensureViewBox();
  try {
    const saved = storage.load(STORAGE_KEY);
    if (saved && typeof saved === 'object' && Array.isArray(saved.gates)) {
      loadFromJsonText(JSON.stringify(saved));
      // fit loaded circuit once
      if (circuit.exportJSON().gates.length > 0) fitToContent(90);
    }
  } catch (e) {}
  refresh(); syncRunState();

  const comps = [['btnAddAND','AND'],['btnAddOR','OR'],['btnAddNOT','NOT'],['btnAddXOR','XOR'],['btnAddNOR','NOR'],['btnAddNAND','NAND'],['btnAddToggle','TOGGLE'],['btnAddLED','LED']];
  for (const [id, type] of comps) {
    const btn = $(id); if (!btn) continue;
    btn.addEventListener('click', () => {
      // Find the next slot that is actually free in the current circuit.
      const pos = nextFreePlacement(circuit.exportJSON().gates, placeIndex);
      const gateId = circuit.addGate(type, { x: pos.x, y: pos.y, on: 0 });
      placeIndex = pos.index + 1;
      if (gateId) { refresh(); setStatus('Placed ' + type + '.'); }
    });
  }
  $('btnPlay').addEventListener('click', () => { if (sim) sim.start(); syncRunState(); setStatus('Running.'); });
  $('btnPause').addEventListener('click', () => { if (sim) sim.stop(); persistNow(); syncRunState(); setStatus('Paused.'); });
  $('btnStep').addEventListener('click', () => { if (sim) { sim.step(); if (renderer) renderer.render(); syncTick(); scheduleAutosave(); setStatus('Stepped one tick.'); } });
  $('speedSlider').addEventListener('input', (e) => { const v = parseInt(e.target.value, 10) || 5; if (sim) sim.setSpeed(v); speedReadout.textContent = v + ' tps'; });
  $('btnExport').addEventListener('click', downloadJson);

  // Fit control
  const fitBtn = $('btnFit');
  if (fitBtn) fitBtn.addEventListener('click', () => fitToContent(90));
  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;
    if (e.key === '0' && !e.ctrlKey && !e.metaKey) fitToContent(90);
  });

  // Inspector toggle
  const inspToggle = $('inspectorToggle');
  const insp = $('inspector');
  if (inspToggle && insp) {
    inspToggle.addEventListener('click', () => {
      const collapsed = insp.classList.toggle('collapsed');
      inspToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });
  }
  // Palette toggle: collapsing frees canvas space (Fit accounts for it).
  const palette = document.querySelector('.floating-palette');
  const paletteTitle = palette ? palette.querySelector('.panel-title') : null;
  if (palette && paletteTitle) {
    paletteTitle.setAttribute('title', 'Collapse components');
    paletteTitle.addEventListener('click', () => {
      const collapsed = palette.classList.toggle('collapsed');
      paletteTitle.setAttribute('title', collapsed ? 'Expand components' : 'Collapse components');
    });
  }
  // Flush the pending debounced autosave when the page is dismissed, so a
  // last edit made within the 200ms window is not lost.
  window.addEventListener('pagehide', () => {
    if (autosaveTimer) { clearTimeout(autosaveTimer); autosaveTimer = null; }
    persistNow();
  });

  $('btnImport').addEventListener('click', () => { fileInput.value = ''; fileInput.click(); });
  fileInput.addEventListener('change', async (e) => { const f = e.target && e.target.files && e.target.files[0]; if (!f) return; try { loadFromJsonText(await f.text()); } catch (err) { setStatus('Import failed: ' + (err && err.message ? err.message : String(err))); } });
  const presets = [['btnPresetHalfAdder', buildPresetHalfAdder, 'Loaded Half Adder preset.'], ['btnPresetSR', buildPresetSR, 'Loaded SR Latch preset.'], ['btnPresetRing', buildPresetRing, 'Loaded Ring Oscillator preset.']];
  for (const [id, fn, msg] of presets) { const btn = $(id); if (!btn) continue; btn.addEventListener('click', () => { try { adoptCircuit(fn(), msg, { fit: true }); } catch (err) { setStatus('Preset failed: ' + (err && err.message ? err.message : String(err))); } }); }
}
if (typeof document !== 'undefined') init();
