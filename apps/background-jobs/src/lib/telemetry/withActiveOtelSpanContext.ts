import * as OtelTracer from "@effect/opentelemetry/Tracer";
import * as OtelApi from "@opentelemetry/api";
import { type Effect, Option } from "effect";

export const withActiveOtelSpanContext = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Option.match(Option.fromNullable(OtelApi.trace.getSpanContext(OtelApi.context.active())), {
    onNone: () => effect,
    onSome: (spanContext) => OtelTracer.withSpanContext(effect, spanContext),
  });
