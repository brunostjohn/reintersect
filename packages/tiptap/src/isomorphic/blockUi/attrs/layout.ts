import { Schema } from "effect";
import { IconNameSchema } from "#isomorphic/blockUi/icons/index.ts";
import {
  ActionLabelSchema,
  audienceField,
  BLOCK_UI_CATALOG_VERSION,
  ChipLabelSchema,
  HttpsUrlSchema,
  IdentifierSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  SectionHandleSchema,
  ShortLabelSchema,
  SummarySchema,
  TitleSchema,
  ToneSchema,
} from "./vocabulary.ts";

export const TAB_MAX_COUNT = 9999;

export const BlockRootAttrsSchema = Schema.Struct({
  catalog: Schema.Literal(BLOCK_UI_CATALOG_VERSION),
  summary: SummarySchema,
});

export const HeaderAttrsSchema = Schema.Struct({
  href: Schema.optional(HttpsUrlSchema),
});

export const SectionAttrsSchema = Schema.Struct({
  ...audienceField,
  handle: Schema.optional(SectionHandleSchema),
  title: Schema.optional(ShortLabelSchema),
  collapsed: Schema.optional(Schema.Boolean),
});

export const StackAttrsSchema = Schema.Struct(audienceField);

export const RowAttrsSchema = Schema.Struct(audienceField);

export const ColumnsAttrsSchema = Schema.Struct(audienceField);

export const CalloutAttrsSchema = Schema.Struct({
  ...audienceField,
  tone: Schema.optional(ToneSchema),
  icon: Schema.optional(IconNameSchema),
  title: Schema.optional(TitleSchema),
}).pipe(
  Schema.filter(
    ({ tone, icon }) =>
      icon === undefined ||
      tone === undefined ||
      tone === "neutral" ||
      "Only neutral callouts take an icon; toned callouts show their tone's glyph",
  ),
);

export const TabsAttrsSchema = Schema.Struct({
  ...audienceField,
  label: Schema.optional(ShortLabelSchema),
});

export const TabAttrsSchema = Schema.Struct({
  label: ActionLabelSchema,
  icon: Schema.optional(IconNameSchema),
  count: Schema.optional(Schema.Int.pipe(Schema.between(0, TAB_MAX_COUNT))),
});

export const MetaItemAttrsSchema = Schema.Struct({
  icon: Schema.optional(IconNameSchema),
});

export const FactAttrsSchema = Schema.Struct({
  label: ChipLabelSchema,
});

export const ItemAttrsSchema = Schema.Struct({
  href: Schema.optional(HttpsUrlSchema),
});

export const TextAttrsSchema = Schema.Struct({
  ...audienceField,
  muted: Schema.optional(Schema.Boolean),
  maxLines: Schema.optional(Schema.Literal(1, 2, 3)),
});

export const QuoteAttrsSchema = Schema.Struct({
  ...audienceField,
  by: Schema.optional(ShortLabelSchema),
  at: Schema.optional(Schema.Union(IsoDateSchema, IsoDateTimeSchema)),
  href: Schema.optional(HttpsUrlSchema),
});

export const AudienceSlotAttrsSchema = Schema.Struct({ slot: IdentifierSchema });

export type BlockRootAttrs = typeof BlockRootAttrsSchema.Type;
export type HeaderAttrs = typeof HeaderAttrsSchema.Type;
export type SectionAttrs = typeof SectionAttrsSchema.Type;
export type StackAttrs = typeof StackAttrsSchema.Type;
export type RowAttrs = typeof RowAttrsSchema.Type;
export type ColumnsAttrs = typeof ColumnsAttrsSchema.Type;
export type CalloutAttrs = typeof CalloutAttrsSchema.Type;
export type TabsAttrs = typeof TabsAttrsSchema.Type;
export type TabAttrs = typeof TabAttrsSchema.Type;
export type MetaItemAttrs = typeof MetaItemAttrsSchema.Type;
export type FactAttrs = typeof FactAttrsSchema.Type;
export type ItemAttrs = typeof ItemAttrsSchema.Type;
export type TextAttrs = typeof TextAttrsSchema.Type;
export type QuoteAttrs = typeof QuoteAttrsSchema.Type;
export type AudienceSlotAttrs = typeof AudienceSlotAttrsSchema.Type;
