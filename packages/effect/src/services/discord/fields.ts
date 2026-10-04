import { Schema } from "effect";

export const nullable = <S extends Schema.Schema.AnyNoContext>(schema: S) =>
  Schema.optionalWith(schema, { nullable: true, as: "Option" });

export const list = <S extends Schema.Schema.AnyNoContext>(item: S) =>
  Schema.optionalWith(Schema.Array(item), { nullable: true, default: () => [] });

export const flag = Schema.optionalWith(Schema.Boolean, { nullable: true, default: () => false });

export const text = Schema.optionalWith(Schema.String, { nullable: true, default: () => "" });

export const count = Schema.optionalWith(Schema.Number, { nullable: true, default: () => 0 });
