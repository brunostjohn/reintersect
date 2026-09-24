import { Option, Schema } from "effect";
import { LinearReferenceColor } from "#schema/externalReferences/linear";

export const LINEAR_NAME_LIMIT = 256;
export const LINEAR_ID_LIMIT = 128;
export const LINEAR_URL_LIMIT = 4096;
export const LINEAR_LABEL_LIMIT = 50;
export const LINEAR_TEAM_LIMIT = 20;
export const LINEAR_PREVIOUS_IDENTIFIER_LIMIT = 20;

const LinearMoment = Schema.DateFromString.pipe(Schema.validDate());

export const LinearEntityIdInput = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(LINEAR_ID_LIMIT),
  Schema.pattern(/^[A-Za-z0-9_-]+$/),
);

export const linearTimestamp = (value: string | null | undefined) =>
  Option.getOrNull(
    Option.map(Schema.decodeUnknownOption(LinearMoment)(value), (moment) => moment.toISOString()),
  );

export const linearDate = (value: string | null | undefined) =>
  Option.getOrNull(
    Option.map(Schema.decodeUnknownOption(LinearMoment)(value), (moment) =>
      moment.toISOString().slice(0, 10),
    ),
  );

const bounded = (limit: number) => (value: string | null | undefined) =>
  value === null || value === undefined ? null : value.slice(0, limit);

export const linearName = bounded(LINEAR_NAME_LIMIT);

export const linearUrl = bounded(LINEAR_URL_LIMIT);

export const linearId = (value: string | null | undefined) =>
  value === null || value === undefined || value.length === 0
    ? null
    : value.slice(0, LINEAR_ID_LIMIT);

export const linearColor = (value: string | null | undefined) =>
  Option.getOrNull(Schema.decodeUnknownOption(LinearReferenceColor)(value));

export const linearProgress = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? null
    : Math.min(1, Math.max(0, value));

export const linearEstimate = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) || value < 0 ? null : value;

export const linearCount = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isSafeInteger(value) || value < 0 ? null : value;
