import { PreviewPort, PreviewProtocol } from "@reintersect/effect/previewUrls";
import { Option, Schema } from "effect";

const COMMAND_ID_DESCRIPTION =
  "Optional command ID returned by StartCommand. Missing, null, or blank reserves a URL without attaching a command.";

const OptionalPreviewIdentifier = Schema.optionalToOptional(
  Schema.NullishOr(
    Schema.Trim.annotations({
      description: COMMAND_ID_DESCRIPTION,
      jsonSchema: { type: "string", description: COMMAND_ID_DESCRIPTION },
    }),
  ),
  Schema.NonEmptyTrimmedString.pipe(Schema.maxLength(256)),
  {
    decode: (value) =>
      value.pipe(
        Option.flatMap(Option.fromNullable),
        Option.filter((id) => id.length > 0),
      ),
    encode: (value) => value,
  },
);

export const PreviewSummary = Schema.Struct({
  previewId: Schema.String,
  repositoryId: Schema.optional(Schema.String),
  commandId: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  port: PreviewPort,
  protocol: PreviewProtocol,
  url: Schema.String,
  status: Schema.Literal("waiting_for_server", "active", "stopped", "unavailable"),
});
export type PreviewSummary = typeof PreviewSummary.Type;

export const StartPreviewParameters = {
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
  commandId: OptionalPreviewIdentifier.annotations({ description: COMMAND_ID_DESCRIPTION }),
  name: Schema.optional(
    Schema.String.pipe(
      Schema.minLength(1),
      Schema.maxLength(80),
      Schema.annotations({ description: "Short label shown on the preview card." }),
    ),
  ),
};
