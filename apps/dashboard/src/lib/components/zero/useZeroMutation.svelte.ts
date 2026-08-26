import { createUseZeroMutation } from "@reintersect/zero-svelte";
import { toast } from "svelte-sonner";
import { dev } from "$lib/utils";

const describeError = (error: unknown) =>
  error instanceof Error ? error.message : (JSON.stringify(error) ?? String(error));

export const useZeroMutation = createUseZeroMutation(({ error, errorMessage, mutatorName }) => {
  if (!dev && errorMessage === undefined) return;

  toast.error(errorMessage ?? `Mutation failed: ${mutatorName}`, {
    description: dev ? describeError(error) : "Please try again later.",
  });
});
