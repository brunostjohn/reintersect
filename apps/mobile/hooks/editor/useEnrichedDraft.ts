import type { RefObject } from "react";
import * as Sentry from "@sentry/react-native";
import Storage from "expo-sqlite/kv-store";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

const DRAFT_WRITE_DEBOUNCE_MS = 400;
const pendingDrafts = new Map<string, string>();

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

export interface UseEnrichedDraftOptions {
  readonly draftKey: string | null | undefined;
}

export interface EnrichedDraft {
  readonly hydrated: boolean;
  readonly restoredHtml: string | undefined;
  readonly reportHtml: (html: string) => void;
  readonly clear: () => void;
  readonly clearIfUnchanged: (expected: string | undefined) => boolean;
}

export const useEnrichedDraft = ({ draftKey }: UseEnrichedDraftOptions): EnrichedDraft => {
  const [hydrated, setHydrated] = useState(!draftKey);
  const [restoredHtml, setRestoredHtml] = useState<string | undefined>(undefined);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef<string | null>(null);

  useEffect(() => {
    if (!draftKey) return;

    const read = { cancelled: false };
    Storage.getItem(draftKey)
      .then((stored) => {
        if (read.cancelled) return;
        setRestoredHtml(stored ?? undefined);
        setHydrated(true);
      })
      .catch(() => {
        if (!read.cancelled) setHydrated(true);
      });

    return () => {
      read.cancelled = true;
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

  return { clear, clearIfUnchanged, hydrated, reportHtml, restoredHtml };
};
