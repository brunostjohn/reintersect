import type { ChapterCoordinator, ChapterRegistration } from "./types";
import type { VisibilityEntry } from "./visibility";
import {
  MIN_ACTIVE_VISIBILITY,
  normalizedVisibility,
  READY_DWELL_MS,
  RESET_ABSENCE_MS,
  selectVisibleChapter,
  updateReadySince,
} from "./visibility";

interface RegisteredChapter extends ChapterRegistration, Omit<VisibilityEntry, "id"> {}

interface MeasurementOptions {
  entry: RegisteredChapter;
  visible: number;
  now: number;
}

interface MeasureOptions {
  entry: RegisteredChapter;
  intersectionHeight: number;
  targetHeight: number;
}

const VISIBILITY_THRESHOLDS = Array.from({ length: 21 }, (_, index) => index / 20);

export const createChapterCoordinator = () => {
  const chapters = new Map<string, RegisteredChapter>();
  const observed = new Map<Element, string>();
  const runtime = {
    current: null as string | null,
    timer: 0,
    disposed: false,
    documentSuspended: document.visibilityState !== "visible",
    panelSuspended: false,
  };

  const isSuspended = (entry: RegisteredChapter) =>
    runtime.documentSuspended || runtime.panelSuspended || entry.suspended;

  const markExpiredAbsences = (entries: readonly RegisteredChapter[], now: number) => {
    for (const entry of entries) {
      if (
        isSuspended(entry) ||
        entry.manualPaused ||
        entry.resetPending ||
        entry.zeroSince === null ||
        now - entry.zeroSince < RESET_ABSENCE_MS
      ) {
        continue;
      }

      chapters.set(entry.id, { ...entry, resetPending: true });
    }
  };

  const deadlinesFor = (entry: RegisteredChapter, now: number) => {
    const readyRemaining =
      entry.readySince === null ? [] : [entry.readySince + READY_DWELL_MS - now];
    const resetRemaining =
      entry.zeroSince === null || entry.resetPending || entry.suspended
        ? []
        : [entry.zeroSince + RESET_ABSENCE_MS - now];

    return [...readyRemaining, ...resetRemaining].filter((remaining) => remaining > 0);
  };

  const updateCurrent = (next: string | null) => {
    if (next === runtime.current) return;

    if (runtime.current) chapters.get(runtime.current)?.onActive(false);
    runtime.current = next;
    if (next) chapters.get(next)?.onActive(true);
  };
  const playbackVisible = () => document.visibilityState === "visible" && !runtime.panelSuspended;

  const reconcile = () => {
    window.clearTimeout(runtime.timer);
    runtime.timer = 0;
    if (runtime.disposed) return;

    const now = performance.now();
    const entries = [...chapters.values()];
    markExpiredAbsences(entries, now);
    const currentEntries = [...chapters.values()];
    const next = selectVisibleChapter({
      entries: currentEntries,
      current: runtime.current,
      now,
      documentVisible: playbackVisible() && !runtime.documentSuspended,
    });

    updateCurrent(next);
    if (!playbackVisible()) return;

    const deadlines = currentEntries.flatMap((entry) => deadlinesFor(entry, now));
    if (deadlines.length) runtime.timer = window.setTimeout(reconcile, Math.min(...deadlines));
  };
  const hasExpiredAbsence = (entry: RegisteredChapter, now: number) =>
    entry.resetPending || (entry.zeroSince !== null && now - entry.zeroSince >= RESET_ABSENCE_MS);
  const shouldReset = ({ entry, visible, now }: MeasurementOptions) =>
    !entry.manualPaused && visible > 0 && hasExpiredAbsence(entry, now);
  const retainsReplayIntent = ({ entry, visible }: MeasurementOptions) =>
    entry.replayIntent && visible >= MIN_ACTIVE_VISIBILITY;
  const applyMeasurement = ({ entry, visible, now }: MeasurementOptions) => {
    const next = { ...entry, visible, replayIntent: retainsReplayIntent({ entry, visible, now }) };
    const reset = shouldReset({ entry, visible, now });
    if (reset) {
      const resetEntry = {
        ...next,
        completed: false,
        readySince: null,
        zeroSince: null,
        resetPending: false,
      };
      return {
        entry: {
          ...resetEntry,
          readySince: isSuspended(entry) ? null : updateReadySince(resetEntry, now),
        },
        reset: true,
      };
    }

    if (isSuspended(entry) || entry.manualPaused) {
      return {
        entry: {
          ...next,
          readySince: null,
          zeroSince: visible <= 0 ? (entry.zeroSince ?? now) : null,
        },
        reset: false,
      };
    }
    if (visible <= 0) {
      return {
        entry: { ...next, readySince: null, zeroSince: entry.zeroSince ?? now },
        reset: false,
      };
    }

    return {
      entry: { ...next, readySince: updateReadySince(next, now), zeroSince: null },
      reset: false,
    };
  };
  const measure = ({ entry, intersectionHeight, targetHeight }: MeasureOptions) => {
    const now = performance.now();
    const visible = normalizedVisibility({
      intersectionHeight,
      targetHeight,
    });
    const measured = applyMeasurement({ entry, visible, now });
    chapters.set(entry.id, measured.entry);
    if (measured.reset) entry.onReset?.();
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = observed.get(entry.target);
        const chapter = id === undefined ? undefined : chapters.get(id);
        if (chapter)
          measure({
            entry: chapter,
            intersectionHeight: entry.intersectionRect.height,
            targetHeight: entry.boundingClientRect.height,
          });
      }
      reconcile();
    },
    { threshold: VISIBILITY_THRESHOLDS },
  );
  const refresh = () => {
    runtime.documentSuspended = document.visibilityState !== "visible";
    for (const chapter of chapters.values()) {
      const bounds = chapter.element.getBoundingClientRect();
      const intersection = Math.max(
        0,
        Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0),
      );
      measure({ entry: chapter, intersectionHeight: intersection, targetHeight: bounds.height });
    }
    reconcile();
  };
  const sizes = new ResizeObserver(refresh);
  window.addEventListener("resize", refresh);
  document.addEventListener("visibilitychange", refresh);

  const coordinator: ChapterCoordinator = {
    register: (registration) => {
      chapters.set(registration.id, {
        ...registration,
        visible: 0,
        readySince: null,
        manualPaused: false,
        completed: false,
        suspended: false,
        zeroSince: null,
        resetPending: false,
        replayIntent: false,
      });
      observed.set(registration.element, registration.id);
      observer.observe(registration.element);
      sizes.observe(registration.element);

      return () => {
        observed.delete(registration.element);
        observer.unobserve(registration.element);
        sizes.unobserve(registration.element);
        registration.onActive(false);
        chapters.delete(registration.id);
        reconcile();
      };
    },
    update: (id, state) => {
      const chapter = chapters.get(id);
      if (!chapter) return;

      const next = { ...chapter, ...state };
      const now = performance.now();
      next.replayIntent = chapter.replayIntent && !next.completed;
      if (
        next.manualPaused ||
        next.suspended ||
        runtime.documentSuspended ||
        runtime.panelSuspended
      ) {
        next.readySince = null;
        next.zeroSince = next.visible <= 0 ? next.zeroSince : null;
      } else {
        next.readySince = updateReadySince(next, now);
      }
      chapters.set(id, next);
      reconcile();
    },
    replay: (id) => {
      const chapter = chapters.get(id);
      if (!chapter) return;

      chapters.set(id, {
        ...chapter,
        completed: false,
        resetPending: false,
        zeroSince: null,
        replayIntent: true,
        readySince: performance.now(),
      });
      reconcile();
    },
    setSuspended: (suspended) => {
      runtime.panelSuspended = suspended;
      refresh();
    },
  };

  return {
    ...coordinator,
    destroy: () => {
      runtime.disposed = true;
      window.clearTimeout(runtime.timer);
      observer.disconnect();
      sizes.disconnect();
      window.removeEventListener("resize", refresh);
      document.removeEventListener("visibilitychange", refresh);
      for (const chapter of chapters.values()) chapter.onActive(false);
      chapters.clear();
    },
  };
};
