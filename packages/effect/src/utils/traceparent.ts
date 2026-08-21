import { Option, pipe, Schema, Tracer } from "effect";

const TRACEPARENT_PATTERN =
  /^(?!ff)[0-9a-f]{2}-(?!0{32}-)([0-9a-f]{32})-(?!0{16}-)([0-9a-f]{16})-([0-9a-f]{2})(?:-.*)?$/u;

export const externalSpanFromTraceparent = (value: unknown) =>
  pipe(
    Schema.decodeUnknownOption(Schema.String)(value),
    Option.flatMapNullable((traceparent) => TRACEPARENT_PATTERN.exec(traceparent)),
    Option.map(([, traceId, spanId, flags]) =>
      Tracer.externalSpan({ traceId, spanId, sampled: Number.parseInt(flags, 16) % 2 === 1 }),
    ),
  );
