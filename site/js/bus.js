// Event bus for moments: something just happened and someone may care (a click on a
// building, a replay tick). Facts that should survive a reload live in the store instead
// (state.js). Event names and payloads are listed in docs/site-modules.md.
export function createBus() {
  const listeners = new Map();
  return {
    // Returns a function that removes the listener.
    on(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
      return () => listeners.get(type).delete(fn);
    },
    emit(type, payload) {
      listeners.get(type)?.forEach((fn) => fn(payload));
    },
  };
}
