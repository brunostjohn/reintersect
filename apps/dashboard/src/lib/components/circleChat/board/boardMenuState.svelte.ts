import type { BoardItem } from "./boardColumns";
import { getContext, setContext } from "svelte";
import { ListRowMenu } from "$lib/components/circleChat/listRowMenu.svelte";

const BOARD_LIST_MENU_KEY = Symbol("board-list-menu");

export const provideBoardListMenu = () =>
  setContext(
    BOARD_LIST_MENU_KEY,
    new ListRowMenu<BoardItem>({ rowAttribute: "data-board-card", blocked: () => false }),
  );

export const useBoardListMenu = () => getContext<ListRowMenu<BoardItem>>(BOARD_LIST_MENU_KEY);
