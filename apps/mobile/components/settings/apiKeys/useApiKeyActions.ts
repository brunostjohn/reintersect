import type { ApiKeyAction, ApiKeyRowData } from "./types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { auth } from "@/lib/auth";
import { confirmDestructive } from "@/lib/confirm";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

const ACTION_COPY = {
  revoke: {
    title: () => m.settings_user_api_keys_revoke_title(),
    description: (name: string) => m.settings_user_api_keys_revoke_description({ name }),
    confirm: () => m.settings_user_api_keys_revoke_key(),
  },
  delete: {
    title: () => m.settings_user_api_keys_delete_title(),
    description: (name: string) => m.settings_user_api_keys_delete_description({ name }),
    confirm: () => m.settings_user_api_keys_delete_key(),
  },
} satisfies Record<ApiKeyAction, Record<string, unknown>>;

const settledFeedback = (ok: boolean, failure: string) => {
  if (ok) haptics.success();
  else showToast({ kind: "error", title: failure });
};

const revokeApiKey = (keyId: string) =>
  auth.apiKey.update({ keyId, enabled: false }).then(
    (result) => !result.error,
    (error: unknown) => {
      captureException(error);

      return false;
    },
  );

export const useApiKeyActions = () => {
  const z = useZero();

  const revoke = (keyId: string) =>
    void revokeApiKey(keyId).then((ok) =>
      settledFeedback(ok, m.settings_user_api_keys_revoke_failed_toast()),
    );

  const remove = (id: string) =>
    void observeMutation(() => z.mutate(mutators.apiKey.softDelete({ id }))).confirmed.then((ok) =>
      settledFeedback(ok, m.settings_user_api_keys_delete_failed_toast()),
    );

  const confirmAction = (action: ApiKeyAction, apiKey: ApiKeyRowData) => {
    const copy = ACTION_COPY[action];

    confirmDestructive({
      title: copy.title(),
      message: copy.description(apiKey.name),
      confirmLabel: copy.confirm(),
      cancelLabel: m.settings_user_api_keys_keep_key(),
      onConfirm: () => (action === "revoke" ? revoke(apiKey.id) : remove(apiKey.id)),
    });
  };

  return { confirmAction };
};
