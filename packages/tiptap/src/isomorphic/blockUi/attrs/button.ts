import { Array, Schema } from "effect";
import { IconNameSchema } from "#isomorphic/blockUi/icons/index.ts";
import {
  ActionLabelSchema,
  ActionRefAttrSchema,
  audienceField,
  type ConfirmSpec,
  ConfirmSpecSchema,
  HttpsUrlSchema,
  type Intent,
  IntentSchema,
  LongTextSchema,
  SectionHandleSchema,
} from "./vocabulary.ts";

export const RESERVED_ACTION_ICONS = [
  "loader",
  "chevron-down",
  "chevron-up",
  "chevron-left",
  "chevron-right",
  "x",
] as const;

export const ActionIconNameSchema = IconNameSchema.pipe(
  Schema.filter(
    (name) =>
      !Array.some(RESERVED_ACTION_ICONS, (reserved) => reserved === name) ||
      "That icon is reserved for Reintersect's own controls",
  ),
);

interface DestructiveFields {
  readonly intent?: Intent | undefined;
  readonly confirm?: ConfirmSpec | undefined;
}

const destructiveNeedsConfirm = ({ intent, confirm }: DestructiveFields) =>
  intent !== "destructive" || confirm !== undefined || "Destructive actions need a confirm";

const buttonFields = {
  ...audienceField,
  label: ActionLabelSchema,
  icon: Schema.optional(ActionIconNameSchema),
  iconOnly: Schema.optional(Schema.Boolean),
};

export const ButtonAttrsSchema = Schema.Union(
  Schema.Struct({
    ...buttonFields,
    buttonType: Schema.Literal("action"),
    action: ActionRefAttrSchema,
    intent: Schema.optional(IntentSchema),
    confirm: Schema.optional(ConfirmSpecSchema),
  }).pipe(Schema.filter(destructiveNeedsConfirm)),
  Schema.Struct({ ...buttonFields, buttonType: Schema.Literal("link"), href: HttpsUrlSchema }),
  Schema.Struct({ ...buttonFields, buttonType: Schema.Literal("copy"), copy: LongTextSchema }),
  Schema.Struct({
    ...buttonFields,
    buttonType: Schema.Literal("toggle"),
    section: SectionHandleSchema,
  }),
  Schema.Struct({ ...buttonFields, buttonType: Schema.Literal("submit") }),
).pipe(
  Schema.filter(
    ({ icon, iconOnly }) => !iconOnly || icon !== undefined || "Icon-only buttons need an icon",
  ),
);

const menuItemFields = {
  label: ActionLabelSchema,
  icon: Schema.optional(ActionIconNameSchema),
};

export const MenuItemAttrSchema = Schema.Union(
  Schema.Struct({
    ...menuItemFields,
    itemType: Schema.Literal("action"),
    action: ActionRefAttrSchema,
    intent: Schema.optional(IntentSchema),
    confirm: Schema.optional(ConfirmSpecSchema),
  }).pipe(Schema.filter(destructiveNeedsConfirm)),
  Schema.Struct({ ...menuItemFields, itemType: Schema.Literal("link"), href: HttpsUrlSchema }),
  Schema.Struct({ ...menuItemFields, itemType: Schema.Literal("copy"), copy: LongTextSchema }),
);

export const MenuItemAttrsSchema = MenuItemAttrSchema;

export const MenuAttrsSchema = Schema.Struct({
  ...audienceField,
  label: ActionLabelSchema,
  icon: Schema.optional(ActionIconNameSchema),
});

export type ActionIconName = typeof ActionIconNameSchema.Type;
export type ButtonAttrs = typeof ButtonAttrsSchema.Type;
export type MenuItemAttr = typeof MenuItemAttrSchema.Type;
export type MenuItemAttrs = typeof MenuItemAttrsSchema.Type;
export type MenuAttrs = typeof MenuAttrsSchema.Type;
