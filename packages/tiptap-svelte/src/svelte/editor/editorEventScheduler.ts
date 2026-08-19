export interface EditorEventScheduler {
  schedule: () => void;
  dispose: () => void;
}

/**
 * Defers presentation updates triggered by editor events until the current Svelte reconciliation
 * finishes. Disposal makes already-queued work inert because microtasks cannot be cancelled.
 */
export const createEditorEventScheduler = (update: () => void): EditorEventScheduler => {
  const state = {
    disposed: false,
    scheduled: false,
  };

  const schedule = () => {
    if (state.disposed || state.scheduled) return;

    state.scheduled = true;
    queueMicrotask(() => {
      state.scheduled = false;
      if (state.disposed) return;

      update();
    });
  };

  const dispose = () => {
    state.disposed = true;
  };

  return { dispose, schedule };
};
