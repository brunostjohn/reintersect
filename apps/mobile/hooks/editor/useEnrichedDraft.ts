import type { RefObject } from "react";
import * as Sentry from "@sentry/react-native";
import Storage from "expo-sqlite/kv-store";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

const DRAFT_WRITE_DEBOUNCE_MS = 400;
const pendingDrafts = new Map<string, string>();
const restoreListeners = new Map<string, Set<(html: string) => void>>();

interface FlushDraftOptions {
  draftKey: string | null | undefined;
  timerRef: RefObject<ReturnType<typeof setTimeout> | null>;
  latestRef: RefObject<string | null>;
}

const flushDraft = ({ draftKey, timerRef, latestRef }: FlushDraftOptions) => {
  if (timerRef.current) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }
  const latest = latestRef.current;
  if (!draftKey || latest === null) return;
  if (pendingDrafts.get(draftKey) !== latest) {
    latestRef.current = null;
    return;
  }
  try {
    if (latest.length) Storage.setItemSync(draftKey, latest);
    else Storage.removeItemSync(draftKey);
    pendingDrafts.delete(draftKey);
    latestRef.current = null;
  } catch (error) {
    Sentry.captureException(error);
  }
};

export const restoreEnrichedDraft = (draftKey: string, html: string) => {
  try {
    const current = pendingDrafts.get(draftKey) ?? Storage.getItemSync(draftKey) ?? "";
    if (current.trim().length > 0 || html.length === 0) return;
    Storage.setItemSync(draftKey, html);
  } catch (error) {
    Sentry.captureException(error);
    return;
  }
  for (const listener of restoreListeners.get(draftKey) ?? []) listener(html);
};

const readStoredDraft = (draftKey: string | null | undefined) => {
  if (!draftKey) return undefined;
  try {
    return Storage.getItemSync(draftKey) ?? undefined;
  } catch (error) {
    Sentry.captureException(error);
    return undefined;
  }
};

interface StoredDraft {
  readonly key: string | null | undefined;
  readonly html: string | undefined;
}

export interface UseEnrichedDraftOptions {
  readonly draftKey: string | null | undefined;
  readonly onRestore?: (html: string) => void;
}

export interface EnrichedDraft {
  readonly restoredHtml: string | undefined;
  readonly reportHtml: (html: string) => void;
  readonly clear: () => void;
  readonly clearIfUnchanged: (expected: string | undefined) => boolean;
}

export const useEnrichedDraft = ({
  draftKey,
  onRestore,
}: UseEnrichedDraftOptions): EnrichedDraft => {
  const [stored, setStored] = useState<StoredDraft>(() => ({
    key: draftKey,
    html: readStoredDraft(draftKey),
  }));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef<string | null>(null);
  const restoreRef = useRef(onRestore);
  restoreRef.current = onRestore;

  if (stored.key !== draftKey) setStored({ key: draftKey, html: readStoredDraft(draftKey) });

  useEffect(() => {
    if (!draftKey) return;

    const listener = (html: string) => restoreRef.current?.(html);
    const listeners = restoreListeners.get(draftKey) ?? new Set();
    listeners.add(listener);
    restoreListeners.set(draftKey, listeners);

    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) restoreListeners.delete(draftKey);
    };
  }, [draftKey]);

  useEffect(() => () => flushDraft({ draftKey, latestRef, timerRef }), [draftKey]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") flushDraft({ draftKey, latestRef, timerRef });
    });
    return () => listener.remove();
  }, [draftKey]);

  const reportHtml = (html: string) => {
    if (!draftKey) return;
    latestRef.current = html;
    pendingDrafts.set(draftKey, html);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(
      () => flushDraft({ draftKey, latestRef, timerRef }),
      DRAFT_WRITE_DEBOUNCE_MS,
    );
  };

  const clear = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    latestRef.current = null;
    if (!draftKey) return;
    pendingDrafts.delete(draftKey);
    try {
      Storage.removeItemSync(draftKey);
    } catch (error) {
      Sentry.captureException(error);
    }
  };

  const clearIfUnchanged = (expected: string | undefined) => {
    if (!draftKey) return false;
    try {
      const pending = latestRef.current;
      const persisted = Storage.getItemSync(draftKey) ?? undefined;
      if (pendingDrafts.has(draftKey) && pendingDrafts.get(draftKey) !== expected) return false;
      if (pending !== null && pending !== expected) return false;
      if (pending === null && persisted !== expected) return false;
      clear();
      return true;
    } catch (error) {
      Sentry.captureException(error);
      return false;
    }
  };

  return { clear, clearIfUnchanged, reportHtml, restoredHtml: stored.html };
};
