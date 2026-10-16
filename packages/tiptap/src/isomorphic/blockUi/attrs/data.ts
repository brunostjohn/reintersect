import { Schema } from "effect";
import { IconNameSchema } from "#isomorphic/blockUi/icons/index.ts";
import {
  AltTextSchema,
  AppPersonSchema,
  audienceField,
  ChipLabelSchema,
  DescriptionSchema,
  FileNameSchema,
  GoodWhenSchema,
  HexColorSchema,
  HttpsUrlSchema,
  IdentifierSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  numberDisplayFields,
  numberDisplayIssue,
  PersonSchema,
  ShortLabelSchema,
  StatusStateSchema,
  TitleSchema,
  ToneSchema,
  UnitSchema,
} from "./vocabulary.ts";

export const AVATAR_STACK_MAX_PEOPLE = 50;
export const METRIC_TREND_MAX_POINTS = 24;
export const DURATION_MAX_MS = 10 * 366 * 24 * 60 * 60 * 1000;

const BadgeToneAttrsSchema = Schema.Struct({
  label: ChipLabelSchema,
  tone: Schema.optional(ToneSchema),
  icon: Schema.optional(IconNameSchema),
  swatch: Schema.optional(Schema.Never),
}).pipe(
  Schema.filter(
    ({ tone, icon }) =>
      icon === undefined ||
      tone === undefined ||
      tone === "neutral" ||
      "Only neutral badges take an icon; toned badges show their tone's glyph",
  ),
);

const BadgeSwatchAttrsSchema = Schema.Struct({ label: ChipLabelSchema, swatch: HexColorSchema });

export const BadgeAttrsSchema = Schema.Union(BadgeToneAttrsSchema, BadgeSwatchAttrsSchema);

export const StatusAttrsSchema = Schema.Struct({
  state: StatusStateSchema,
  label: Schema.optional(ChipLabelSchema),
});

export const PersonAttrsSchema = PersonSchema;

export const AppPersonAttrsSchema = AppPersonSchema;

export const TimeAttrsSchema = Schema.Struct({
  datetime: Schema.Union(IsoDateSchema, IsoDateTimeSchema),
  format: Schema.optional(Schema.Literal("relative", "date", "datetime", "time")),
});

export const DurationAttrsSchema = Schema.Struct({
  ms: Schema.Int.pipe(Schema.between(0, DURATION_MAX_MS)),
});

export const IconAttrsSchema = Schema.Struct({
  name: IconNameSchema,
  label: Schema.optional(ChipLabelSchema),
  tone: Schema.optional(ToneSchema),
}).pipe(
  Schema.filter(
    ({ tone, label }) => tone === undefined || label !== undefined || "Toned icons need a label",
  ),
);

export const MetricDeltaSchema = Schema.Struct({
  value: Schema.Finite,
  percent: Schema.optional(Schema.Boolean),
  goodWhen: Schema.optional(GoodWhenSchema),
});

export const MetricAttrsSchema = Schema.Struct({
  label: ChipLabelSchema,
  value: Schema.Finite,
  ...numberDisplayFields,
  delta: Schema.optional(MetricDeltaSchema),
  trend: Schema.optional(
    Schema.Array(Schema.Finite).pipe(Schema.minItems(2), Schema.maxItems(METRIC_TREND_MAX_POINTS)),
  ),
}).pipe(Schema.filter(numberDisplayIssue));

export const ProgressAttrsSchema = Schema.Struct({
  ...audienceField,
  label: Schema.optional(ShortLabelSchema),
  value: Schema.NonNegative.pipe(Schema.finite()),
  max: Schema.optional(Schema.Positive.pipe(Schema.finite())),
  unit: Schema.optional(UnitSchema),
}).pipe(
  Schema.filter(
    ({ value, max = 100 }) => value <= max || "Progress value cannot exceed its maximum",
  ),
  Schema.filter(
    ({ unit, max }) =>
      unit === undefined || max !== undefined || "Progress needs a max to show a unit",
  ),
);

const avatarStackAttrsSchema = <A, I>(person: Schema.Schema<A, I>) =>
  Schema.Struct({
    ...audienceField,
    label: Schema.optional(ShortLabelSchema),
    people: Schema.Array(person).pipe(Schema.minItems(1), Schema.maxItems(AVATAR_STACK_MAX_PEOPLE)),
  });

export const AvatarStackAttrsSchema = avatarStackAttrsSchema(PersonSchema);

export const AppAvatarStackAttrsSchema = avatarStackAttrsSchema(AppPersonSchema);

export const StepAttrsSchema = Schema.Struct({
  label: TitleSchema,
  description: Schema.optional(DescriptionSchema),
  state: StatusStateSchema,
});

const imageFields = {
  ...audienceField,
  alt: Schema.optional(AltTextSchema),
  decorative: Schema.optional(Schema.Boolean),
  aspect: Schema.Literal("1:1", "4:3", "16:9", "auto"),
  size: Schema.Literal("thumb", "sm", "md", "full"),
};

interface ImageAltFields {
  readonly alt?: string | undefined;
  readonly decorative?: boolean | undefined;
}

const altUnlessDecorative = ({ alt, decorative }: ImageAltFields) =>
  decorative === true || alt !== undefined || "Images need alt text unless decorative";

const ImageDimensionSchema = Schema.Int.pipe(Schema.positive());

export const ImageAttrsSchema = Schema.Struct({
  ...imageFields,
  assetId: IdentifierSchema,
  width: Schema.optional(ImageDimensionSchema),
  height: Schema.optional(ImageDimensionSchema),
}).pipe(Schema.filter(altUnlessDecorative));

export const AppImageAttrsSchema = Schema.Struct({ ...imageFields, src: HttpsUrlSchema }).pipe(
  Schema.filter(altUnlessDecorative),
);

export const FileAttrsSchema = Schema.Struct({
  ...audienceField,
  name: FileNameSchema,
  href: HttpsUrlSchema,
  sizeBytes: Schema.optional(Schema.NonNegativeInt),
  mimeType: Schema.optional(Schema.String.pipe(Schema.pattern(/^[a-z]+\/[a-z0-9.+-]{1,100}$/u))),
});

export const ReferenceAttrsSchema = Schema.Struct({
  ...audienceField,
  url: HttpsUrlSchema,
  display: Schema.Literal("chip", "block", "link"),
});

export type BadgeAttrs = typeof BadgeAttrsSchema.Type;
export type StatusAttrs = typeof StatusAttrsSchema.Type;
export type PersonAttrs = typeof PersonAttrsSchema.Type;
export type AppPersonAttrs = typeof AppPersonAttrsSchema.Type;
export type TimeAttrs = typeof TimeAttrsSchema.Type;
export type DurationAttrs = typeof DurationAttrsSchema.Type;
export type IconAttrs = typeof IconAttrsSchema.Type;
export type MetricDelta = typeof MetricDeltaSchema.Type;
export type MetricAttrs = typeof MetricAttrsSchema.Type;
export type ProgressAttrs = typeof ProgressAttrsSchema.Type;
export type AvatarStackAttrs = typeof AvatarStackAttrsSchema.Type;
export type AppAvatarStackAttrs = typeof AppAvatarStackAttrsSchema.Type;
export type StepAttrs = typeof StepAttrsSchema.Type;
export type ImageAttrs = typeof ImageAttrsSchema.Type;
export type AppImageAttrs = typeof AppImageAttrsSchema.Type;
export type FileAttrs = typeof FileAttrsSchema.Type;
export type ReferenceAttrs = typeof ReferenceAttrsSchema.Type;
