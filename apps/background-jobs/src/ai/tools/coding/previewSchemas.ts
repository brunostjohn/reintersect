import { PreviewPort, PreviewProtocol } from "@reintersect/effect/previewUrls";
import { Schema } from "effect";

export const PreviewProbeReason = Schema.Literal("connection_refused", "tls_failed", "timeout");
export type PreviewProbeReason = typeof PreviewProbeReason.Type;

export const PreviewPortRequest = Schema.Struct({
  port: PreviewPort.pipe(
    Schema.annotations({
      description: "Sandbox port the app listens on, 1024 to 65535.",
      jsonSchema: {},
    }),
  ),
  protocol: Schema.optionalWith(
    PreviewProtocol.pipe(
      Schema.annotations({
        description: "http (default) or https; choose https only for apps that require it.",
      }),
    ),
    { default: () => "http" as const },
  ),
  name: Schema.optional(
    Schema.NonEmptyTrimmedString.pipe(
      Schema.maxLength(80),
      Schema.annotations({ description: "Short label shown on the preview card." }),
    ),
  ),
}).annotations({ description: "One sandbox port to publish as an authenticated preview URL." });
export type PreviewPortRequest = typeof PreviewPortRequest.Type;

export const PreviewSummary = Schema.Struct({
  previewId: Schema.String,
  repositoryId: Schema.optional(Schema.String),
  commandId: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  port: PreviewPort,
  protocol: PreviewProtocol,
  url: Schema.String,
  status: Schema.Literal("waiting_for_server", "active", "stopped", "unavailable"),
  reason: Schema.optional(PreviewProbeReason),
});
export type PreviewSummary = typeof PreviewSummary.Type;

export const StartPreviewResult = Schema.Struct({ previews: Schema.Array(PreviewSummary) });

const uniquePorts = (requests: ReadonlyArray<PreviewPortRequest>) =>
  new Set(requests.map(({ port }) => port)).size === requests.length;

export const StartPreviewParameters = {
  ports: Schema.optional(
    Schema.Array(PreviewPortRequest).pipe(
      Schema.minItems(1),
      Schema.maxItems(8),
      Schema.filter(uniquePorts, {
        description:
          "Ports to publish, up to eight, each port at most once. Omit to publish every port currently listening in the sandbox.",
        jsonSchema: {},
      }),
    ),
  ),
  commandId: Schema.optional(
    Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(256)),
  ).annotations({
    description:
      "Optional command ID from StartCommand. It only labels the previews with that command's repository; a preview never requires a running command.",
  }),
};
