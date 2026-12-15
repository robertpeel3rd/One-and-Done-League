// A tiny shared "something is loading" counter. Loading screens and data
// refreshes switch it on, and the header football spins while it is on.
import { useSyncExternalStore } from "react";

let count = 0;
const listeners = new Set();

function emit() {
  listeners.forEach((l) => l());
}

export function startBusy() {
  count += 1;
  emit();
}

export function stopBusy() {
  count = Math.max(0, count - 1);
  emit();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useBusy() {
  return useSyncExternalStore(subscribe, () => count > 0);
}
