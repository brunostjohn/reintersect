import { Array } from "effect";

const UPGRADES_PER_FRAME = 8;
const MIN_UPGRADES_PER_FRAME = 3;
const UPGRADE_FRAME_BUDGET_MS = 4;

export interface RowUpgradeTicket {
  readonly subscribe: (listener: () => void) => () => void;
  readonly granted: () => boolean;
  readonly grant: () => void;
}

export interface RowUpgradeScheduler {
  readonly frame: (run: () => void) => number;
  readonly cancelFrame: (handle: number) => void;
  readonly afterFlush: (run: () => void) => void;
  readonly now: () => number;
}

export interface RowUpgradeQueue {
  readonly request: (ticket: RowUpgradeTicket) => () => void;
  readonly setReady: (ready: boolean) => void;
  readonly dispose: () => void;
}

interface NextGrantOptions {
  readonly grant: number;
  readonly spentMs: number;
  readonly remaining: number;
}

interface QueueState {
  ready: boolean;
  frame: number | null;
  grant: number;
}

export const nextUpgradeGrant = ({ grant, spentMs, remaining }: NextGrantOptions) => {
  if (remaining === 0) return MIN_UPGRADES_PER_FRAME;
  if (spentMs > UPGRADE_FRAME_BUDGET_MS) {
    return Math.max(MIN_UPGRADES_PER_FRAME, Math.floor(grant / 2));
  }

  return Math.min(UPGRADES_PER_FRAME, grant * 2);
};

export const createRowUpgradeTicket = (granted: boolean): RowUpgradeTicket => {
  const state = { granted };
  const listeners = new Set<() => void>();

  return {
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    granted: () => state.granted,
    grant: () => {
      if (state.granted) return;

      state.granted = true;
      for (const listener of listeners) listener();
    },
  };
};

export const createRowUpgradeQueue = (scheduler: RowUpgradeScheduler): RowUpgradeQueue => {
  const waiting = new Set<RowUpgradeTicket>();
  const state: QueueState = { ready: false, frame: null, grant: MIN_UPGRADES_PER_FRAME };

  const schedule = () => {
    if (state.frame !== null || !state.ready || waiting.size === 0) return;

    state.frame = scheduler.frame(drain);
  };

  const drain = () => {
    state.frame = null;
    if (!state.ready) return;

    const started = scheduler.now();
    const pending = Array.filter(Array.fromIterable(waiting), (ticket) => !ticket.granted());

    waiting.clear();
    for (const ticket of Array.drop(pending, state.grant)) waiting.add(ticket);
    for (const ticket of Array.take(pending, state.grant)) ticket.grant();

    scheduler.afterFlush(() => {
      state.grant = nextUpgradeGrant({
        grant: state.grant,
        spentMs: scheduler.now() - started,
        remaining: waiting.size,
      });
      schedule();
    });
  };

  return {
    request: (ticket) => {
      waiting.add(ticket);
      schedule();

      return () => {
        waiting.delete(ticket);
      };
    },
    setReady: (ready) => {
      state.ready = ready;
      schedule();
    },
    dispose: () => {
      if (state.frame !== null) scheduler.cancelFrame(state.frame);

      state.frame = null;
      state.ready = false;
      waiting.clear();
    },
  };
};
