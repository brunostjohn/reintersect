import { Option, pipe, Stream } from "effect";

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

export const toSSEStream = <T, E = unknown>(stream: Stream.Stream<T, E>) =>
  pipe(
    stream,
    Stream.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`),
    toUint8Stream,
  );
