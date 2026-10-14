import { getContext, setContext } from "svelte";

const LIST_SETTLING_CONTEXT_KEY = "zero-virtual-list-settling";

export type ListSettling = () => boolean;

export const provideListSettling = (settling: ListSettling) =>
  setContext(LIST_SETTLING_CONTEXT_KEY, settling);

export const useListSettling = () =>
  getContext<ListSettling | undefined>(LIST_SETTLING_CONTEXT_KEY);
