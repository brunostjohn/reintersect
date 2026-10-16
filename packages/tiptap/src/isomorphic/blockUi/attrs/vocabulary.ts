import { Match, Schema } from "effect";
import { VisibleLabelSchema } from "./text.ts";

export const BLOCK_UI_CATALOG_VERSION = 1;
export const BLOCK_UI_SUMMARY_MAX_LENGTH = 280;
export const BLOCK_UI_URL_MAX_LENGTH = 2048;
export const BLOCK_UI_AUDIENCE_MAX_MEMBERS = 50;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/u;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/u;

export const ChipLabelSchema = VisibleLabelSchema(32);
export const ActionLabelSchema = VisibleLabelSchema(32);
export const ColumnLabelSchema = VisibleLabelSchema(24);
export const ShortLabelSchema = VisibleLabelSchema(60);
export const TitleSchema = VisibleLabelSchema(80);
export const PersonNameSchema = VisibleLabelSchema(64);
export const FileNameSchema = VisibleLabelSchema(120);
export const AltTextSchema = VisibleLabelSchema(200);
export const DescriptionSchema = VisibleLabelSchema(280);
export const SummarySchema = VisibleLabelSchema(BLOCK_UI_SUMMARY_MAX_LENGTH);
export const LongTextSchema = VisibleLabelSchema(2000);
export const UnitSchema = VisibleLabelSchema(12);
export const CurrencyCodeSchema = Schema.String.pipe(Schema.pattern(/^[A-Z]{3}$/u));

export const IdentifierSchema = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,64}$/u));
export const KeySchema = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_.:-]{1,64}$/u));
export const InputNameSchema = Schema.String.pipe(Schema.pattern(/^(i:)?[A-Za-z0-9_.-]{1,64}$/u));
export const SectionHandleSchema = Schema.String.pipe(Schema.pattern(/^s:[A-Za-z0-9_-]{1,48}$/u));
export const HexColorSchema = Schema.String.pipe(Schema.pattern(HEX_COLOR));

const urlWithProtocols = (protocols: ReadonlyArray<string>) =>
  Schema.String.pipe(
    Schema.maxLength(BLOCK_UI_URL_MAX_LENGTH),
    Schema.filter(
      (url) =>
        (URL.canParse(url) && protocols.includes(new URL(url).protocol)) ||
        `URL must use ${protocols.join(" or ")}`,
    ),
  );

export const HttpsUrlSchema = urlWithProtocols(["https:"]);
export const LinkHrefSchema = urlWithProtocols(["https:", "mailto:"]);

export const IsoDateSchema = Schema.String.pipe(
  Schema.pattern(ISO_DATE),
  Schema.filter((date) => !Number.isNaN(Date.parse(date)) || "Date is not a calendar date"),
);

export const IsoDateTimeSchema = Schema.String.pipe(
  Schema.pattern(ISO_DATE_TIME),
  Schema.filter((date) => !Number.isNaN(Date.parse(date)) || "Date is not a calendar date"),
);

export const ToneSchema = Schema.Literal("neutral", "info", "success", "warning", "danger");
export const IntentSchema = Schema.Literal("destructive");
export const NumberFormatSchema = Schema.Literal(
  "number",
  "percent",
  "currency",
  "duration",
  "bytes",
);
export const GoodWhenSchema = Schema.Literal("up", "down");
export const StatusStateSchema = Schema.Literal(
  "neutral",
  "queued",
  "running",
  "success",
  "warning",
  "failure",
  "done",
  "cancelled",
  "skipped",
  "blocked",
);

export const AudienceSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("creator") }),
  Schema.Struct({
    kind: Schema.Literal("members"),
    memberIds: Schema.Array(IdentifierSchema).pipe(
      Schema.minItems(1),
      Schema.maxItems(BLOCK_UI_AUDIENCE_MAX_MEMBERS),
    ),
  }),
  Schema.Struct({
    kind: Schema.Literal("roles"),
    roles: Schema.Array(Schema.Literal("owner", "admin")).pipe(
      Schema.minItems(1),
      Schema.maxItems(2),
    ),
  }),
);

export const ActionRefAttrSchema = Schema.Struct({
  ref: Schema.String.pipe(Schema.pattern(/^a(0|[1-9][0-9]{0,3})$/u)),
});

export const ConfirmSpecSchema = Schema.Struct({
  title: TitleSchema,
  body: Schema.optional(DescriptionSchema),
});

export const numberDisplayFields = {
  format: Schema.optional(NumberFormatSchema),
  unit: Schema.optional(UnitSchema),
  currency: Schema.optional(CurrencyCodeSchema),
};

const personFields = {
  name: PersonNameSchema,
  memberId: Schema.optional(IdentifierSchema),
  href: Schema.optional(HttpsUrlSchema),
};

export const PersonSchema = Schema.Struct({
  ...personFields,
  avatarAssetId: Schema.optional(IdentifierSchema),
});

export const AppPersonSchema = Schema.Struct({
  ...personFields,
  avatarSrc: Schema.optional(HttpsUrlSchema),
});

export const audienceField = { audience: Schema.optional(AudienceSchema) };

export const AudienceOnlyAttrsSchema = Schema.Struct(audienceField);

export const NoAttrsSchema = Schema.Record({ key: Schema.String, value: Schema.Never });

export type Tone = typeof ToneSchema.Type;
export type Intent = typeof IntentSchema.Type;
export type NumberFormat = typeof NumberFormatSchema.Type;
export type GoodWhen = typeof GoodWhenSchema.Type;
export type StatusState = typeof StatusStateSchema.Type;
export type Audience = typeof AudienceSchema.Type;
export type ActionRefAttr = typeof ActionRefAttrSchema.Type;
export type ConfirmSpec = typeof ConfirmSpecSchema.Type;
export type Person = typeof PersonSchema.Type;
export type AppPerson = typeof AppPersonSchema.Type;

export interface NumberDisplay {
  readonly format?: NumberFormat | undefined;
  readonly unit?: string | undefined;
  readonly currency?: string | undefined;
}

export const numberDisplayIssue = ({ format = "number", unit, currency }: NumberDisplay) =>
  Match.value({ format, unit, currency }).pipe(
    Match.when(
      { format: "currency", currency: Match.undefined },
      () => "Currency values need a currency code",
    ),
    Match.when(
      { format: (value) => value !== "currency", currency: Match.string },
      () => "Only currency values take a currency code",
    ),
    Match.when(
      { format: (value) => value !== "number", unit: Match.string },
      () => "Only plain numbers take a unit",
    ),
    Match.orElse((): true | string => true),
  );
