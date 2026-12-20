// interaction.js — interaction layer for GateCraft (Lite).
// Pure ES2020 module, no framework. DOM APIs (pointer events, keyboard) only.
//
// createInteraction({ svg, renderer, circuit, onStatus, onChange })
//   svg: the <svg> element; pointer listeners are attached to it.
//   renderer: { rubber(from,to), clearRubber(), registerGate(id,info), render() }
//   circuit: engine circuit (addWire/removeWire/removeGate/toggle/moveGate/exportJSON).
//   onStatus: optional callback for status/error messages.
//   onChange: optional callback called after any graph mutation (wire/gate/position).
//
// Wiring state machine:
//   idle --click on output pin--> pickedOutput --move--> rubber band
//        --click on valid input pin--> addWire, idle
//   Esc / empty click / drag beyond 4px cancels wiring.
//
// Also: click a wire hit => delete wire. Click a gate => select (and toggle TOGGLEs).
// Drag a gate body (>4px) => move it. Delete/Backspace removes selected gate.

export function createInteraction({ svg, renderer, circuit, onStatus, onChange, onSelect }) {
  const report = (typeof onStatus === 'function') ? onStatus : null;
  const changed = (typeof onChange === 'function') ? onChange : null;
  const selectedCb = (typeof onSelect === 'function') ? onSelect : null;

  if (!svg || typeof svg.addEventListener !== 'function') {
    throw new TypeError('createInteraction: svg is required');
  }

  let state = 'idle'; // idle | pickedOutput | maybeDragGate | draggingGate
  let pendingOutput = null;
  let selectedGateId = null;
  let dragGateId = null;
  let dragOffset = { x: 0, y: 0 };
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let moved = 0;
  let activePointerId = null; // only the primary pointer drives a gesture

  function notify(msg) { if (report) report(msg); }
  function emitChange() { if (changed) changed(); }

  function clearRubber() {
    if (renderer && typeof renderer.clearRubber === 'function') renderer.clearRubber();
  }
  function drawRubber(from, to) {
    if (renderer && typeof renderer.rubber === 'function') renderer.rubber(from, to);
  }
  function resetWiring() {
    state = 'idle';
    pendingOutput = null;
    dragGateId = null;
    clearRubber();
  }
  function isOutputPinName(pin) {
    return typeof pin === 'string' && pin.slice(-4) === ':out';
  }
  function isValidInputPin(pin) {
    if (circuit && typeof circuit.isInputPin === 'function') return circuit.isInputPin(pin) === true;
    if (typeof pin !== 'string' || pin.indexOf(':') < 0) return false;
    return pin.slice(pin.indexOf(':') + 1).indexOf('in') === 0;
  }

  function clientToSvgPoint(x, y) {
    try {
      const ctm = svg.getScreenCTM();
      if (!ctm || typeof ctm.inverse !== 'function') return { x: x, y: y };
      let pt;
      if (typeof DOMPoint === 'function') {
        pt = new DOMPoint(x, y);
      } else if (typeof svg.createSVGPoint === 'function') {
        pt = svg.createSVGPoint();
        pt.x = x; pt.y = y;
      } else {
        return { x: x, y: y };
      }
      const p = pt.matrixTransform(ctm.inverse());
      return { x: p.x, y: p.y };
    } catch (err) {
      return { x: x, y: y };
    }
  }

  function findPinElement(pin) {
    try {
      let el = null;
      if (typeof svg.querySelector === 'function') el = svg.querySelector('[data-pin="' + pin + '"]');
      if (!el && typeof document !== 'undefined' && typeof document.querySelector === 'function') {
        el = document.querySelector('[data-pin="' + pin + '"]');
      }
      return el || null;
    } catch (err) {
      return null;
    }
  }

  function pinPointInSvg(pin) {
    const el = findPinElement(pin);
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const r = el.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) return null;
    return clientToSvgPoint(r.left + r.width / 2, r.top + r.height / 2);
  }

  function pinUnderPointer(e) {
    const t = e.target;
    if (t && t.dataset && typeof t.dataset.pin === 'string') return t.dataset.pin;
    if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
      let el = null;
      try { el = document.elementFromPoint(e.clientX, e.clientY); } catch (err) { el = null; }
      if (el && el.dataset && typeof el.dataset.pin === 'string') return el.dataset.pin;
    }
    return null;
  }

  function gateIdFromElement(el) {
    if (!el) return null;
    let cur = el;
    while (cur && cur !== svg) {
      if (cur.dataset) {
        if (typeof cur.dataset.gateId === 'string') return cur.dataset.gateId;
        if (typeof cur.dataset['gate-id'] === 'string') return cur.dataset['gate-id'];
      }
      if (typeof cur.getAttribute === 'function') {
        const gid = cur.getAttribute('data-gate-id');
        if (gid) return gid;
      }
      cur = cur.parentNode || null;
    }
    return null;
  }

  function gateInfo(id) {
    if (!id || !circuit || typeof circuit.exportJSON !== 'function') return null;
    const j = circuit.exportJSON();
    for (const g of j.gates) {
      if (g.id === id) return g;
    }
    return null;
  }

  function selectGate(id) {
    if (!id) return;
    selectedGateId = id;
    notify('Selected ' + id);
    if (selectedCb) selectedCb(id);
  }

  function updateRubberBand() {
    if (state !== 'pickedOutput' || !pendingOutput) return;
    const from = pinPointInSvg(pendingOutput);
    if (!from) return;
    const to = clientToSvgPoint(lastX, lastY);
    drawRubber(from, to);
  }

  function onPointerDown(e) {
    // Only the primary button (left / touch / pen contact) starts a gesture.
    if (typeof e.button === 'number' && e.button !== 0) return;
    // Ignore secondary pointers while a gesture is active.
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    activePointerId = (e.pointerId != null) ? e.pointerId : null;
    try { if (e && e.pointerId != null) svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }

    downX = e.clientX; downY = e.clientY;
    lastX = e.clientX; lastY = e.clientY;
    moved = 0;

    const target = e.target;
    if (!target || typeof target !== 'object') return;

    // Wire hit: delete wire (also cancels pending wiring).
    if (target.dataset && typeof target.dataset.wireId === 'string') {
      if (state === 'pickedOutput') { resetWiring(); return; }
      if (circuit && typeof circuit.removeWire === 'function') {
        circuit.removeWire(target.dataset.wireId);
        emitChange();
        notify('Wire deleted.');
      }
      return;
    }

    // Pin hit.
    if (target.dataset && typeof target.dataset.pin === 'string') {
      const pin = target.dataset.pin;
      if (isOutputPinName(pin)) {
        resetWiring();
        state = 'pickedOutput';
        pendingOutput = pin;
        updateRubberBand();
      }
      // input pin: ignore on down
      return;
    }

    // Gate body: potential drag/select/toggle.
    const gid = gateIdFromElement(target);
    if (gid) {
      if (state === 'pickedOutput') {
        // clicking a gate body while wiring cancels wiring
        resetWiring();
        return;
      }
      const info = gateInfo(gid);
      dragGateId = gid;
      state = 'maybeDragGate';
      if (info) {
        const p = clientToSvgPoint(e.clientX, e.clientY);
        dragOffset = { x: p.x - (info.x || 0), y: p.y - (info.y || 0) };
      } else {
        dragOffset = { x: 0, y: 0 };
      }
      selectGate(gid);
      return;
    }

    // Empty area click cancels pending wiring.
    resetWiring();
  }

  function onPointerMove(e) {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    lastX = e.clientX; lastY = e.clientY;
    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > moved) moved = dist;

    if (state === 'pickedOutput') {
      // Keep rubber band following the pointer (even after first click release).
      updateRubberBand();
      return;
    }

    if (state === 'maybeDragGate' && dragGateId) {
      if (moved > 4) {
        state = 'draggingGate';
      } else {
        return;
      }
    }

    if (state === 'draggingGate' && dragGateId) {
      const p = clientToSvgPoint(e.clientX, e.clientY);
      const nx = Math.round((p.x - dragOffset.x) / 20) * 20;
      const ny = Math.round((p.y - dragOffset.y) / 20) * 20;
      if (circuit && typeof circuit.moveGate === 'function') {
        circuit.moveGate(dragGateId, nx, ny);
      }
      // update renderer registry position
      if (renderer && typeof renderer.registerGate === 'function') {
        const info = gateInfo(dragGateId);
        if (info) renderer.registerGate(dragGateId, { x: info.x, y: info.y, type: info.type });
      }
      if (renderer && typeof renderer.render === 'function') renderer.render();
      return;
    }
  }

  function onPointerUp(e) {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    activePointerId = null;
    if (state === 'pickedOutput') {
      const pin = pinUnderPointer(e);
      if (pin !== null && moved <= 4) {
        if (isValidInputPin(pin)) {
          if (circuit && typeof circuit.addWire === 'function') {
            const ok = circuit.addWire(pendingOutput, pin);
            if (!ok && report) notify('Invalid wiring: ' + pendingOutput + ' -> ' + pin);
            else if (ok) emitChange();
          }
          resetWiring();
          return;
        }
        // Clicking the same (or another) output pin: keep waiting / switch.
        if (isOutputPinName(pin)) {
          if (pin === pendingOutput) {
            // first click released on same output pin - stay in pickedOutput
            updateRubberBand();
            return;
          }
          // switch to a different output pin
          pendingOutput = pin;
          updateRubberBand();
          return;
        }
        // Clicked something else (not a valid input, not output) - cancel.
        notify('Invalid input pin: ' + pin);
        resetWiring();
        return;
      }
      // Empty click cancels (no pin under pointer)
      if (pin === null) {
        resetWiring();
        return;
      }
      // Moved too far over a non-input target: cancel
      resetWiring();
      return;
    }

    if (state === 'draggingGate') {
      emitChange();
      resetWiring();
      return;
    }

    if (state === 'maybeDragGate' && dragGateId) {
      // It was a click (not drag): toggle TOGGLE gates on click.
      const info = gateInfo(dragGateId);
      if (info && info.type === 'TOGGLE' && moved <= 4) {
        if (circuit && typeof circuit.toggle === 'function') {
          circuit.toggle(dragGateId);
          emitChange();
        }
      }
      resetWiring();
      return;
    }

    // default
    resetWiring();
  }

  // A cancelled gesture must not leave unsaved graph mutations: if a drag
  // already moved a gate, persist the change through onChange before resetting.
  function cancelGesture() {
    if (state === 'draggingGate' && dragGateId) emitChange();
    activePointerId = null;
    resetWiring();
  }

  function onPointerCancel(e) {
    // Ignore cancellation of a pointer that is not driving the gesture.
    if (e && e.pointerId != null && activePointerId !== null && e.pointerId !== activePointerId) return;
    cancelGesture();
  }

  function onLostPointerCapture(e) {
    // Normal release: onPointerUp has already cleared the active pointer, so
    // the implicit capture release after a plain output-pin click must NOT
    // cancel the pending pickedOutput wiring.
    if (activePointerId === null) return;
    // Only the captured pointer's loss matters.
    if (e && e.pointerId != null && e.pointerId !== activePointerId) return;
    // Unexpected capture loss while a gesture is still active: cancel safely.
    cancelGesture();
  }

  function onWindowBlur() {
    if (activePointerId === null && state === 'idle') return;
    cancelGesture();
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      resetWiring();
      return;
    }
    if (selectedGateId && (e.key === 'Delete' || e.key === 'Backspace')) {
      // avoid deleting when typing in an input
      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea') return;
      if (circuit && typeof circuit.removeGate === 'function') {
        circuit.removeGate(selectedGateId);
        emitChange();
        notify('Gate deleted.');
      }
      selectedGateId = null;
      resetWiring();
    }
  }

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerup', onPointerUp);
  svg.addEventListener('pointercancel', onPointerCancel);
  svg.addEventListener('lostpointercapture', onLostPointerCapture);
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', onKeyDown);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('blur', onWindowBlur);
  }

  function destroy() {
    svg.removeEventListener('pointerdown', onPointerDown);
    svg.removeEventListener('pointermove', onPointerMove);
    svg.removeEventListener('pointerup', onPointerUp);
    svg.removeEventListener('pointercancel', onPointerCancel);
    svg.removeEventListener('lostpointercapture', onLostPointerCapture);
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('keydown', onKeyDown);
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('blur', onWindowBlur);
    }
  }

  return { destroy: destroy };
}
