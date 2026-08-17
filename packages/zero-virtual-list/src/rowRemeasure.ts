import { getContext, setContext } from "svelte";

const ROW_REMEASURE_CONTEXT_KEY = "zero-virtual-row-remeasure";

export type RowRemeasure = (element: HTMLElement) => void;

export const provideRowRemeasure = (remeasure: RowRemeasure) =>
  setContext(ROW_REMEASURE_CONTEXT_KEY, remeasure);

export const useRowRemeasure = () =>
  getContext<RowRemeasure | undefined>(ROW_REMEASURE_CONTEXT_KEY);
