// i18n-ignore-file: Zero protocol error matching and Sentry diagnostic strings, not user-facing copy.
import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
import { captureException } from "@sentry/sveltekit";
import { Option, Schema } from "effect";

const MutationError = Schema.Struct({
  type: Schema.Literal("zero", "app"),
  message: Schema.String,
  details: Schema.optional(Schema.Struct({ _tag: Schema.optional(Schema.String) })),
});

const EXPECTED_CLOSURES = new Set([
  "Connection closed because tab was hidden",
  "Zero was explicitly closed by calling zero.close()",
]);

const CONNECTION_TIMEOUT = "Zero was unable to connect for 60 seconds and was disconnected";

export const reportZeroMutationError: ZeroMutationErrorReporter = ({
  error,
  mutatorName,
  phase,
}) => {
  const decoded = Schema.decodeUnknownOption(MutationError)(error);
  const wire = Option.getOrUndefined(decoded);
  if (wire?.type === "zero" && EXPECTED_CLOSURES.has(wire.message)) return;

  const message =
    wire?.message ?? (error instanceof Error ? error.message : "Unknown mutation failure");
  const errorType = wire?.type ?? "unexpected";
  const errorName = wire?.details?._tag ?? (error instanceof Error ? error.name : errorType);
  const fingerprintMessage = message.startsWith("Expected IndexedDB not found:")
    ? "Expected IndexedDB not found"
    : message;
  const exception = new Error(`${mutatorName} [${phase}]: ${message}`, { cause: error });
  exception.name = "ZeroMutationError";

  captureException(exception, {
    level: wire?.type === "zero" && message === CONNECTION_TIMEOUT ? "warning" : "error",
    tags: {
      mutatorName,
      mutationPhase: phase,
      mutationErrorType: errorType,
      mutationErrorName: errorName,
    },
    fingerprint: ["zero-mutation", mutatorName, phase, errorType, errorName, fingerprintMessage],
    extra: { mutationError: error },
  });
};
