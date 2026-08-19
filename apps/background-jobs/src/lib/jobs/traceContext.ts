import { Effect, Option, pipe, Schema, Tracer } from "effect";

const TraceIdSchema = Schema.String.pipe(Schema.pattern(/^(?!0{32}$)[0-9a-f]{32}$/u));
const SpanIdSchema = Schema.String.pipe(Schema.pattern(/^(?!0{16}$)[0-9a-f]{16}$/u));

export const JobTraceContextSchema = Schema.Struct({
  traceId: TraceIdSchema,
  spanId: SpanIdSchema,
  sampled: Schema.Boolean,
});

export type JobTraceContext = typeof JobTraceContextSchema.Type;

export const currentJobTraceContext = Effect.option(Effect.currentSpan).pipe(
  Effect.map(
    Option.map(({ sampled, spanId, traceId }): JobTraceContext => ({ sampled, spanId, traceId })),
  ),
);

export const jobTraceLinks = (input: unknown): ReadonlyArray<Tracer.SpanLink> =>
  pipe(
    Schema.decodeUnknownOption(JobTraceContextSchema)(input),
    Option.match({
      onNone: () => [],
      onSome: (traceContext) => [
        {
          _tag: "SpanLink" as const,
          attributes: {},
          span: Tracer.externalSpan(traceContext),
        },
      ],
    }),
  );
