import type { NamedPeopleSignal } from "./types";
import { getContext, setContext } from "svelte";
import { ListRowMenu } from "$lib/components/circleChat/listRowMenu.svelte";

const PEOPLE_LIST_MENU_KEY = Symbol("people-list-menu");

export interface PersonMenuRow {
  readonly signal: NamedPeopleSignal;
}

export const providePeopleListMenu = () =>
  setContext(
    PEOPLE_LIST_MENU_KEY,
    new ListRowMenu<PersonMenuRow>({ rowAttribute: "data-person-row", blocked: () => false }),
  );

export const usePeopleListMenu = () => getContext<ListRowMenu<PersonMenuRow>>(PEOPLE_LIST_MENU_KEY);
