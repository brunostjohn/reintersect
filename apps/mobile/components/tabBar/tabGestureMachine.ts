export const MENU_OPEN_LINE = 4;
export const MENU_OPEN_TRAVEL = 12;
export const MENU_CLOSE_LINE = 24;
export const MENU_CLOSE_TRAVEL = 20;
export const MENU_SLIDE_LINE = 16;
export const MENU_SLIDE_TRAVEL = 16;
export const FLICK_OPEN_TRAVEL = 24;
export const FLICK_OPEN_VELOCITY = 500;
export const FLICK_CLOSE_VELOCITY = 600;

export type TabGestureMode = "slots" | "menu";

export interface TabGestureState {
  readonly mode: TabGestureMode;
  readonly extremeY: number;
  readonly anchorX: number;
}

export interface TabGesturePoint {
  readonly x: number;
  readonly y: number;
}

export type TabRelease =
  | { readonly type: "tab"; readonly index: number }
  | { readonly type: "row"; readonly index: number }
  | { readonly type: "open" }
  | { readonly type: "close" }
  | { readonly type: "stay" };

export interface StartTabGestureOptions extends TabGesturePoint {
  readonly open: boolean;
}

export const startTabGesture = ({ x, y, open }: StartTabGestureOptions) => {
  "worklet";
  if (open) return { mode: "menu", extremeY: y, anchorX: x } satisfies TabGestureState;

  return { mode: "slots", extremeY: y, anchorX: x } satisfies TabGestureState;
};

export const stepTabGesture = (state: TabGestureState, { x, y }: TabGesturePoint) => {
  "worklet";
  if (state.mode === "slots") {
    const lowest = Math.max(state.extremeY, y);
    const openLine = Math.min(MENU_OPEN_LINE, lowest - MENU_OPEN_TRAVEL);
    if (y <= openLine) return { mode: "menu", extremeY: y, anchorX: x } satisfies TabGestureState;
    return { mode: "slots", extremeY: lowest, anchorX: state.anchorX } satisfies TabGestureState;
  }
  const highest = Math.min(state.extremeY, y);
  const closeLine = Math.max(MENU_CLOSE_LINE, highest + MENU_CLOSE_TRAVEL);
  const slid = y >= MENU_SLIDE_LINE && Math.abs(x - state.anchorX) >= MENU_SLIDE_TRAVEL;
  if (y >= closeLine || slid) {
    return { mode: "slots", extremeY: y, anchorX: x } satisfies TabGestureState;
  }

  return { mode: "menu", extremeY: highest, anchorX: state.anchorX } satisfies TabGestureState;
};

export interface TabReleaseOptions {
  readonly mode: TabGestureMode;
  readonly slot: number;
  readonly row: number;
  readonly landable: ReadonlyArray<boolean>;
  readonly currentSlot: number;
  readonly startedOpen: boolean;
  readonly travelY: number;
  readonly velocityY: number;
}

export const releaseTabGesture = ({
  mode,
  slot,
  row,
  landable,
  currentSlot,
  startedOpen,
  travelY,
  velocityY,
}: TabReleaseOptions) => {
  "worklet";
  if (mode === "menu") {
    if (row >= 0) return { type: "row", index: row } satisfies TabRelease;
    if (velocityY > FLICK_CLOSE_VELOCITY || !startedOpen) {
      return { type: "close" } satisfies TabRelease;
    }
    return { type: "stay" } satisfies TabRelease;
  }
  if (velocityY < -FLICK_OPEN_VELOCITY && travelY <= -FLICK_OPEN_TRAVEL) {
    return { type: "open" } satisfies TabRelease;
  }
  if (landable[slot] === true && slot !== currentSlot) {
    return { type: "tab", index: slot } satisfies TabRelease;
  }
  if (startedOpen) return { type: "close" } satisfies TabRelease;

  return { type: "stay" } satisfies TabRelease;
};
