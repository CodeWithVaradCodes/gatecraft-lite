// ui.js — GateCraft (Lite) UI orchestrator.
// Wires the DOM (toolbar, SVG layers) to the DOM-free core (engine.js) and the
// injected dependencies: clock, storage, message bus, simulator.
// Pure ES2020 modules; no frameworks, no build step.

import { createCircuit } from './engine.js';
import { createClock } from './clock.js';
import { createStorage } from './storage.js';
import { createMessageBus } from './messagebus.js';
import { createSimulator } from './sim.js';
import { createRenderer } from './render.js';
import { createInteraction } from './interaction.js';

const STORAGE_KEY = 'gatecraft-autosave';
const AUTOSAVE_MS = 200;

function $(id) {
  return document.getElementById(id);
}

// ---------------- presets ----------------

function buildPresetHalfAdder() {
  const c = createCircuit();
  const a = c.addGate('TOGGLE', { x: 60, y: 60, on: 0 });
  const b = c.addGate('TOGGLE', { x: 60, y: 140, on: 0 });
  const xorG = c.addGate('XOR', { x: 200, y: 60 });
  const andG = c.addGate('AND', { x: 200, y: 160 });
  const sumLed = c.addGate('LED', { x: 340, y: 60 });
  const carryLed = c.addGate('LED', { x: 340, y: 160 });
  c.addWire(a + ':out', xorG + ':in0');
  c.addWire(b + ':out', xorG + ':in1');
  c.addWire(a + ':out', andG + ':in0');
  c.addWire(b + ':out', andG + ':in1');
  c.addWire(xorG + ':out', sumLed + ':in0');
  c.addWire(andG + ':out', carryLed + ':in0');
  // compute initial LED states
  c.step();
  return c;
}

function buildPresetSR() {
  // NOR SR latch, seeded: Q=1, Qb=0 holds with S=R=0.
  const c = createCircuit();
  const s = c.addGate('TOGGLE', { x: 60, y: 60, on: 0 });
  const r = c.addGate('TOGGLE', { x: 60, y: 180, on: 0 });
  const q = c.addGate('NOR', { x: 220, y: 80, on: 1 });
  const qb = c.addGate('NOR', { x: 220, y: 160, on: 0 });
  const ledQ = c.addGate('LED', { x: 360, y: 80 });
  const ledQb = c.addGate('LED', { x: 360, y: 160 });
  c.addWire(s + ':out', qb + ':in0');
  c.addWire(r + ':out', q + ':in0');
  c.addWire(q + ':out', qb + ':in1');
  c.addWire(qb + ':out', q + ':in1');
  c.addWire(q + ':out', ledQ + ':in0');
  c.addWire(qb + ':out', ledQb + ':in0');
  c.step(); // settle LEDs
  return c;
}

function buildPresetRing() {
  // Ring oscillator: NOT gate wired to its own input alternates every tick.
  const c = createCircuit();
  const n = c.addGate('NOT', { x: 120, y: 100 });
  const led = c.addGate('LED', { x: 260, y: 100 });
  c.addWire(n + ':out', n + ':in0');
  c.addWire(n + ':out', led + ':in0');
  return c;
}

// ---------------- init ----------------

export function init() {
  if (typeof document === 'undefined') return;

  const svg = $('board');
  const wiresLayer = $('wiresLayer');
  const gatesLayer = $('gatesLayer');
  const importStatus = $('importStatus');
  const fileInput = $('fileInput');

  if (!svg || !wiresLayer || !gatesLayer) return;

  const storage = createStorage(window);
  const bus = createMessageBus();
  const clock = createClock();

  let circuit = createCircuit();
  let sim = null;
  let interaction = null;
  let renderer = null;
  let autosaveTimer = null;
  let placeIndex = 0;

  function setStatus(msg) {
    if (importStatus) importStatus.textContent = msg || '';
    try { bus.post('status', msg || null); } catch (e) { /* ignore */ }
  }

  // Single persistence point: writes the current circuit (with its current
  // runtime outputs) to localStorage. All storage access is guarded.
  function persistNow() {
    try { storage.save(STORAGE_KEY, circuit.exportJSON()); } catch (e) { /* ignore */ }
  }

  // Debounced 200ms autosave for graph changes (never per tick). Pausing the
  // simulation persists once immediately instead of on every tick.
  function scheduleAutosave() {
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(persistNow, AUTOSAVE_MS);
  }

  function refresh() {
    if (renderer) renderer.render();
    scheduleAutosave();
  }

  function makeRenderer() {
    return createRenderer({
      wiresLayer: wiresLayer,
      gatesLayer: gatesLayer,
      getValues: () => circuit.getState(),
      getWires: () => circuit.exportJSON().wires,
      getGates: () => circuit.exportJSON().gates
    });
  }

  function makeInteraction() {
    return createInteraction({
      svg: svg,
      renderer: renderer,
      circuit: circuit,
      onStatus: setStatus,
      onChange: () => { refresh(); }
    });
  }

  function stopSim() {
    if (sim && typeof sim.stop === 'function') sim.stop();
  }

  function adoptCircuit(newCircuit, statusMsg) {
    stopSim();
    if (interaction && typeof interaction.destroy === 'function') interaction.destroy();
    circuit = newCircuit;
    // reset renderer registry by recreating (keeps same layers ref)
    renderer = makeRenderer();
    sim = createSimulator({
      engine: circuit,
      clock: clock,
      maxTicksPerFrame: 5,
      onFrame: () => { if (renderer) renderer.render(); }
    });
    // sync speed from slider
    const slider = $('speedSlider');
    if (slider && sim) sim.setSpeed(parseInt(slider.value, 10) || 5);
    interaction = makeInteraction();
    refresh();
    if (statusMsg) setStatus(statusMsg);
  }

  function loadFromJsonText(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      setStatus('Import error: invalid JSON');
      return;
    }
    const res = createCircuit().importJSON(JSON.stringify(parsed));
    const warnings = (res && Array.isArray(res.warnings)) ? res.warnings : [];
    const imported = res && res.circuit ? res.circuit : null;
    if (!imported) {
      setStatus('Import error: could not load circuit');
      return;
    }
    // If the schema was totally invalid, importJSON returns an empty circuit with warnings.
    const ej = imported.exportJSON();
    const hadGates = parsed && Array.isArray(parsed.gates) && parsed.gates.length > 0;
    const loadedGates = ej.gates.length > 0;
    if (hadGates && !loadedGates) {
      setStatus('Import error: ' + (warnings.join('; ') || 'invalid circuit'));
      return;
    }
    adoptCircuit(imported, warnings.length > 0 ? ('Import warnings: ' + warnings.join('; ')) : 'Imported OK');
  }

  function downloadJson() {
    try {
      const json = circuit.exportJSON();
      const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gatecraft-circuit.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1000);
      setStatus('Exported circuit JSON');
    } catch (e) {
      setStatus('Export failed: ' + (e && e.message ? e.message : String(e)));
    }
  }

  // ---------------- initial setup ----------------

  renderer = makeRenderer();
  sim = createSimulator({
    engine: circuit,
    clock: clock,
    maxTicksPerFrame: 5,
    onFrame: () => { if (renderer) renderer.render(); }
  });
  interaction = makeInteraction();

  // Restore autosaved circuit (try/catch around storage).
  try {
    const saved = storage.load(STORAGE_KEY);
    if (saved && typeof saved === 'object' && Array.isArray(saved.gates)) {
      loadFromJsonText(JSON.stringify(saved));
    }
  } catch (e) {
    // ignore broken storage
  }

  refresh();

  // ---------------- toolbar wiring ----------------

  function bindPlaceButtons() {
    const comps = [
      ['btnAddAND', 'AND'],
      ['btnAddOR', 'OR'],
      ['btnAddNOT', 'NOT'],
      ['btnAddXOR', 'XOR'],
      ['btnAddToggle', 'TOGGLE'],
      ['btnAddLED', 'LED']
    ];
    for (const entry of comps) {
      const btn = $(entry[0]);
      if (!btn) continue;
      btn.addEventListener('click', () => {
        // Stagger placement on a 20px grid so new gates don't stack.
        const col = placeIndex % 10;
        const row = Math.floor(placeIndex / 10) % 10;
        const x = 60 + col * 40;
        const y = 60 + row * 40;
        placeIndex++;
        const id = circuit.addGate(entry[1], { x: x, y: y, on: 0 });
        if (id) {
          refresh();
          setStatus('Placed ' + entry[1] + ' (' + id + ')');
        }
      });
    }
  }

  function bindTransport() {
    const play = $('btnPlay');
    const pause = $('btnPause');
    const stepBtn = $('btnStep');
    if (play) play.addEventListener('click', () => {
      if (sim) sim.start();
      setStatus('Running');
    });
    if (pause) pause.addEventListener('click', () => {
      if (sim) sim.stop();
      // Persist once on pause (not every tick): captures the current outputs.
      persistNow();
      setStatus('Paused');
    });
    if (stepBtn) stepBtn.addEventListener('click', () => {
      if (sim) {
        // single step even while paused
        sim.step();
        if (renderer) renderer.render();
        scheduleAutosave();
      }
    });
    const slider = $('speedSlider');
    if (slider) {
      const applySpeed = () => {
        const v = parseInt(slider.value, 10);
        if (sim) sim.setSpeed(Number.isFinite(v) ? v : 5);
      };
      slider.addEventListener('input', applySpeed);
      applySpeed();
    }
  }

  function bindImportExport() {
    const exportBtn = $('btnExport');
    if (exportBtn) exportBtn.addEventListener('click', () => { downloadJson(); });

    const importBtn = $('btnImport');
    if (importBtn) importBtn.addEventListener('click', () => {
      if (fileInput) {
        fileInput.value = '';
        fileInput.click();
      }
    });

    if (fileInput) {
      fileInput.addEventListener('change', async (e) => {
        const f = e.target && e.target.files && e.target.files[0];
        if (!f) return;
        try {
          const text = await f.text();
          loadFromJsonText(text);
        } catch (err) {
          setStatus('Import failed: ' + (err && err.message ? err.message : String(err)));
        }
      });
    }
  }

  function bindPresets() {
    const defs = [
      ['btnPresetHalfAdder', buildPresetHalfAdder, 'Loaded Half Adder preset'],
      ['btnPresetSR', buildPresetSR, 'Loaded SR-Latch preset'],
      ['btnPresetRing', buildPresetRing, 'Loaded Ring Oscillator preset']
    ];
    for (const entry of defs) {
      const btn = $(entry[0]);
      if (!btn) continue;
      btn.addEventListener('click', () => {
        try {
          const c = entry[1]();
          adoptCircuit(c, entry[2]);
        } catch (err) {
          setStatus('Preset failed: ' + (err && err.message ? err.message : String(err)));
        }
      });
    }
  }

  bindPlaceButtons();
  bindTransport();
  bindImportExport();
  bindPresets();
}

if (typeof document !== 'undefined') {
  init();
}
