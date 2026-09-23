import type { ActionSearchResult, MemberSearchResult } from "$lib/search/types";
import House from "@lucide/svelte/icons/house";
import { askRow } from "$lib/search/state.svelte";
import { resultKey } from "$lib/search/types";

export const memberResult = (
  id: string,
  overrides: Partial<MemberSearchResult> = {},
): MemberSearchResult => ({
  key: resultKey("member", id),
  kind: "member",
  id,
  title: `Member ${id}`,
  context: "",
  subtitle: null,
  ...overrides,
});

export const actionResult = (
  id: string,
  title: string,
  overrides: Partial<ActionSearchResult> = {},
): ActionSearchResult => ({
  key: resultKey("action", id),
  kind: "action",
  id,
  title,
  context: "Page",
  path: title.split(" → "),
  icon: House,
  aliases: [],
  run: () => undefined,
  ...overrides,
});

export const ASK_RESULT = askRow("Ask the agent");
