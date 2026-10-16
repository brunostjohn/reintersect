import { Array, Effect, Stream } from "effect";

interface CappedChunks {
  readonly chunks: ReadonlyArray<Uint8Array>;
  readonly size: number;
  readonly truncated: boolean;
}

const EMPTY_CHUNKS: CappedChunks = { chunks: [], size: 0, truncated: false };

const concatBytes = ({ chunks, size }: CappedChunks) => {
  const bytes = new Uint8Array(size);

  Array.reduce(chunks, 0, (offset, chunk) => {
    bytes.set(chunk, offset);
    return offset + chunk.byteLength;
  });

  return bytes;
};

export const readCappedBody = <E, R>(stream: Stream.Stream<Uint8Array, E, R>, limitBytes: number) =>
  Stream.runFoldWhile(
    stream,
    EMPTY_CHUNKS,
    ({ truncated }) => !truncated,
    (body, chunk): CappedChunks => {
      const size = body.size + chunk.byteLength;

      return size <= limitBytes
        ? { chunks: Array.append(body.chunks, chunk), size, truncated: false }
        : {
            chunks: Array.append(body.chunks, chunk.subarray(0, limitBytes - body.size)),
            size: limitBytes,
            truncated: true,
          };
    },
  ).pipe(Effect.map((body) => ({ bytes: concatBytes(body), truncated: body.truncated })));
