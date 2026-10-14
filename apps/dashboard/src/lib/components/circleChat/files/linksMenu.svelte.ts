import type { LinkItem } from "./linksModel";
import { getContext, setContext } from "svelte";
import { ListRowMenu } from "$lib/components/circleChat/listRowMenu.svelte";

const LINKS_LIST_MENU_KEY = Symbol("links-list-menu");

export const provideLinksListMenu = () =>
  setContext(
    LINKS_LIST_MENU_KEY,
    new ListRowMenu<LinkItem>({ rowAttribute: "data-link-row", blocked: () => false }),
  );

export const useLinksListMenu = () => getContext<ListRowMenu<LinkItem>>(LINKS_LIST_MENU_KEY);
