// clock.js — timer utility with no dependencies on framework or DOM APIs.
// Uses only globalThis setInterval/clearInterval; safe no-ops if unavailable.

export function createClock() {
  let timer = null;
  let period = 16;
  let cb = null;

  function startTimer() {
    if (timer !== null) return;
    if (typeof globalThis.setInterval !== 'function') return;
    timer = globalThis.setInterval(() => {
      if (typeof cb === 'function') cb();
    }, period);
  }

  function stopTimer() {
    if (timer === null) return;
    if (typeof globalThis.clearInterval === 'function') {
      globalThis.clearInterval(timer);
    }
    timer = null;
  }

  return {
    start(callback) {
      if (typeof callback === 'function') cb = callback;
      if (timer === null) startTimer();
    },
    stop() {
      cb = null;
      stopTimer();
    },
    setPeriod(ms) {
      if (typeof ms === 'number') period = ms;
      // If already running, restart so the interval picks up the new period.
      stopTimer();
      startTimer();
    }
  };
}
