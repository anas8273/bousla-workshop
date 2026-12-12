import { createContext, useContext, useRef, useState, type Dispatch, type SetStateAction } from 'react';

export interface DraftScope {
  key: string;
  revision: number;
  onChange: (stored: boolean) => void;
}
export const DraftContext = createContext<DraftScope | null>(null);

interface Draft { revision: number; fields: Record<string, unknown> }
export function readDraft(key: string): Draft | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    if (Number.isInteger(value?.revision) && value?.fields && typeof value.fields === 'object') return value;
  } catch { /* Private browsing or an interrupted write can leave no usable draft. */ }
}

export function clearDraft(key: string) {
  try { localStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
}

export function useDraftState<T>(field: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const scope = useContext(DraftContext);
  const [value, setValue] = useState<T>(() => {
    const fields = scope && readDraft(scope.key)?.fields;
    if (fields && Object.hasOwn(fields, field)) return fields[field] as T;
    return typeof initial === 'function' ? (initial as () => T)() : initial;
  });
  const current = useRef(value);
  const update: Dispatch<SetStateAction<T>> = action => {
    const next = typeof action === 'function' ? (action as (previous: T) => T)(current.current) : action;
    current.current = next;
    setValue(next);
    if (!scope) return;
    const previous = readDraft(scope.key);
    try {
      localStorage.setItem(scope.key, JSON.stringify({
        revision: previous?.revision ?? scope.revision, fields: { ...previous?.fields, [field]: next },
      }));
      scope.onChange(true);
    } catch { scope.onChange(false); }
  };
  return [value, update];
}
