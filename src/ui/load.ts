import { useEffect, useState } from 'preact/hooks';
export interface Loaded<T> { data: T | null; error: string }
/** Fetch something when a screen opens, or again when `key` changes. */
export function useLoad<T>(fn: (() => Promise<T>) | null, key: string): Loaded<T> {
  const [s, set] = useState<Loaded<T> & { key: string }>({ data: null, error: '', key });
  useEffect(() => {
    if (!fn) return;
    let alive = true;
    fn().then((data) => alive && set({ data, error: '', key }), (e: Error) => alive && set({ data: null, error: e.message, key }));
    return () => { alive = false; };
  }, [key, !fn]);
  return s.key === key ? s : { data: null, error: '' };
}
