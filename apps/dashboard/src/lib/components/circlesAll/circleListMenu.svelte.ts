import type { CirclesAllSignal } from "./types";
import { getContext, setContext } from "svelte";
import { ListRowMenu } from "$lib/components/circleChat/listRowMenu.svelte";

const CIRCLE_LIST_MENU_KEY = Symbol("circle-list-menu");

export interface CircleMenuRow {
  readonly signal: CirclesAllSignal;
}

export const provideCircleListMenu = () =>
  setContext(
    CIRCLE_LIST_MENU_KEY,
    new ListRowMenu<CircleMenuRow>({ rowAttribute: "data-circle-row", blocked: () => false }),
  );

export const useCircleListMenu = () => getContext<ListRowMenu<CircleMenuRow>>(CIRCLE_LIST_MENU_KEY);
