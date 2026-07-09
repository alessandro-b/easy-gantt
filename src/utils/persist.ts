import { useEffect, useRef, useState } from "react";

const PREFIX = "easy-gantt:";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw == null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* ignore quota / disabled storage */
  }
}

/** Persist a piece of state in localStorage under "easy-gantt:<key>". */
export function usePersistentState<T>(
  key: string,
  initial: T,
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => read<T>(key, initial));
  useEffect(() => {
    write(key, value);
  }, [key, value]);
  return [value, setValue];
}

/** Persist a Set<string> as an array in localStorage. */
export function usePersistentSet(
  key: string,
  initial: Set<string> = new Set(),
): [Set<string>, React.Dispatch<React.SetStateAction<Set<string>>>] {
  const [value, setValue] = useState<Set<string>>(() => {
    const arr = read<string[] | null>(key, null);
    return arr ? new Set(arr) : initial;
  });
  useEffect(() => {
    write(key, Array.from(value));
  }, [key, value]);
  return [value, setValue];
}

/** Read a stored scroll position once (for restoring after mount). */
export function readScroll(key: string): { left: number; top: number } | null {
  return read<{ left: number; top: number } | null>("scroll:" + key, null);
}

/** Bind a scroll listener on a ref to persist scrollLeft/scrollTop. */
export function useScrollPersistence(
  ref: React.RefObject<HTMLElement | null>,
  key: string,
) {
  const restoredRef = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!restoredRef.current) {
      const saved = readScroll(key);
      if (saved) {
        // Defer to after layout so content widths are settled.
        requestAnimationFrame(() => {
          el.scrollTo({ left: saved.left, top: saved.top });
        });
      }
      restoredRef.current = true;
    }
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        write("scroll:" + key, { left: el.scrollLeft, top: el.scrollTop });
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref, key]);
}
