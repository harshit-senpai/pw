"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Busy and error state for one request at a time. Starting a new request cancels
 * the previous one, and leaving the screen cancels whatever is in flight, so the
 * server stops generating a reply nobody will read.
 */
export function useAsyncAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<AbortController | null>(null);

  useEffect(() => () => current.current?.abort(), []);

  const run = useCallback(async (task: (signal: AbortSignal) => Promise<void>) => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setError(null);
    try {
      await task(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (current.current === controller) {
        current.current = null;
        setBusy(false);
      }
    }
  }, []);

  return { busy, error, setError, run };
}
