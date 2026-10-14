import { getContext, setContext } from "svelte";

export type FacehashDetail = "full" | "light";

const FACEHASH_DETAIL_KEY: unique symbol = Symbol.for("@reintersect/facehash/detail");

export const provideFacehashDetail = (detail: FacehashDetail) =>
  setContext(FACEHASH_DETAIL_KEY, detail);

export const useFacehashDetail = () =>
  getContext<FacehashDetail | undefined>(FACEHASH_DETAIL_KEY) ?? "full";
