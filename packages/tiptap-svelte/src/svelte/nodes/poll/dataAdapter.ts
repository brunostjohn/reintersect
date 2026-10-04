import type { PollActionsAdapter, PollDataAdapter } from "./types";
import { getContext, setContext } from "svelte";

const POLL_DATA_ADAPTER_KEY: unique symbol = Symbol.for("@reintersect/tiptap/poll-data-adapter");

const POLL_ACTIONS_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/poll-actions-adapter",
);

export const setPollDataAdapter = (adapter: PollDataAdapter) =>
  setContext(POLL_DATA_ADAPTER_KEY, adapter);

export const usePollDataAdapter = () =>
  getContext<PollDataAdapter | undefined>(POLL_DATA_ADAPTER_KEY);

export const setPollActionsAdapter = (adapter: PollActionsAdapter) =>
  setContext(POLL_ACTIONS_ADAPTER_KEY, adapter);

export const usePollActionsAdapter = () =>
  getContext<PollActionsAdapter | undefined>(POLL_ACTIONS_ADAPTER_KEY);
