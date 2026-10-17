import { Array, Predicate } from "effect";

export const MENU_RELEASE_LIFT_MS = 200;
export const MENU_RELEASE_COMMIT_WAIT_MS = 120;
export const MENU_CLOSE_TIMEOUT_MS = 1500;

interface MenuTouch {
  readonly startedAt: number;
  readonly endedAt: number | null;
  readonly opens: number;
}

interface GuardState {
  opens: number;
  releasing: boolean;
  touch: MenuTouch | null;
}

const openMenus = new Set<string>();
const openDropdowns = new Set<string>();
const afterClose = new Set<() => void>();
const state: GuardState = {
  opens: 0,
  releasing: false,
  touch: null,
};

const menuShowing = () => openMenus.size + openDropdowns.size > 0;

const flushAfterClose = () => {
  if (menuShowing()) return;

  const tasks = Array.fromIterable(afterClose);
  afterClose.clear();
  for (const task of tasks) task();
};

export const markMenuOpen = (owner: string) => {
  openMenus.add(owner);
  state.opens += 1;
};

export const markMenuClosed = (owner: string) => {
  if (openMenus.delete(owner)) flushAfterClose();
};

export const markDropdownOpen = (owner: string) => {
  openDropdowns.add(owner);
};

export const markDropdownClosed = (owner: string) => {
  if (openDropdowns.delete(owner)) flushAfterClose();
};

export const afterMenusClose = (task: () => void) => {
  if (menuShowing()) {
    afterClose.add(task);
    setTimeout(() => {
      if (afterClose.delete(task)) task();
    }, MENU_CLOSE_TIMEOUT_MS);
    return;
  }

  task();
};

export const whenMenusClose = (action: () => void) => () => {
  afterMenusClose(action);
};

export const menuTouchStarted = (timestamp: number) => {
  state.touch = { startedAt: timestamp, endedAt: null, opens: state.opens };
};

export const menuTouchEnded = (timestamp: number) => {
  const { touch } = state;
  if (touch === null || touch.endedAt !== null) return;

  state.touch = { ...touch, endedAt: timestamp };
  state.releasing = true;
  queueMicrotask(() => {
    state.releasing = false;
  });
};

export const menuTouchCancelled = () => {
  state.touch = null;
};

const menuOpenedDuring = (touch: MenuTouch) => openMenus.size > 0 || state.opens !== touch.opens;

const persistEvent = (value: unknown) => {
  if (Predicate.hasProperty(value, "persist") && Predicate.isFunction(value.persist)) {
    value.persist();
  }
};

interface SettleReleaseOptions {
  readonly startedAt: number;
  readonly run: () => void;
}

const settleRelease = ({ startedAt, run }: SettleReleaseOptions) => {
  const { touch } = state;

  if (touch === null || touch.startedAt !== startedAt || touch.endedAt === null) {
    run();
    return;
  }
  if (menuOpenedDuring(touch)) return;
  if (touch.endedAt - touch.startedAt < MENU_RELEASE_LIFT_MS) {
    run();
    return;
  }

  setTimeout(() => {
    if (!menuOpenedDuring(touch)) run();
  }, MENU_RELEASE_COMMIT_WAIT_MS);
};

export const guardMenuPress =
  <Args extends ReadonlyArray<unknown>>(onPress: (...args: Args) => void) =>
  (...args: Args) => {
    if (openMenus.size > 0) return;

    const { touch } = state;

    if (touch === null || (touch.endedAt !== null && !state.releasing)) {
      onPress(...args);
      return;
    }

    args.forEach(persistEvent);
    queueMicrotask(() =>
      settleRelease({ startedAt: touch.startedAt, run: () => onPress(...args) }),
    );
  };
