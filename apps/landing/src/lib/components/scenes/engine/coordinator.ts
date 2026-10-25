import type { SceneCoordinator, SceneId, SceneRegistration } from "$lib/components/scenes/types";
import type { VisibilityEntry } from "./visibility";
import {
  normalizedVisibility,
  READY_DWELL_MS,
  RESET_ABSENCE_MS,
  selectVisibleScene,
  updateReadySince,
  visibilityFloor,
} from "./visibility";

interface RegisteredScene extends SceneRegistration, Omit<VisibilityEntry, "id"> {}

interface MeasurementOptions {
  entry: RegisteredScene;
  visible: number;
  now: number;
}

interface MeasureOptions {
  entry: RegisteredScene;
  intersectionHeight: number;
  targetHeight: number;
}

const VISIBILITY_THRESHOLDS = Array.from({ length: 21 }, (_, index) => index / 20);

export const createSceneCoordinator = () => {
  const scenes = new Map<SceneId, RegisteredScene>();
  const observed = new Map<Element, SceneId>();
  const runtime = {
    current: null as SceneId | null,
    timer: 0,
    disposed: false,
    documentSuspended: document.visibilityState !== "visible",
    panelSuspended: false,
  };

  const isSuspended = (entry: RegisteredScene) =>
    runtime.documentSuspended || runtime.panelSuspended || entry.suspended;

  const markExpiredAbsences = (entries: readonly RegisteredScene[], now: number) => {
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

      scenes.set(entry.id, { ...entry, resetPending: true });
      entry.onReset?.();
    }
  };

  const deadlinesFor = (entry: RegisteredScene, now: number) => {
    const readyRemaining =
      entry.readySince === null ? [] : [entry.readySince + READY_DWELL_MS - now];
    const resetRemaining =
      entry.zeroSince === null || entry.resetPending || entry.suspended
        ? []
        : [entry.zeroSince + RESET_ABSENCE_MS - now];

    return [...readyRemaining, ...resetRemaining].filter((remaining) => remaining > 0);
  };

  const updateCurrent = (next: SceneId | null) => {
    if (next === runtime.current) return;

    if (runtime.current) scenes.get(runtime.current)?.onActive(false);
    runtime.current = next;
    if (next) scenes.get(next)?.onActive(true);
  };
  const playbackVisible = () => document.visibilityState === "visible" && !runtime.panelSuspended;

  const reconcile = () => {
    window.clearTimeout(runtime.timer);
    runtime.timer = 0;
    if (runtime.disposed) return;

    const now = performance.now();
    markExpiredAbsences([...scenes.values()], now);
    const entries = [...scenes.values()];
    const next = selectVisibleScene({
      entries,
      current: runtime.current,
      now,
      documentVisible: playbackVisible() && !runtime.documentSuspended,
    });

    updateCurrent(next);
    if (!playbackVisible()) return;

    const deadlines = entries.flatMap((entry) => deadlinesFor(entry, now));
    if (deadlines.length) runtime.timer = window.setTimeout(reconcile, Math.min(...deadlines));
  };
  const hasExpiredAbsence = (entry: RegisteredScene, now: number) =>
    entry.resetPending || (entry.zeroSince !== null && now - entry.zeroSince >= RESET_ABSENCE_MS);
  const shouldReset = ({ entry, visible, now }: MeasurementOptions) =>
    !entry.manualPaused && visible > 0 && hasExpiredAbsence(entry, now);
  const retainsReplayIntent = ({ entry, visible }: MeasurementOptions) =>
    entry.replayIntent && visible >= visibilityFloor(entry);
  const applyMeasurement = ({ entry, visible, now }: MeasurementOptions) => {
    const next = { ...entry, visible, replayIntent: retainsReplayIntent({ entry, visible, now }) };
    if (shouldReset({ entry, visible, now })) {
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
    const visible = normalizedVisibility({ intersectionHeight, targetHeight });
    const measured = applyMeasurement({ entry, visible, now });
    scenes.set(entry.id, measured.entry);
    if (measured.reset && !entry.resetPending) entry.onReset?.();
  };
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = observed.get(entry.target);
        const scene = id === undefined ? undefined : scenes.get(id);
        if (scene)
          measure({
            entry: scene,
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
    for (const scene of scenes.values()) {
      const bounds = scene.element.getBoundingClientRect();
      const intersection = Math.max(
        0,
        Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0),
      );
      measure({ entry: scene, intersectionHeight: intersection, targetHeight: bounds.height });
    }
    reconcile();
  };
  const sizes = new ResizeObserver(refresh);
  window.addEventListener("resize", refresh);
  document.addEventListener("visibilitychange", refresh);

  const coordinator: SceneCoordinator = {
    register: (registration) => {
      scenes.set(registration.id, {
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
        scenes.delete(registration.id);
        reconcile();
      };
    },
    update: (id, state) => {
      const scene = scenes.get(id);
      if (!scene) return;

      const next = { ...scene, ...state };
      const now = performance.now();
      next.replayIntent = scene.replayIntent && !next.completed;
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
      scenes.set(id, next);
      reconcile();
    },
    replay: (id) => {
      const scene = scenes.get(id);
      if (!scene) return;

      scenes.set(id, {
        ...scene,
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
      for (const scene of scenes.values()) scene.onActive(false);
      scenes.clear();
    },
  };
};
