export const MARK_READ_DEBOUNCE_MS = 300;
export const MARK_READ_STARTUP_MS = 1000;

interface MarkReadGateOptions {
  readonly appActive: boolean;
  readonly atEnd: boolean;
  readonly sinceMount: number;
  readonly entryId: string;
  readonly readEntryId: string | null;
}

export const markReadDecision = ({
  appActive,
  atEnd,
  sinceMount,
  entryId,
  readEntryId,
}: MarkReadGateOptions) => {
  if (readEntryId !== null && entryId <= readEntryId) return "drop";
  if (!appActive || sinceMount < MARK_READ_STARTUP_MS) return "wait";

  return atEnd ? "mark" : "drop";
};

export interface MarkReadSchedulerOptions {
  readonly now: () => number;
  readonly appActive: () => boolean;
  readonly atEnd: () => boolean;
  readonly readEntryId: () => string | null;
  readonly mark: (entryId: string) => void;
}

interface MarkReadState {
  pending: string | null;
  timer: ReturnType<typeof setTimeout> | null;
}

export const createMarkReadScheduler = ({
  now,
  appActive,
  atEnd,
  readEntryId,
  mark,
}: MarkReadSchedulerOptions) => {
  const startedAt = now();
  const state: MarkReadState = { pending: null, timer: null };

  const attempt = () => {
    state.timer = null;
    const entryId = state.pending;
    if (entryId === null) return;

    const decision = markReadDecision({
      appActive: appActive(),
      atEnd: atEnd(),
      sinceMount: now() - startedAt,
      entryId,
      readEntryId: readEntryId(),
    });
    if (decision === "wait") return;

    state.pending = null;
    if (decision === "mark") mark(entryId);
  };

  const schedule = () => {
    if (state.timer !== null) clearTimeout(state.timer);

    const startupLeft = MARK_READ_STARTUP_MS - (now() - startedAt);
    state.timer = setTimeout(attempt, Math.max(MARK_READ_DEBOUNCE_MS, startupLeft));
  };

  return {
    reached: (entryId: string) => {
      state.pending = entryId;
      schedule();
    },
    wake: () => {
      if (state.pending !== null) schedule();
    },
    flush: () => {
      if (state.timer === null) return;

      clearTimeout(state.timer);
      attempt();
    },
  };
};
