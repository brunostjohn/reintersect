import type { StagedApiShape } from "./types";
import { it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { afterEach, describe, expect, vi } from "vitest";
import {
  StagedApi,
  StagedMessageGone,
  StagedRequestRejected,
  StagedRequestUnreachable,
  stagedApiLayer,
} from "./stagedApi";

const ORIGIN = "https://api.reintersect.test";

const DECK = {
  localId: "local-deck",
  kind: "file" as const,
  blob: new Blob(["pdf"], { type: "application/pdf" }),
  fileName: "Launch deck.pdf",
  mimeType: "application/pdf",
  fileSize: 3,
};

const stubFetch = (respond: (url: string | URL, init: RequestInit) => Promise<Response>) => {
  const fetch = vi.fn(respond);

  vi.stubGlobal("fetch", fetch);

  return fetch;
};

const withApi = <A, E>(use: (api: StagedApiShape) => Effect.Effect<A, E>) =>
  Effect.flatMap(StagedApi, use).pipe(Effect.provide(stagedApiLayer(ORIGIN)));

afterEach(() => vi.unstubAllGlobals());

describe("stagedApiLayer", () => {
  it.effect("streams the file with the session cookie, reports progress and returns its id", () =>
    Effect.gen(function* () {
      const sent: string[] = [];
      const fetch = stubFetch(async (_url, request) => {
        sent.push(await new Response(request.body).text());

        return Response.json({ id: "upload-deck" });
      });
      const progress: number[] = [];

      const id = yield* withApi((api) =>
        api.upload({
          file: DECK,
          product: "pwa",
          onProgress: (value) => Effect.sync(() => progress.push(value)),
        }),
      );
      const [url, init] = fetch.mock.calls[0] ?? [];

      expect(id).toBe("upload-deck");
      expect(String(url)).toBe(`${ORIGIN}/files/upload`);
      expect(init).toMatchObject({ method: "POST", credentials: "include", duplex: "half" });
      expect(init?.body).toBeInstanceOf(ReadableStream);
      expect(sent[0]).toContain('filename="Launch deck.pdf"');
      expect(progress.at(-1)).toBe(100);
    }),
  );

  it.effect("sends a plain form when the server wants a length for a streamed body", () =>
    Effect.gen(function* () {
      const fetch = stubFetch((_url, request) =>
        Promise.resolve(
          request.body instanceof ReadableStream
            ? new Response(null, { status: 411 })
            : Response.json({ id: "upload-deck" }),
        ),
      );

      const id = yield* withApi((api) =>
        api.upload({ file: DECK, product: "pwa", onProgress: () => Effect.void }),
      );

      expect(id).toBe("upload-deck");
      expect(fetch.mock.calls.map(([, init]) => init.body instanceof FormData)).toEqual([
        false,
        true,
      ]);
    }),
  );

  it.effect("falls back to a plain form when the connection can't stream a body", () =>
    Effect.gen(function* () {
      const fetch = stubFetch((_url, init) =>
        init.body instanceof ReadableStream
          ? Promise.reject(new TypeError("Failed to fetch"))
          : Promise.resolve(Response.json({ id: "upload-deck" })),
      );
      const request = { file: DECK, product: "pwa", onProgress: () => Effect.void };

      const ids = yield* withApi((api) => Effect.zip(api.upload(request), api.upload(request)));

      expect(ids).toEqual(["upload-deck", "upload-deck"]);
      expect(fetch.mock.calls.map(([, init]) => init.body instanceof FormData)).toEqual([
        false,
        true,
        true,
      ]);
    }),
  );

  it.effect("publishes the content with the DM conversation ids", () =>
    Effect.gen(function* () {
      const fetch = stubFetch(() => Promise.resolve(Response.json({ published: true })));

      yield* withApi((api) =>
        api.publish({
          messageId: "message-1",
          kind: "direct",
          content: { type: "doc", content: [] },
          conversationIds: { conversationId: "conv-a", reverseConversationId: "conv-b" },
          product: "web",
        }),
      );

      const [url, init] = fetch.mock.calls[0] ?? [];

      expect(String(url)).toBe(`${ORIGIN}/chat/staged/message-1/publish`);
      const body = yield* Effect.promise(() => new Response(init?.body).json());

      expect(body).toEqual({
        kind: "direct",
        content: { type: "doc", content: [] },
        conversationId: "conv-a",
        reverseConversationId: "conv-b",
      });
    }),
  );

  it.effect("sends the failed uploads' local ids to the message's failed route", () =>
    Effect.gen(function* () {
      const fetch = stubFetch(() => Promise.resolve(Response.json({ marked: true })));

      yield* withApi((api) =>
        api.markFailed({ messageId: "message-1", failedLocalIds: ["local-deck"], product: "web" }),
      );

      const [url, init] = fetch.mock.calls[0] ?? [];

      expect(String(url)).toBe(`${ORIGIN}/chat/staged/message-1/failed`);
      expect(init).toMatchObject({ method: "POST", credentials: "include" });
      const body = yield* Effect.promise(() => new Response(init?.body).json());

      expect(body).toEqual({ failedLocalIds: ["local-deck"] });
    }),
  );

  it.effect.each([
    { status: 404, failure: new StagedMessageGone() },
    { status: 400, failure: new StagedRequestRejected({ status: 400 }) },
    { status: 402, failure: new StagedRequestRejected({ status: 402 }) },
    { status: 401, failure: new StagedRequestUnreachable() },
    { status: 503, failure: new StagedRequestUnreachable() },
  ])("reads a $status publish answer as its failure", ({ status, failure }) =>
    Effect.gen(function* () {
      stubFetch(() => Promise.resolve(Response.json({}, { status })));

      const exit = yield* Effect.exit(
        withApi((api) =>
          api.publish({
            messageId: "message-1",
            kind: "circle",
            content: { type: "doc", content: [] },
            conversationIds: undefined,
            product: "web",
          }),
        ),
      );

      expect(exit).toEqual(Exit.fail(failure));
    }),
  );

  it.effect("treats a dropped connection as unreachable", () =>
    Effect.gen(function* () {
      stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));

      const exit = yield* Effect.exit(
        withApi((api) => api.drop({ messageId: "message-1", product: "web" })),
      );

      expect(exit).toEqual(Exit.fail(new StagedRequestUnreachable()));
    }),
  );
});
