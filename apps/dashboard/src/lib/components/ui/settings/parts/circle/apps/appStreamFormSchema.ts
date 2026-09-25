import { m } from "@reintersect/copy/messages";
import { Schema } from "effect";

export const APP_STREAM_FORM_NAME_MAX_LENGTH = 48;

export const AppStreamDeliverySchema = Schema.Literal("digest", "instant");

export const AppStreamAvatarChoiceSchema = Schema.Union(
  Schema.TaggedStruct("none", {}),
  Schema.TaggedStruct("toolkit", { slug: Schema.String.pipe(Schema.minLength(1)) }),
  Schema.TaggedStruct("file", { file: Schema.instanceOf(File) }),
);

export const AppStreamFieldsSchema = Schema.Struct({
  name: Schema.Trim.pipe(
    Schema.minLength(1, { message: () => m.settings_circle_apps_form_name_required() }),
    Schema.maxLength(APP_STREAM_FORM_NAME_MAX_LENGTH, {
      message: () =>
        m.settings_circle_apps_form_name_too_long({ max: APP_STREAM_FORM_NAME_MAX_LENGTH }),
    }),
  ),
  delivery: AppStreamDeliverySchema,
});

export const AppStreamFormSchema = Schema.Struct({
  ...AppStreamFieldsSchema.fields,
  avatar: Schema.optional(AppStreamAvatarChoiceSchema),
});

export const MutableAppStreamFieldsSchema = AppStreamFieldsSchema.pipe(Schema.mutable);

export type AppStreamDelivery = typeof AppStreamDeliverySchema.Type;

export type AppStreamAvatarChoice = typeof AppStreamAvatarChoiceSchema.Type;

export type AppStreamFields = Schema.Schema.Encoded<typeof AppStreamFieldsSchema>;

export type AppStreamFieldValues = typeof MutableAppStreamFieldsSchema.Type;

export type AppStreamFormValues = typeof AppStreamFormSchema.Type;

export const createAppStreamFormDefaults = () =>
  ({
    name: "",
    delivery: "digest",
  }) as const satisfies AppStreamFields;
