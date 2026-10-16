import type { ReadyApp } from "./appChecks";
import type { AnyApp } from "./appTypes";
import { Array, Effect, Fiber, Option, Predicate, Record, Stream } from "effect";
import { bodyTooLarge, collectBody, declaredTooLarge } from "./body";

export interface NodeRequestLike extends AsyncIterable<Uint8Array | string> {
  readonly method?: string | undefined;
  readonly url?: string | undefined;
  readonly headers: Readonly<Record<string, string | ReadonlyArray<string> | undefined>>;
}

export interface NodeResponseLike {
  statusCode: number;
  readonly headersSent: boolean;
  readonly writableFinished: boolean;
  setHeader(name: string, value: string | ReadonlyArray<string>): unknown;
  flushHeaders(): unknown;
  write(chunk: Uint8Array): boolean;
  end(): unknown;
  once(event: "close" | "drain", listener: () => void): unknown;
  off(event: "drain", listener: () => void): unknown;
}

export type NodeHandler = (request: NodeRequestLike, response: NodeResponseLike) => void;

const BODYLESS_METHODS = ["GET", "HEAD"];

const SET_COOKIE = "set-cookie";

const webHeaders = (request: NodeRequestLike) =>
  new Headers(
    Array.flatMap(Record.toEntries(request.headers), ([name, value]) =>
      Array.map(
        value === undefined ? [] : Array.ensure(value),
        (entry) => [name, entry] as [string, string],
      ),
    ),
  );

const readBody = (request: NodeRequestLike, headers: Headers) =>
  declaredTooLarge(headers)
    ? Effect.fail(bodyTooLarge())
    : collectBody(Stream.fromAsyncIterable(request, (cause) => cause));

const webRequest = (request: NodeRequestLike) =>
  Effect.gen(function* () {
    const method = request.method ?? "GET";
    const headers = webHeaders(request);
    const body = Array.contains(BODYLESS_METHODS, method)
      ? undefined
      : yield* readBody(request, headers);
    const url = new URL(request.url ?? "/", "http://localhost");

    return (signal: AbortSignal) =>
      new Request(url, {
        method,
        headers,
        signal,
        ...(body === undefined || body.size === 0 ? {} : { body }),
      });
  });

const writeHead = (response: NodeResponseLike, result: Response) =>
  Effect.sync(() => {
    const cookies = result.headers.getSetCookie();

    response.statusCode = result.status;
    for (const [name, value] of result.headers) {
      if (name !== SET_COOKIE) response.setHeader(name, value);
    }
    if (Array.isNonEmptyReadonlyArray(cookies)) response.setHeader(SET_COOKIE, cookies);
  });

const writeChunk = (response: NodeResponseLike, chunk: Uint8Array) =>
  Effect.async<void>((resume) => {
    if (response.write(chunk)) return resume(Effect.void);

    const drained = () => resume(Effect.void);

    response.once("drain", drained);
    return Effect.sync(() => response.off("drain", drained));
  });

const writeBody = (response: NodeResponseLike, result: Response) =>
  Option.match(Option.fromNullable(result.body), {
    onNone: () => Effect.void,
    onSome: (body) =>
      Effect.sync(() => response.flushHeaders()).pipe(
        Effect.zipRight(
          Stream.runForEach(
            Stream.fromReadableStream({ evaluate: () => body, onError: (cause) => cause }),
            (chunk) => writeChunk(response, chunk),
          ),
        ),
      ),
  });

const writeResponse = (response: NodeResponseLike, result: Response) =>
  writeHead(response, result).pipe(
    Effect.zipRight(writeBody(response, result)),
    Effect.zipRight(Effect.sync(() => response.end())),
  );

const failed = (response: NodeResponseLike) =>
  Effect.sync(() => {
    if (!response.headersSent) response.statusCode = 500;
    response.end();
  });

export function toNodeHandler<A extends AnyApp>(app: ReadyApp<A>): NodeHandler;
export function toNodeHandler(app: unknown): NodeHandler {
  const fetch = Predicate.hasProperty(app, "fetch") ? app.fetch : undefined;

  if (!Predicate.isFunction(fetch))
    throw new TypeError("toNodeHandler needs an app from createReintersectApp().");
  return (request, response) => {
    const aborted = new AbortController();
    const fiber = Effect.runFork(
      webRequest(request).pipe(
        Effect.flatMap((incoming) =>
          Effect.tryPromise((): Promise<Response> => fetch.call(app, incoming(aborted.signal))),
        ),
        Effect.flatMap((result) => writeResponse(response, result)),
        Effect.catchAll((error) =>
          Effect.logError("Reintersect node adapter failed", error).pipe(
            Effect.zipRight(failed(response)),
          ),
        ),
      ),
    );

    response.once("close", () => {
      if (response.writableFinished) return;

      aborted.abort();
      Effect.runFork(Fiber.interrupt(fiber));
    });
  };
}
