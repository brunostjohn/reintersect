import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";
import { ReintersectClient } from "./client";
import { createReintersectClient } from "./promiseClient";
import { Reintersect } from "./service";

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });

const textResponse = (status: number, body: string) =>
  new Response(body, {
    headers: { "content-type": "application/json" },
    status,
  });

const responseFetch = (makeResponse: () => Response) =>
  vi.fn<typeof fetch>(() => Promise.resolve(makeResponse()));

const getCircleFailure = (makeResponse: () => Response) =>
  Effect.gen(function* () {
    const reintersect = yield* Reintersect;

    return yield* reintersect.circles.get({ slug: "missing" }).pipe(Effect.flip);
  }).pipe(
    Effect.provide(
      ReintersectClient.layer({
        apiKey: "rei_test",
        baseUrl: "https://example.com",
        fetch: responseFetch(makeResponse),
      }),
    ),
  );

describe("SDK response errors", () => {
  it.effect("preserves known API errors", () =>
    Effect.gen(function* () {
      const error = yield* getCircleFailure(() =>
        jsonResponse(404, {
          _tag: "ReintersectApiCircleNotFoundError",
          message: "Circle not found.",
          path: [],
          slug: "missing",
        }),
      );

      expect(error).toMatchObject({
        _tag: "ReintersectApiCircleNotFoundError",
        message: "Circle not found.",
        path: [],
        slug: "missing",
      });
    }),
  );

  it.effect("sanitizes unknown error tags at known statuses", () =>
    Effect.gen(function* () {
      const error = yield* getCircleFailure(() =>
        jsonResponse(404, {
          _tag: "FutureCircleError",
          message: "private server detail",
          path: ["private", "path"],
          cause: { secret: true },
        }),
      );

      expect(error).toMatchObject({
        _tag: "ReintersectApiUnknownError",
        message: "Reintersect returned an unrecognized API error.",
        path: [],
        status: 404,
      });
      expect(error).not.toHaveProperty("cause");
      expect(error).not.toHaveProperty("body");
      expect(JSON.stringify(error)).not.toContain("FutureCircleError");
      expect(JSON.stringify(error)).not.toContain("private server detail");
    }),
  );

  it.effect("keeps malformed successful responses as invalid-response failures", () =>
    Effect.gen(function* () {
      const error = yield* getCircleFailure(() => textResponse(200, "{"));

      expect(error).toMatchObject({
        _tag: "ReintersectSdkInvalidResponseError",
        reason: "invalid-body",
      });
    }),
  );

  it.effect("keeps response statuses isolated between concurrent requests", () => {
    const fetchImplementation = vi.fn<typeof fetch>((input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      return Promise.resolve(
        request.url.endsWith("/future-error")
          ? jsonResponse(404, { _tag: "FutureCircleError" })
          : textResponse(200, "{"),
      );
    });

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      const [unknownError, invalidResponseError] = yield* Effect.all(
        [
          reintersect.circles.get({ slug: "future-error" }).pipe(Effect.flip),
          reintersect.circles.get({ slug: "invalid-success" }).pipe(Effect.flip),
        ],
        { concurrency: "unbounded" },
      );

      expect(unknownError).toMatchObject({
        _tag: "ReintersectApiUnknownError",
        status: 404,
      });
      expect(invalidResponseError).toMatchObject({
        _tag: "ReintersectSdkInvalidResponseError",
        reason: "invalid-body",
      });
    }).pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: "rei_test",
          baseUrl: "https://example.com",
          fetch: fetchImplementation,
        }),
      ),
    );
  });

  it("returns unknown statuses through the async result error", async () => {
    const client = createReintersectClient({
      apiKey: "rei_test",
      baseUrl: "https://example.com",
      fetch: responseFetch(() =>
        jsonResponse(418, {
          _tag: "FutureServerError",
          message: "private server detail",
          cause: "private cause",
        }),
      ),
    });

    const result = await client.circles.get({ slug: "missing" });
    await client.close();

    expect(result).toEqual({
      data: null,
      error: expect.objectContaining({
        _tag: "ReintersectApiUnknownError",
        message: "Reintersect returned an unrecognized API error.",
        path: [],
        status: 418,
      }),
    });
    expect(result.error).not.toHaveProperty("cause");
    expect(result.error).not.toHaveProperty("body");
    expect(JSON.stringify(result.error)).not.toContain("FutureServerError");
    expect(JSON.stringify(result.error)).not.toContain("private server detail");
  });

  it.effect("keeps signed download status failures as SDK invalid responses", () => {
    const fetchImplementation = vi.fn<typeof fetch>((input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      if (request.url === "https://storage.example.com/file") {
        return Promise.resolve(new Response("missing", { status: 404 }));
      }

      return Promise.resolve(
        jsonResponse(200, {
          id: "file-id",
          name: "file.txt",
          mimeType: "text/plain",
          size: 7,
          downloadUrl: "https://storage.example.com/file",
          downloadUrlExpiresAt: "2026-07-31T20:00:00.000Z",
        }),
      );
    });

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      const error = yield* reintersect.files.download({ fileId: "file-id" }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectSdkInvalidResponseError",
        reason: "unexpected-status",
        status: 404,
      });
      expect(fetchImplementation).toHaveBeenCalledTimes(2);
    }).pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: "rei_test",
          baseUrl: "https://example.com",
          fetch: fetchImplementation,
        }),
      ),
    );
  });
});
