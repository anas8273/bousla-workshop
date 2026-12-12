import { createContext, useContext, useRef, useState, type Dispatch, type SetStateAction } from 'react';

export interface DraftScope {
  key: string;
  revision: number;
  onChange: (stored: boolean) => void;
}
export const DraftContext = createContext<DraftScope | null>(null);

interface Draft { revision: number; fields: Record<string, unknown> }
// During the same visit a teacher can reopen the welcome even if the browser
// refuses local writes. Never claim that these temporary edits survive a reload.
const temporary = new Map<string, Draft>();

export const isTemporaryDraft = (key: string) => temporary.has(key);
export function readDraft(key: string): Draft | undefined {
  if (temporary.has(key)) return temporary.get(key);
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    if (Number.isInteger(value?.revision) && value?.fields && typeof value.fields === 'object') return value;
  } catch { /* Private browsing or an interrupted write can leave no usable draft. */ }
}

export function clearDraft(key: string) {
  temporary.delete(key);
  try { localStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
}

export function writeDraftField(key: string, revision: number, field: string, next: unknown) {
  const previous = readDraft(key);
  const draft = {
    revision: previous?.revision ?? revision,
    fields: { ...previous?.fields, [field]: next },
  };
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    temporary.delete(key);
    return true;
  } catch {
    temporary.set(key, draft);
    return false;
  }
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
    scope.onChange(writeDraftField(scope.key, scope.revision, field, next));
  };
  return [value, update];
}
