import { PreviewPort, PreviewProtocol } from "@reintersect/effect/previewUrls";
import { Option, Schema } from "effect";

const OptionalPreviewIdentifier = Schema.optionalToOptional(
  Schema.NullishOr(Schema.Trim),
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
  repositoryId: OptionalPreviewIdentifier.annotations({
    description:
      "Optional repository ID returned by ListRepositories for an already-open repository. Missing, null, or blank means no repository. Omit for sandbox apps; do not pass an app name, project slug, or filesystem path. With commandId, omission infers the command's repository association.",
  }),
  port: PreviewPort,
  protocol: Schema.optionalWith(PreviewProtocol, { default: () => "http" as const }),
  commandId: OptionalPreviewIdentifier.annotations({
    description:
      "Optional command ID returned by StartCommand. Missing, null, or blank reserves a URL without attaching a command.",
  }),
  name: Schema.optional(Schema.String.pipe(Schema.minLength(1), Schema.maxLength(80))),
};
