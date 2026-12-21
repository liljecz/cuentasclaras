"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface LoaderState<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
}

/**
 * Carga datos asíncronos con recarga manual.
 * Mantiene los datos previos durante la recarga (sin parpadeo).
 */
export function useLoader<T>(loader: () => Promise<T>, key: string) {
  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader;
  });

  const [tick, setTick] = useState(0);
  const [state, setState] = useState<LoaderState<T>>({ data: undefined, error: null, loading: true });

  useEffect(() => {
    let active = true;
    loaderRef.current().then(
      (data) => active && setState({ data, error: null, loading: false }),
      (err: unknown) =>
        active &&
        setState((prev) => ({
          data: prev.data,
          error: err instanceof Error ? err.message : String(err),
          loading: false,
        })),
    );
    return () => {
      active = false;
    };
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
