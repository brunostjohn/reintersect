import { Headers as EffectHeaders, HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { GenericError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { extractHeaders } from "#utils/headers";

describe("extractHeaders", () => {
  it.effect("mirrors a bearer token into Cookie when no Cookie header is present", () =>
    Effect.gen(function* () {
      const headers = yield* extractHeaders(
        EffectHeaders.fromInput({
          authorization: "Bearer better-auth.session_token=abc.def",
        }),
      );

      expect(headers.get("cookie")).toBe("better-auth.session_token=abc.def");
      expect(headers.get("authorization")).toBe("Bearer better-auth.session_token=abc.def");
    }),
  );

  it.effect("never clobbers an existing Cookie header with the bearer value", () =>
    Effect.gen(function* () {
      const headers = yield* extractHeaders(
        EffectHeaders.fromInput({
          authorization: "Bearer better-auth.session_token=from-bearer",
          cookie: "better-auth.session_token=real-session",
        }),
      );

      expect(headers.get("cookie")).toBe("better-auth.session_token=real-session");
    }),
  );

  it.effect("leaves non-bearer Authorization headers alone", () =>
    Effect.gen(function* () {
      const headers = yield* extractHeaders(
        EffectHeaders.fromInput({ authorization: "Basic dXNlcjpwYXNz" }),
      );

      expect(headers.get("cookie")).toBeNull();
    }),
  );

  it.effect("applies the bridge to headers taken from the request context", () =>
    Effect.gen(function* () {
      const headers = yield* extractHeaders().pipe(
        Effect.provideService(
          HttpServerRequest.HttpServerRequest,
          HttpServerRequest.fromWeb(
            new Request("http://localhost/zero/push", {
              headers: { authorization: "Bearer better-auth.session_token=zero" },
            }),
          ),
        ),
      );

      expect(headers.get("cookie")).toBe("better-auth.session_token=zero");
    }),
  );

  it.effect("fails when neither a request context nor fallback headers exist", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(extractHeaders());

      expect(exit).toStrictEqual(Exit.fail(new GenericError({ message: "Failed to get headers" })));
    }),
  );
});
