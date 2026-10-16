import { Option, Schema } from "effect";

const VIDEO_MOMENT_MAX_TIME_MS = 86_400_000;
const VIDEO_MOMENT_LABEL_MAX_LENGTH = 200;
const TABLE_CELL_SPAN_MAX = 20;
const REFERENCE_TITLE_MAX_LENGTH = 1024;
const INTEGRATION_REFERENCE_IDENTIFIER = /^[A-Za-z0-9_-]{1,128}:[a-z0-9-]{1,48}:.{1,200}$/su;
const CUSTOM_EMOJI_NAME = /^[a-z0-9_+.-]{2,32}$/u;

const parseUrl = Option.liftThrowable((value: string) => new URL(value));

export const NonBlankStringSchema = Schema.String.pipe(
  Schema.filter((value) => value.trim().length > 0, {
    message: () => "Expected a non-blank string",
  }),
);

export const HttpsUrlSchema = Schema.String.pipe(
  Schema.filter(
    (value) => Option.exists(parseUrl(value), ({ protocol }) => protocol === "https:"),
    {
      message: () => "Expected an absolute https URL",
    },
  ),
);

export const IntegrationReferenceIdentifierSchema = Schema.String.pipe(
  Schema.pattern(INTEGRATION_REFERENCE_IDENTIFIER, {
    message: () => "Expected <appId>:<kind>:<externalId>",
  }),
);

export const CustomEmojiNameSchema = Schema.String.pipe(
  Schema.pattern(CUSTOM_EMOJI_NAME, {
    message: () => "Expected 2 to 32 lowercase letters, digits, or _+.- characters",
  }),
);

export const ReferenceProviderSchema = Schema.Literal(
  "github",
  "granola",
  "integration",
  "linear",
  "reintersect",
  "web",
);

export const ReferenceDisplaySchema = Schema.Literal("block", "chip", "link");

export const ReferenceTitleSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(REFERENCE_TITLE_MAX_LENGTH),
);

export const TableCellSpanSchema = Schema.Int.pipe(Schema.between(1, TABLE_CELL_SPAN_MAX));

export const TableCellAlignSchema = Schema.Literal("center", "left", "right");

export const VideoMomentAttrsSchema = Schema.Struct({
  assetId: NonBlankStringSchema,
  label: Schema.String.pipe(Schema.maxLength(VIDEO_MOMENT_LABEL_MAX_LENGTH)),
  timeMs: Schema.Int.pipe(Schema.between(0, VIDEO_MOMENT_MAX_TIME_MS)),
});

export const CodeBlockAttrsSchema = Schema.Struct({ language: Schema.NullOr(Schema.String) });

export const HeadingAttrsSchema = Schema.Struct({ level: Schema.Int });

export const OrderedListAttrsSchema = Schema.Struct({
  start: Schema.Int,
  type: Schema.NullOr(Schema.String),
});

export const EmojiAttrsSchema = Schema.Struct({ name: Schema.String });

export const MentionAttrsSchema = Schema.Struct({
  contextLabel: Schema.NullOr(Schema.String),
  emoji: Schema.NullOr(Schema.String),
  id: Schema.optional(Schema.String),
  itemType: Schema.String,
  slug: Schema.optional(Schema.String),
  text: Schema.NullOr(Schema.String),
});

export const ImageAttrsSchema = Schema.Struct({
  alt: Schema.NullOr(Schema.String),
  height: Schema.NullOr(Schema.Number),
  id: Schema.NullOr(Schema.String),
  src: Schema.NullOr(Schema.String),
  title: Schema.NullOr(Schema.String),
  width: Schema.NullOr(Schema.Number),
});

export const FileAttrsSchema = Schema.Struct({
  id: Schema.NullOr(Schema.String),
  size: Schema.NullOr(Schema.Number),
  title: Schema.NullOr(Schema.String),
  type: Schema.NullOr(Schema.String),
});

export const VideoAttrsSchema = Schema.Struct({
  aspectRatio: Schema.NullOr(Schema.String),
  durationMs: Schema.NullOr(Schema.Number),
  id: Schema.String,
  size: Schema.Number,
  title: Schema.String,
  type: Schema.NullOr(Schema.String),
});

export const TableCellAttrsSchema = Schema.Struct({
  align: Schema.NullOr(TableCellAlignSchema),
  colspan: TableCellSpanSchema,
  colwidth: Schema.NullOr(Schema.Array(Schema.Int)),
  rowspan: TableCellSpanSchema,
});

export const ReferenceAttrsSchema = Schema.Struct({
  identifier: Schema.String,
  provider: Schema.String,
  title: Schema.NullOr(Schema.String),
  url: Schema.String,
});

export const CustomEmojiAttrsSchema = Schema.Struct({ id: Schema.String, name: Schema.String });

export const LinkAttrsSchema = Schema.Struct({
  class: Schema.NullOr(Schema.String),
  href: Schema.String,
  rel: Schema.NullOr(Schema.String),
  target: Schema.NullOr(Schema.String),
  title: Schema.NullOr(Schema.String),
});
