import { Schema } from "effect";
import * as SecureStore from "expo-secure-store";
import { createPreferenceStore, usePreference } from "@/lib/preferenceStore";

const PENDING_INVITE_KEY = "reintersect::onboarding::pending-invite";

const pendingInvites = createPreferenceStore({
  schema: Schema.parseJson(Schema.NullOr(Schema.String)),
  fallback: null,
});

export const savePendingInviteId = (inviteId: string) => {
  pendingInvites.write(PENDING_INVITE_KEY, inviteId);
};

export const clearPendingInviteId = () => {
  pendingInvites.write(PENDING_INVITE_KEY, null);
};

export const usePendingInviteId = () => usePreference(pendingInvites, PENDING_INVITE_KEY);

const PENDING_INVITE_CODE_KEY = "reintersect_pending_invite_code";

export const savePendingInviteCode = (code: string) =>
  SecureStore.setItem(PENDING_INVITE_CODE_KEY, code);

export const readPendingInviteCode = () => SecureStore.getItem(PENDING_INVITE_CODE_KEY) ?? "";

export const clearPendingInviteCode = () => SecureStore.deleteItemAsync(PENDING_INVITE_CODE_KEY);
