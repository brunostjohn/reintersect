import { Schema } from "effect";

export const ACTION_REF_KEY = "~reintersect/action";
export const SECTION_KEY = "~reintersect/section";
export const INPUT_KEY = "~reintersect/input";
export const FIELD_KEY = "~reintersect/field";

const ActionRefDataSchema = Schema.Struct({
  name: Schema.String,
  args: Schema.optional(Schema.Unknown),
  destructive: Schema.Boolean,
  fields: Schema.Array(Schema.String),
});

export type ActionRefData = typeof ActionRefDataSchema.Type;

const InputHandleDataSchema = Schema.Struct({
  name: Schema.String,
  values: Schema.Array(Schema.String),
  multiple: Schema.Boolean,
  anonymous: Schema.Boolean,
});

export type InputHandleData = typeof InputHandleDataSchema.Type;

export interface ActionRef<D extends boolean = boolean> {
  readonly "~reintersect/action": ActionRefData;
  readonly "~destructive"?: D;
}

export interface FormActionRef<In, D extends boolean = boolean> extends ActionRef<D> {
  readonly "~formInput": In;
}

export interface SectionHandle {
  readonly "~reintersect/section": string;
}

export interface InputHandle<V extends string> {
  readonly "~reintersect/input": InputHandleData;
  readonly "~values"?: V;
}

export interface Field<V> {
  readonly "~reintersect/field": string;
  readonly "~value"?: V;
}

export type Fields<In> = { readonly [K in keyof In]-?: Field<In[K]> };

const ActionRefCarrierSchema = Schema.Struct({ [ACTION_REF_KEY]: ActionRefDataSchema });
const SectionCarrierSchema = Schema.Struct({ [SECTION_KEY]: Schema.String });
const InputCarrierSchema = Schema.Struct({ [INPUT_KEY]: InputHandleDataSchema });
const FieldCarrierSchema = Schema.Struct({ [FIELD_KEY]: Schema.String });

export const actionRefData = (value: unknown) =>
  Schema.decodeUnknownOption(ActionRefCarrierSchema)(value);

export const sectionName = (value: unknown) =>
  Schema.decodeUnknownOption(SectionCarrierSchema)(value);

export const inputHandleData = (value: unknown) =>
  Schema.decodeUnknownOption(InputCarrierSchema)(value);

export const fieldName = (value: unknown) => Schema.decodeUnknownOption(FieldCarrierSchema)(value);
