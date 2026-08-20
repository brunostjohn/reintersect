import { Duration, Option, pipe, Schedule, Stream } from "effect";

export const SSE_HEARTBEAT_INTERVAL = Duration.seconds(5);

const SSE_HEARTBEAT_FRAME = ":\n\n";

export const toUint8Stream = <E, T extends string | undefined | Option.Option<string> = string>(
  stream: Stream.Stream<T, E>,
) => {
  const textEncoder = new TextEncoder();

  return pipe(
    stream,
    Stream.map((chunk): Option.Option<string> => {
      if (Option.isOption(chunk)) return chunk;
      if (chunk === undefined) return Option.none<string>();
      if (typeof chunk !== "string") return Option.none<string>();

      return Option.some(chunk);
    }),
    Stream.filter(Option.isSome),
    Stream.map((chunk) => textEncoder.encode(chunk.value)),
  );
};

export const frameNdjson = (payload: string) => `${payload}\n`;

export const ndjsonLines = <E, R>(stream: Stream.Stream<string, E, R>) =>
  pipe(
    stream,
    Stream.splitLines,
    Stream.filter((line) => line.length > 0),
  );

const sseHeartbeat = Stream.repeatValue(SSE_HEARTBEAT_FRAME).pipe(
  Stream.schedule(Schedule.spaced(SSE_HEARTBEAT_INTERVAL)),
);

export const toSSEStream = <T, E = unknown>(stream: Stream.Stream<T, E>) =>
  pipe(
    stream,
    Stream.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`),
    Stream.merge(sseHeartbeat, { haltStrategy: "left" }),
    toUint8Stream,
  );
