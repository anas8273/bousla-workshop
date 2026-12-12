import { useSyncExternalStore } from 'react';

const key = 'bousla-pause';
let paused = false;
try {
  paused = localStorage.getItem(key) === '1';
} catch {
  /* Session only. */
}

const listeners = new Set<() => void>();
function subscribe(update: () => void) {
  listeners.add(update);
  return () => {
    listeners.delete(update);
  };
}

export const motionPaused = () => paused;
export const useMotionPaused = () => useSyncExternalStore(subscribe, motionPaused, () => false);

export function toggleMotion() {
  paused = !paused;
  try {
    localStorage.setItem(key, paused ? '1' : '0');
  } catch {
    /* Session only. */
  }
  listeners.forEach((update) => update());
}
