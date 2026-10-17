import { getContext, setContext } from "svelte";

export interface AppMentionApp {
  readonly name: string;
  readonly iconUrl?: string;
  readonly iconSrcset?: string;
}

export interface AppMentionAdapter {
  readonly appOf: (installId: string) => AppMentionApp | undefined;
}

const APP_MENTION_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/app-mention-adapter",
);

export const setAppMentionAdapter = (adapter: AppMentionAdapter) =>
  setContext(APP_MENTION_ADAPTER_KEY, adapter);

export const useAppMentionAdapter = () =>
  getContext<AppMentionAdapter | undefined>(APP_MENTION_ADAPTER_KEY);
