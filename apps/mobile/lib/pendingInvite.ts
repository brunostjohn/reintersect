import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";

const PENDING_INVITE_KEY = "reintersect_pending_invite";

const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const savePendingInviteId = (inviteId: string) => {
  SecureStore.setItem(PENDING_INVITE_KEY, inviteId);
  notify();
};

export const readPendingInviteId = () => SecureStore.getItem(PENDING_INVITE_KEY);

export const clearPendingInviteId = async () => {
  await SecureStore.deleteItemAsync(PENDING_INVITE_KEY);
  notify();
};

export const usePendingInviteId = () => useSyncExternalStore(subscribe, readPendingInviteId);

const PENDING_INVITE_CODE_KEY = "reintersect_pending_invite_code";

export const savePendingInviteCode = (code: string) =>
  SecureStore.setItem(PENDING_INVITE_CODE_KEY, code);

export const readPendingInviteCode = () => SecureStore.getItem(PENDING_INVITE_CODE_KEY) ?? "";

export const clearPendingInviteCode = () => SecureStore.deleteItemAsync(PENDING_INVITE_CODE_KEY);
