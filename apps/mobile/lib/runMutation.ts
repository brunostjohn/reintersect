import type { MutatorResult } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { showToast } from "@/lib/toast";

const settle = (promise: MutatorResult["client"], onFailure: (error: unknown) => void) => {
  promise
    .then((result) => {
      if (result.type === "error") onFailure(new Error(result.error.message));
    })
    .catch(onFailure);
};

export const runMutation = ({ client, server }: MutatorResult, options?: { silent?: boolean }) => {
  const reported = { value: false };
  const onFailure = (error: unknown) => {
    captureException(error);
    if (reported.value || options?.silent) return;
    reported.value = true;
    showToast({ kind: "error", title: m.common_feedback_please_try_again() });
  };
  settle(client, onFailure);
  settle(server, onFailure);
};
