import { m } from "@reintersect/copy/messages";
import { createUseZeroMutation } from "@reintersect/zero-svelte";
import { toast } from "svelte-sonner";
import { dev } from "$lib/utils";

const describeError = (error: unknown) =>
  error instanceof Error ? error.message : (JSON.stringify(error) ?? String(error));

export const useZeroMutation = createUseZeroMutation(({ error, errorMessage, mutatorName }) => {
  if (!dev && errorMessage === undefined) return;

  toast.error(errorMessage ?? m.sidebar_chrome_mutation_failed({ mutatorName }), {
    description: dev ? describeError(error) : m.common_feedback_try_again_sentence(),
  });
});
