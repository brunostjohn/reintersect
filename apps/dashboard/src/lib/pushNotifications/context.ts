import { getContext, setContext } from "svelte";
import { PushNotificationsStore } from "$lib/pushNotifications/store.svelte";

export const PUSH_NOTIFICATIONS_CTX_KEY = Symbol.for("reintersect.pushNotifications");

export const setPushNotificationsContext = () => {
  const store = new PushNotificationsStore();
  setContext(PUSH_NOTIFICATIONS_CTX_KEY, store);
  return store;
};

export const usePushNotifications = () =>
  getContext<PushNotificationsStore>(PUSH_NOTIFICATIONS_CTX_KEY);
