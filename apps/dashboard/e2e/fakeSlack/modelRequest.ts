import { Array, Option, Order, pipe, Record, Schema } from "effect";

const TextParts = Schema.transform(
  Schema.Array(Schema.Struct({ text: Schema.optional(Schema.String) })),
  Schema.String,
  {
    strict: true,
    decode: (parts) => Array.map(parts, (part) => part.text ?? "").join(""),
    encode: (text) => [{ text }],
  },
);

const JsonSchemaShape = Schema.Struct({
  properties: Schema.optionalWith(Schema.Record({ key: Schema.String, value: Schema.Unknown }), {
    nullable: true,
  }),
});

export const ChatCompletionRequest = Schema.Struct({
  model: Schema.String,
  stream: Schema.optionalWith(Schema.Boolean, { nullable: true, default: () => false }),
  messages: Schema.Array(
    Schema.Struct({
      role: Schema.String,
      content: Schema.optionalWith(Schema.Union(Schema.String, TextParts), { nullable: true }),
    }),
  ),
  response_format: Schema.optionalWith(
    Schema.Struct({
      json_schema: Schema.optionalWith(
        Schema.Struct({
          name: Schema.String,
          schema: Schema.optionalWith(JsonSchemaShape, { nullable: true }),
        }),
        { nullable: true },
      ),
    }),
    { nullable: true },
  ),
});

export type ChatCompletionRequest = typeof ChatCompletionRequest.Type;

export const promptText = (request: ChatCompletionRequest) =>
  pipe(
    Array.findLast(request.messages, (message) => message.role === "user"),
    Option.flatMapNullable((message) => message.content),
    Option.getOrElse(() => ""),
  );

export const schemaName = (request: ChatCompletionRequest) =>
  request.response_format?.json_schema?.name;

const ArrayOfObjects = Schema.Struct({
  items: Schema.Struct({
    properties: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
  }),
});

export const schemaItemKeys = (request: ChatCompletionRequest, property: string) =>
  pipe(
    Option.fromNullable(request.response_format?.json_schema?.schema?.properties),
    Option.flatMap(Record.get(property)),
    Option.flatMap(Schema.decodeUnknownOption(ArrayOfObjects)),
    Option.map(({ items }) => Record.keys(items.properties)),
    Option.getOrElse(Array.empty<string>),
    Array.sort(Order.string),
  );

export const schemaKeys = (request: ChatCompletionRequest) =>
  pipe(
    Option.fromNullable(request.response_format?.json_schema?.schema?.properties),
    Option.map(Record.keys),
    Option.getOrElse(Array.empty<string>),
    Array.sort(Order.string),
  );
