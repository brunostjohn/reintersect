import {
  SEND_BEHAVIOR_CONTEXT_KEY,
  type SendBehaviorContext,
  type SendSurface,
} from "@reintersect/tiptap/svelte";
import { getContext, setContext } from "svelte";
import { SendKeyPreferencesStore } from "$lib/preferences/sendKeys.svelte";

export const SEND_KEY_PREFERENCES_CTX_KEY = Symbol("sendKeyPreferences");

const sendsOnEnter = (store: SendKeyPreferencesStore, surface: SendSurface) =>
  surface === "messages" ? store.messagesSendOnEnter : store.repliesSendOnEnter;

export const setSendKeyPreferencesContext = (userId: string) => {
  const store = new SendKeyPreferencesStore(userId);
  setContext(SEND_KEY_PREFERENCES_CTX_KEY, store);
  setContext(SEND_BEHAVIOR_CONTEXT_KEY, {
    sendsOnEnter: (surface) => sendsOnEnter(store, surface),
  } satisfies SendBehaviorContext);

  return store;
};

export const useSendKeyPreferences = () =>
  getContext<SendKeyPreferencesStore>(SEND_KEY_PREFERENCES_CTX_KEY);
