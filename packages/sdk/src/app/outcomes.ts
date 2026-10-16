import { Effect, Schema } from "effect";
import { ReintersectAppSchemaRejectedError } from "./errors";

const ToneSchema = Schema.Literal("neutral", "info", "success", "warning", "danger");

export const NoticeSchema = Schema.Union(
  Schema.String,
  Schema.Struct({ tone: ToneSchema, text: Schema.String }),
);

export const ActionOutcomeSchema = Schema.Struct({
  state: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
  notice: Schema.optional(NoticeSchema),
  fieldErrors: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.String })),
  openUrl: Schema.optional(Schema.String),
  final: Schema.optional(
    Schema.Union(Schema.Literal(true), Schema.Struct({ summary: Schema.optional(Schema.String) })),
  ),
  notify: Schema.optional(
    Schema.Array(Schema.Struct({ memberId: Schema.String, text: Schema.String })),
  ),
  revalidate: Schema.optional(Schema.Boolean),
  options: Schema.optional(
    Schema.Array(
      Schema.Struct({
        value: Schema.String,
        label: Schema.String,
        description: Schema.optional(Schema.String),
      }),
    ),
  ),
});

export type ActionOutcome = typeof ActionOutcomeSchema.Type;

export const decodeOutcome = <A, I>(schema: Schema.Schema<A, I>, value: unknown, handler: string) =>
  Schema.decodeUnknown(schema)(value ?? {}).pipe(
    Effect.mapError(
      (error) =>
        new ReintersectAppSchemaRejectedError({
          message: `${handler} returned an unexpected result.`,
          target: "result",
          issues: [error.message],
        }),
    ),
  );

export const wireNotice = (notice: ActionOutcome["notice"]) =>
  typeof notice === "string" ? { tone: "neutral" as const, text: notice } : notice;

export const wireFinal = (final: ActionOutcome["final"]) => (final === true ? {} : final);

export const encodeResult = <A, I>(schema: Schema.Schema<A, I>, value: unknown, handler: string) =>
  Schema.encodeUnknown(schema)(value).pipe(
    Effect.mapError(
      (error) =>
        new ReintersectAppSchemaRejectedError({
          message: `${handler} produced a result Reintersect cannot accept.`,
          target: "result",
          issues: [error.message],
        }),
    ),
  );
