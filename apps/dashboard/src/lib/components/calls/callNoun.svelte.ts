import { getContext, setContext } from "svelte";

export type CallNoun = "meeting" | "call";

const CALL_NOUN_KEY = Symbol("call-noun");

const defaultCallNoun = (): CallNoun => "call";

export const provideCallNoun = (noun: () => CallNoun) => setContext(CALL_NOUN_KEY, noun);

export const useCallNoun = () =>
  getContext<(() => CallNoun) | undefined>(CALL_NOUN_KEY) ?? defaultCallNoun;
