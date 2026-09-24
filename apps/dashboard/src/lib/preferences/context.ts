import { SEND_BEHAVIOR_CONTEXT_KEY, type SendBehaviorContext } from "@reintersect/tiptap-svelte";
import { getContext, setContext } from "svelte";
import { SendKeyPreferencesStore } from "$lib/preferences/sendKeys.svelte";

export const SEND_KEY_PREFERENCES_CTX_KEY = "reintersect:sendKeyPreferences";

export const setSendKeyPreferencesContext = (userId: string) => {
  const store = new SendKeyPreferencesStore(userId);
  setContext(SEND_KEY_PREFERENCES_CTX_KEY, store);
  setContext(SEND_BEHAVIOR_CONTEXT_KEY, {
    sendsOnEnter: (surface) => store.sendsOnEnter(surface),
  } satisfies SendBehaviorContext);

  return store;
};

export const useSendKeyPreferences = () =>
  getContext<SendKeyPreferencesStore>(SEND_KEY_PREFERENCES_CTX_KEY);
