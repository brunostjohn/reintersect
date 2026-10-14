import { Schema } from "effect";

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

export const SMALLTALK = "smalltalk";

export const NEW_CONVERSATION = "new";

export const IdSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(240));

export const IsoTimestampSchema = Schema.String.pipe(
  Schema.pattern(ISO_TIMESTAMP),
  Schema.filter((value) => !Number.isNaN(Date.parse(value)) || "an ISO 8601 timestamp"),
);

export const ConfidenceSchema = Schema.Number.pipe(Schema.between(0, 1));

export const ReferenceKeySchema = Schema.String.pipe(
  Schema.pattern(/^[a-z][a-z0-9-]*:\S+$/),
  Schema.maxLength(2048),
);

export const TextSchema = Schema.String.pipe(Schema.maxLength(40_000));

export const ShortTextSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(600));

export const DisplayNameSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(120));

export const PeopleSchema = Schema.Record({ key: IdSchema, value: DisplayNameSchema });

export type People = typeof PeopleSchema.Type;
