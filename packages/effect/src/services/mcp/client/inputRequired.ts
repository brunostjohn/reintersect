import type { InputRequiredResult } from "@modelcontextprotocol/client";
import { Array, Option, pipe, Record, Schema } from "effect";
import {
  MCP_INPUT_MESSAGE_MAX_CHARS,
  MCP_INPUT_REQUESTS_MAX,
  MCP_INPUT_SCHEMA_MAX_CHARS,
} from "./constants";
import { McpInputRequiredError, McpTransportError } from "./errors";
import { McpJsonObjectSchema } from "./schemas";

const ELICITATION_METHOD = "elicitation/create";

const SENSITIVE_FIELD_PARTS: ReadonlyArray<string> = [
  "password",
  "passcode",
  "passphrase",
  "secret",
  "apikey",
  "apitoken",
  "accesstoken",
  "refreshtoken",
  "privatekey",
  "cardnumber",
  "creditcard",
];

const SENSITIVE_FIELD_NAMES: ReadonlyArray<string> = [
  "token",
  "otp",
  "totp",
  "mfa",
  "pin",
  "cvv",
  "cvc",
  "ssn",
];

const InputRequestSchema = Schema.Struct({
  method: Schema.String,
  params: Schema.optional(
    Schema.Struct({
      mode: Schema.optional(Schema.Literal("form", "url")),
      message: Schema.optional(Schema.String),
      requestedSchema: Schema.optional(McpJsonObjectSchema),
      url: Schema.optional(Schema.String),
    }),
  ),
});

type InputRequest = typeof InputRequestSchema.Type;

const RequestedFieldsSchema = Schema.Struct({
  properties: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
});

const RequestedFieldSchema = Schema.Struct({
  format: Schema.optional(Schema.String),
  writeOnly: Schema.optional(Schema.Boolean),
});

const sensitiveName = (name: string) => {
  const normalized = name.toLowerCase().replaceAll(/[^a-z0-9]/g, "");

  return (
    Array.contains(SENSITIVE_FIELD_NAMES, normalized) ||
    Array.some(SENSITIVE_FIELD_PARTS, (part) => normalized.includes(part))
  );
};

export const isSensitiveInputField = (name: string, field: unknown) =>
  sensitiveName(name) ||
  Option.exists(
    Schema.decodeUnknownOption(RequestedFieldSchema)(field),
    ({ format, writeOnly }) => format === "password" || writeOnly === true,
  );

const asksForSecrets = (requestedSchema: unknown) =>
  Option.exists(Schema.decodeUnknownOption(RequestedFieldsSchema)(requestedSchema), (schema) =>
    Array.some(Record.toEntries(schema.properties ?? {}), ([name, field]) =>
      isSensitiveInputField(name, field),
    ),
  );

const boundedSchema = (requestedSchema: unknown) =>
  JSON.stringify(requestedSchema ?? {}).length <= MCP_INPUT_SCHEMA_MAX_CHARS;

const askable = ({ method, params }: InputRequest) =>
  method === ELICITATION_METHOD &&
  (params?.mode ?? "form") === "form" &&
  boundedSchema(params?.requestedSchema) &&
  !asksForSecrets(params?.requestedSchema);

export interface InputRequiredErrorOptions {
  readonly connectorId: string;
  readonly tool: string;
  readonly result: InputRequiredResult;
}

export const inputRequiredError = ({ connectorId, tool, result }: InputRequiredErrorOptions) => {
  const entries = Record.toEntries(result.inputRequests ?? {});
  const requests = Array.filterMap(entries, ([key, request]) =>
    pipe(
      Schema.decodeUnknownOption(InputRequestSchema)(request),
      Option.filter(askable),
      Option.map(({ method, params }) => ({
        key,
        method,
        mode: "form" as const,
        ...Option.match(Option.fromNullable(params?.message), {
          onNone: () => ({}),
          onSome: (message) => ({ message: message.slice(0, MCP_INPUT_MESSAGE_MAX_CHARS) }),
        }),
        ...Option.match(Option.fromNullable(params?.requestedSchema), {
          onNone: () => ({}),
          onSome: (requestedSchema) => ({ requestedSchema }),
        }),
      })),
    ),
  );

  return requests.length === entries.length && requests.length <= MCP_INPUT_REQUESTS_MAX
    ? new McpInputRequiredError({ connectorId, tool, requestState: result.requestState, requests })
    : new McpTransportError({ connectorId, reason: "Blocked" });
};
