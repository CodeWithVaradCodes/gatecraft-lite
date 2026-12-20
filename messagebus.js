// messagebus.js — minimal pub/sub message bus.

export function createMessageBus() {
  const handlers = new Map();

  function register(type, fn) {
    if (!handlers.has(type)) handlers.set(type, new Set());
    handlers.get(type).add(fn);
  }

  function remove(type, fn) {
    const set = handlers.get(type);
    if (!set) return;
    set.delete(fn);
    if (set.size === 0) handlers.delete(type);
  }

  function post(type, detail) {
    const set = handlers.get(type);
    if (!set) return;
    for (const fn of Array.from(set)) {
      fn(detail);
    }
  }

  return {
    on(type, fn) {
      register(type, fn);
    },
    off(type, fn) {
      remove(type, fn);
    },
    post(type, detail) {
      post(type, detail);
    }
  };
}
