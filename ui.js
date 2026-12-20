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

  function gateLayoutSize(type) {
    if (type === 'TOGGLE' || type === 'LED') return { w: 56, h: 46 };
    if (type === 'NOT') return { w: 72, h: 50 };
    return { w: 72, h: 72 };
  }
  function fitToContent(padding) {
    const pad = typeof padding === 'number' ? padding : 80;
    const gates = circuit.exportJSON().gates || [];
    const cw = svg.clientWidth || workspace.clientWidth || 800;
    const ch = svg.clientHeight || workspace.clientHeight || 600;
    if (gates.length === 0) {
      setVB(0, 0, cw, ch);
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const g of gates) {
      const sz = gateLayoutSize(g.type);
      minX = Math.min(minX, g.x);
      minY = Math.min(minY, g.y);
      maxX = Math.max(maxX, g.x + sz.w);
      maxY = Math.max(maxY, g.y + sz.h);
    }
    minX -= pad; minY -= pad; maxX += pad; maxY += pad;
    const bw = Math.max(200, maxX - minX);
    const bh = Math.max(150, maxY - minY);
    const scale = Math.min(cw / bw, ch / bh, 1.6);
    const vw = cw / scale;
    const vh = ch / scale;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setVB(cx - vw / 2, cy - vh / 2, vw, vh);
  }

  function setStatus(msg) { statusEl.textContent = msg || ''; try { bus.post('status', msg || null); } catch (e) {} }
  function syncTick() {
    const t = String(circuit.getTick());
    tickEl.textContent = t;
    const it = $('inspTick'); if (it) it.textContent = t;
  }
  function syncInspector() {
    const id = selectedGateId;
    const sel = $('inspSel');
    const typeEl = $('inspType');
    const insEl = $('inspInputs');
    const outEl = $('inspOutput');
    if (!id) {
      if (sel) sel.textContent = 'none';
      if (typeEl) typeEl.textContent = '—';
      if (insEl) insEl.textContent = '—';
      if (outEl) outEl.textContent = '—';
      return;
    }
    const j = circuit.exportJSON();
    const gate = (j.gates || []).find(g => g.id === id);
    if (!gate) {
      selectedGateId = null;
      syncInspector();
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
    let parsed; try { parsed = JSON.parse(text); } catch (e) { setStatus('Import error: invalid JSON'); return; }
    const res = createCircuit().importJSON(JSON.stringify(parsed));
    const warnings = (res && Array.isArray(res.warnings)) ? res.warnings : [];
    const imported = res && res.circuit ? res.circuit : null;
    if (!imported) { setStatus('Import error: could not load circuit'); return; }
    const ej = imported.exportJSON();
    if (parsed && Array.isArray(parsed.gates) && parsed.gates.length > 0 && ej.gates.length === 0) { setStatus('Import error: ' + (warnings.join('; ') || 'invalid circuit')); return; }
    adoptCircuit(imported, warnings.length > 0 ? ('Imported with warnings: ' + warnings.join('; ')) : 'Imported circuit.');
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

  const comps = [['btnAddAND','AND'],['btnAddOR','OR'],['btnAddNOT','NOT'],['btnAddXOR','XOR'],['btnAddToggle','TOGGLE'],['btnAddLED','LED']];
  for (const [id, type] of comps) {
    const btn = $(id); if (!btn) continue;
    btn.addEventListener('click', () => {
      const col = placeIndex % 5; const row = Math.floor(placeIndex / 5) % 6;
      const gateId = circuit.addGate(type, { x: 220 + col * 100, y: 160 + row * 80, on: 0 });
      placeIndex++;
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
  $('btnImport').addEventListener('click', () => { fileInput.value = ''; fileInput.click(); });
  fileInput.addEventListener('change', async (e) => { const f = e.target && e.target.files && e.target.files[0]; if (!f) return; try { loadFromJsonText(await f.text()); } catch (err) { setStatus('Import failed: ' + (err && err.message ? err.message : String(err))); } });
  const presets = [['btnPresetHalfAdder', buildPresetHalfAdder, 'Loaded Half Adder preset.'], ['btnPresetSR', buildPresetSR, 'Loaded SR Latch preset.'], ['btnPresetRing', buildPresetRing, 'Loaded Ring Oscillator preset.']];
  for (const [id, fn, msg] of presets) { const btn = $(id); if (!btn) continue; btn.addEventListener('click', () => { try { adoptCircuit(fn(), msg); } catch (err) { setStatus('Preset failed: ' + (err && err.message ? err.message : String(err))); } }); }
}
init();
