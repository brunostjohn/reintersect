export const DRAWER_FOCUS_CONTEXT_KEY = Symbol("drawer-focus");

export interface DrawerFocusContext {
  readonly restoringEditor: boolean;
  readonly restoringKeyboard: boolean;
}
