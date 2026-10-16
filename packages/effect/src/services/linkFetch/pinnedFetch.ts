import type { IncomingMessage } from "node:http";
import type { LookupFunction } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { pipeline, type Readable, type Transform } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { Array, Effect, Either, identity, Option, Record, Stream } from "effect";

const NULL_BODY_STATUSES: ReadonlyArray<number> = [101, 103, 204, 205, 304];

const DEFAULT_ACCEPT_ENCODING = "identity";

const DECODERS: Record.ReadonlyRecord<string, () => Transform> = {
  gzip: createGunzip,
  "x-gzip": createGunzip,
  deflate: createInflate,
  br: createBrotliDecompress,
};

const pinnedLookup =
  (addresses: Array.NonEmptyReadonlyArray<string>): LookupFunction =>
  (_hostname, options, callback) => {
    const entries = Array.map(addresses, (address) => ({ address, family: isIP(address) }));

    if (options.all) return callback(null, entries);

    const [first] = entries;

    callback(null, first.address, first.family);
  };

const decodedBody = (incoming: IncomingMessage) =>
  Option.fromNullable(incoming.headers["content-encoding"]?.trim().toLowerCase()).pipe(
    Option.flatMap((encoding) => Record.get(DECODERS, encoding)),
    Option.match({
      onNone: (): Readable => incoming,
      onSome: (decoder) => pipeline(incoming, decoder(), () => undefined),
    }),
  );

const responseOf = (incoming: IncomingMessage, method: string) => {
  const status = incoming.statusCode ?? 0;
  const headers = new Headers(
    Array.map(Array.chunksOf(incoming.rawHeaders, 2), ([name, value = ""]): [string, string] => [
      name,
      value,
    ]),
  );
  const init = { status, statusText: incoming.statusMessage, headers };

  if (method === "HEAD" || Array.contains(NULL_BODY_STATUSES, status)) {
    incoming.resume();

    return new Response(null, init);
  }

  return new Response(
    Stream.fromAsyncIterable(decodedBody(incoming), identity).pipe(Stream.toReadableStream()),
    init,
  );
};

export const fetchPinnedTo = (addresses: Array.NonEmptyReadonlyArray<string>) =>
  Object.assign(
    (input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const request = new Request(input, init);
        const { signal } = request;

        if (signal.aborted) {
          reject(signal.reason);
          return;
        }

        const url = new URL(request.url);
        const send = url.protocol === "https:" ? httpsRequest : httpRequest;
        const outgoing = send(
          url,
          {
            method: request.method,
            headers: {
              "accept-encoding": DEFAULT_ACCEPT_ENCODING,
              ...Object.fromEntries(request.headers),
            },
            lookup: pinnedLookup(addresses),
            agent: false,
          },
          (incoming) => {
            const abortBody = () => incoming.destroy(signal.reason);

            signal.addEventListener("abort", abortBody, { once: true });
            incoming.on("close", () => signal.removeEventListener("abort", abortBody));

            Either.match(
              Either.try(() => responseOf(incoming, request.method)),
              {
                onLeft: (error) => {
                  incoming.destroy();
                  reject(error);
                },
                onRight: resolve,
              },
            );
          },
        );
        const abort = () => {
          outgoing.destroy(signal.reason);
          reject(signal.reason);
        };

        signal.addEventListener("abort", abort, { once: true });
        outgoing.on("close", () => signal.removeEventListener("abort", abort));
        outgoing.on("error", reject);

        if (request.body === null) {
          outgoing.end();
          return;
        }

        void request.arrayBuffer().then((bytes) => {
          outgoing.setHeader("content-length", bytes.byteLength);
          outgoing.end(Buffer.from(bytes));
        }, reject);
      }),
    { preconnect: () => undefined },
  );

export class PinnedFetch extends Effect.Service<PinnedFetch>()(
  "@reintersect/effect/services/PinnedFetch",
  { succeed: { to: fetchPinnedTo } },
) {}
