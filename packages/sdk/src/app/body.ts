import { Chunk, Effect, Stream } from "effect";
import { ReintersectAppDeliveryInvalidError } from "./errors";

const MAX_BODY_BYTES = 1_048_576;

interface CollectedBody {
  readonly size: number;
  readonly parts: Chunk.Chunk<Uint8Array<ArrayBuffer>>;
}

const EMPTY_BODY: CollectedBody = { size: 0, parts: Chunk.empty() };

export const bodyTooLarge = () =>
  new ReintersectAppDeliveryInvalidError({
    message: "The request body is too large.",
    reason: "too-large",
  });

export const declaredTooLarge = (headers: Headers) =>
  Number(headers.get("content-length") ?? 0) > MAX_BODY_BYTES;

const toBytes = (chunk: Uint8Array | string) =>
  typeof chunk === "string" ? new TextEncoder().encode(chunk) : new Uint8Array(chunk);

const collectParts = <E>(chunks: Stream.Stream<Uint8Array | string, E>) =>
  Stream.runFoldEffect(Stream.map(chunks, toBytes), EMPTY_BODY, (collected, chunk) =>
    collected.size + chunk.byteLength > MAX_BODY_BYTES
      ? Effect.fail(bodyTooLarge())
      : Effect.succeed({
          size: collected.size + chunk.byteLength,
          parts: Chunk.append(collected.parts, chunk),
        }),
  ).pipe(Effect.map(({ parts }) => Chunk.toReadonlyArray(parts)));

const decodeText = (parts: ReadonlyArray<Uint8Array<ArrayBuffer>>) => {
  const decoder = new TextDecoder();

  return [...parts.map((part) => decoder.decode(part, { stream: true })), decoder.decode()].join(
    "",
  );
};

export const collectBody = <E>(chunks: Stream.Stream<Uint8Array | string, E>) =>
  Effect.map(collectParts(chunks), (parts) => new Blob(parts.slice()));

export const collectText = <E>(chunks: Stream.Stream<Uint8Array | string, E>) =>
  Effect.map(collectParts(chunks), decodeText);
