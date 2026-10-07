import { Effect, Option, pipe, Schema, Tracer } from "effect";

const TraceIdSchema = Schema.String.pipe(Schema.pattern(/^(?!0{32}$)[0-9a-f]{32}$/u));
const SpanIdSchema = Schema.String.pipe(Schema.pattern(/^(?!0{16}$)[0-9a-f]{16}$/u));

export const TraceContextSchema = Schema.Struct({
  traceId: TraceIdSchema,
  spanId: SpanIdSchema,
  sampled: Schema.Boolean,
});

export type TraceContext = typeof TraceContextSchema.Type;

export const currentTraceContext = Effect.option(Effect.currentSpan).pipe(
  Effect.map(
    Option.flatMap(({ sampled, spanId, traceId }) =>
      Schema.decodeUnknownOption(TraceContextSchema)({ sampled, spanId, traceId }),
    ),
  ),
);

export const traceContextLinks = (input: unknown): ReadonlyArray<Tracer.SpanLink> =>
  pipe(
    Schema.decodeUnknownOption(TraceContextSchema)(input),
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

export const withLinkedRootSpan =
  (name: string) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const parent = yield* currentTraceContext;

      return yield* self.pipe(
        Effect.withSpan(name, {
          root: true,
          links: traceContextLinks(Option.getOrUndefined(parent)),
        }),
      );
    });
