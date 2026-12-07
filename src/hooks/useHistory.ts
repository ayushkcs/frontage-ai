'use client';

/**
 * React view of the saved results. Every delivered result is saved once
 * (tracked by identity, so a re-render never re-saves it); a planter swap
 * replaces the venue's entry in place rather than moving it to the front.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { VenueResult } from '@/domain/types';
import { loadHistory, saveToHistory, updateInHistory, type SavedResult } from '@/lib/history';

export function useHistory() {
  const [items, setItems] = useState<SavedResult[]>([]);
  const seen = useRef(new WeakSet<VenueResult>());
  const known = useRef(new Set<string>());

  useEffect(() => {
    loadHistory()
      .then((loaded) => {
        loaded.forEach((entry) => known.current.add(entry.result.venue.placeId));
        setItems(loaded);
      })
      .catch(() => {
        /* Private browsing or storage disabled: history is simply unavailable. */
      });
  }, []);

  /** Records a newly delivered result. Idempotent per result object. */
  const save = useCallback(async (result: VenueResult) => {
    if (seen.current.has(result)) return;
    seen.current.add(result);
    known.current.add(result.venue.placeId);
    try {
      setItems(await saveToHistory(result));
    } catch {
      /* Storage full or unavailable; the result is still on screen. */
    }
  }, []);

  /** Records a changed version of a result (e.g. a swapped planter). */
  const update = useCallback(async (result: VenueResult) => {
    seen.current.add(result);
    const existed = known.current.has(result.venue.placeId);
    known.current.add(result.venue.placeId);
    try {
      setItems(existed ? await updateInHistory(result) : await saveToHistory(result));
    } catch {
      /* As above. */
    }
  }, []);

  return { items, save, update };
}
