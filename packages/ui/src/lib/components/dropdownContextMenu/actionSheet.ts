import type { ActionSheetRadioState, ActionSheetState, MenuOpenState } from "./types";
import { getContext, setContext } from "svelte";

const MENU_OPEN_STATE = Symbol("menuOpenState");
const ACTION_SHEET = Symbol("actionSheet");

export const setMenuOpenState = (state: MenuOpenState) => setContext(MENU_OPEN_STATE, state);

export const useMenuOpenState = () => getContext<MenuOpenState>(MENU_OPEN_STATE);

export const setActionSheet = (state: ActionSheetState) => setContext(ACTION_SHEET, state);

export const useActionSheet = () => getContext<ActionSheetState | undefined>(ACTION_SHEET);

const ACTION_SHEET_RADIO = Symbol("actionSheetRadio");

export const setActionSheetRadio = (state: ActionSheetRadioState) =>
  setContext(ACTION_SHEET_RADIO, state);

export const useActionSheetRadio = () => getContext<ActionSheetRadioState>(ACTION_SHEET_RADIO);

const ACTION_SHEET_SUB_TITLE = Symbol("actionSheetSubTitle");

export const setActionSheetSubTitle = (title: () => string) =>
  setContext(ACTION_SHEET_SUB_TITLE, title);

export const useActionSheetSubTitle = () => getContext<() => string>(ACTION_SHEET_SUB_TITLE);
