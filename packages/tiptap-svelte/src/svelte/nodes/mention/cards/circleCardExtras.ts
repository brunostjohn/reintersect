import type { CircleCardExtras } from "#svelte/nodes/mention/types.ts";
import { getContext, hasContext, setContext } from "svelte";

const CIRCLE_CARD_EXTRAS_KEY = Symbol("circle-card-extras");

export const setCircleCardExtras = (extras: CircleCardExtras) =>
  setContext(CIRCLE_CARD_EXTRAS_KEY, extras);

export const useCircleCardExtras = () =>
  hasContext(CIRCLE_CARD_EXTRAS_KEY)
    ? getContext<CircleCardExtras>(CIRCLE_CARD_EXTRAS_KEY)
    : undefined;
