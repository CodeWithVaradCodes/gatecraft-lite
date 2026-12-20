// sim.js — GateCraft simulator: a frame loop around an engine.
//
// Contract:
//   export function createSimulator({ engine, clock, maxTicksPerFrame = 5, onFrame } = {})
//     -> simulator object with: setSpeed(s), start(), stop(), step(),
//        getSpeed(), isRunning(), frame (the frame callback, exposed for
//        manual driving).
//
// Frame rule (per frame, ts = timestamp of that frame):
//   dt = ts - last  (first frame: last = ts, dt = 0)
//   acc += dt
//   period = 1000 / speed
//   n = 0; while (acc >= period && n < maxTicksPerFrame) { engine.step(); acc -= period; n++; }
//   if (onFrame) onFrame();
//   then the next frame is scheduled.
//
// Scheduling: requestAnimationFrame if available, else setTimeout(~16ms).
// The clock is used for start/stop pairing only: start() calls
// clock.start(frameCb). If the clock invokes frameCb (drives frames),
// the simulator does not self-schedule; otherwise it self-schedules
// via requestAnimationFrame / setTimeout.
//
// Pure ES2020 module; no framework or DOM APIs required.

export function createSimulator({ engine, clock, maxTicksPerFrame = 5, onFrame } = {}) {
  // ---- configuration ----
  let speed = 5; // ticks per second (clamped 1..20)
  let maxTicks =
    typeof maxTicksPerFrame === 'number' && Number.isFinite(maxTicksPerFrame) && maxTicksPerFrame >= 0
      ? maxTicksPerFrame
      : 5;
  let running = false;
  let acc = 0; // accumulated milliseconds
  let last = null; // timestamp of the last frame
  let fromClock = false; // true while frame() is being invoked by the clock
  let frameToken = 0; // invalidates pending self-scheduled frames on stop()

  function nowTs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    if (typeof Date !== 'undefined') {
      return Date.now();
    }
    return 0;
  }

  // The frame logic. Invoked with a timestamp (from the clock or from the
  // self-scheduler). Does not schedule the next frame when it was invoked
  // by the clock; otherwise it schedules the next frame itself.
  function frame(ts) {
    if (!running) return;
    if (typeof ts !== 'number' || !Number.isFinite(ts)) {
      ts = nowTs();
    }
    if (last === null) {
      last = ts; // first frame: dt = 0
    } else {
      acc += ts - last;
      last = ts;
    }
    const period = 1000 / speed;
    let n = 0;
    while (acc >= period && n < maxTicks) {
      if (engine && typeof engine.step === 'function') engine.step();
      acc -= period;
      n++;
    }
    if (typeof onFrame === 'function') onFrame();
    if (!fromClock) {
      scheduleNextFrame();
    }
  }

  // Schedule the next frame via requestAnimationFrame if available,
  // else setTimeout(~16ms). Stale timers are ignored via frameToken.
  function scheduleNextFrame() {
    const token = ++frameToken;
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(function (ts) {
        if (token !== frameToken) return;
        frame(ts);
      });
    } else {
      setTimeout(function () {
        if (token !== frameToken) return;
        frame();
      }, 16);
    }
  }

  // start(): start the frame loop via clock.start(cb) if not running.
  function start() {
    if (running) return;
    running = true;
    if (clock && typeof clock.start === 'function') {
      clock.start(function (ts) {
        fromClock = true;
        try {
          frame(ts);
        } finally {
          fromClock = false;
        }
      });
    } else {
      // No clock: kick off the self-contained loop.
      scheduleNextFrame();
    }
  }

  // stop(): stop the loop via clock.stop() and drop pending self-schedules.
  // Resets the previous-frame timestamp so resuming does not accumulate the
  // paused wall-clock duration into the accumulator. A valid fractional
  // accumulator is preserved (it is sub-tick remainder, not paused time).
  function stop() {
    running = false;
    last = null;
    if (clock && typeof clock.stop === 'function') {
      clock.stop();
    }
    frameToken++; // invalidate any pending self-scheduled frame
  }

  // step(): call engine.step() once.
  function step() {
    if (engine && typeof engine.step === 'function') engine.step();
  }

  // setSpeed(s): set ticks-per-second (clamped to 1..20).
  function setSpeed(s) {
    if (typeof s !== 'number' || !Number.isFinite(s)) return;
    if (s < 1) s = 1;
    if (s > 20) s = 20;
    speed = s;
  }

  function getSpeed() {
    return speed;
  }

  function isRunning() {
    return running;
  }

  return {
    setSpeed: setSpeed,
    start: start,
    stop: stop,
    step: step,
    getSpeed: getSpeed,
    isRunning: isRunning,
    frame: frame
  };
}
