import { m } from "@reintersect/copy/messages";
import { MutationRejection } from "@reintersect/zero/effect/errors";
import { createUseZeroMutation } from "@reintersect/zero-svelte";
import { Option, Schema } from "effect";
import { toast } from "svelte-sonner";
import { dev } from "$lib/utils";

const describeError = (error: unknown) =>
  error instanceof Error ? error.message : (JSON.stringify(error) ?? String(error));

const mutationRejectionResult = Schema.Struct({
  type: Schema.Literal("app"),
  details: Schema.encodedSchema(MutationRejection),
});

export const useZeroMutation = createUseZeroMutation(({ error, errorMessage, mutatorName }) => {
  if (!dev && errorMessage === undefined) return;

  const rejectionMessage = Schema.decodeUnknownOption(mutationRejectionResult)(error).pipe(
    Option.map(({ details }) => details.message),
    Option.getOrUndefined,
  );

  toast.error(errorMessage ?? m.sidebar_chrome_mutation_failed({ mutatorName }), {
    description:
      rejectionMessage ?? (dev ? describeError(error) : m.common_feedback_try_again_sentence()),
  });
});
