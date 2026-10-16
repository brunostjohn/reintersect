import { describe, expect, it } from "@effect/vitest";
import { reintersectAppDispatchCanonicalString } from "@reintersect/api/apps/runtime";
import { ConfigProvider, Effect, TestClock } from "effect";
import { AppDispatchSigner } from "#services/apps/signing/dispatchSigner";

const DISPATCH_KEY = Buffer.alloc(32, 7).toString("base64");
const CALLBACK_KEY = Buffer.alloc(32, 8).toString("base64");
const NOW_SECONDS = 1_790_000_000;

const REQUEST = {
  method: "post",
  path: "/i/install_1/reintersect?attempt=1",
  webhookId: "msg_2mJ8Zr4Q",
  timestamp: String(NOW_SECONDS),
  target: "app_app1_v3",
};

const GOLDEN_CANONICAL =
  "POST\n/i/install_1/reintersect?attempt=1\nmsg_2mJ8Zr4Q\n1790000000\napp_app1_v3";
const GOLDEN_SIGNATURE = "4HT0FsqFPeqQ+/qp/TM0eUVbSUAOewchC91E0X0HtO8=";

const withKeys = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  keys: ReadonlyArray<readonly [string, string]> = [
    ["APP_DISPATCH_HMAC_KEY", DISPATCH_KEY],
    ["APP_RUNTIME_CALLBACK_KEY", CALLBACK_KEY],
  ],
) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_SECONDS * 1000);

    return yield* effect;
  }).pipe(
    Effect.provide(AppDispatchSigner.Default),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map(keys))),
  );

describe("AppDispatchSigner", () => {
  it.effect("signs the canonical dispatch string to the shared golden vector", () =>
    withKeys(
      Effect.gen(function* () {
        const signer = yield* AppDispatchSigner;

        const headers = signer.dispatchHeaders(REQUEST);

        expect(reintersectAppDispatchCanonicalString(REQUEST)).toBe(GOLDEN_CANONICAL);
        expect(headers).toEqual({
          "webhook-id": REQUEST.webhookId,
          "webhook-timestamp": REQUEST.timestamp,
          "reintersect-dispatch": GOLDEN_SIGNATURE,
          "reintersect-dispatch-target": REQUEST.target,
        });
      }),
    ),
  );

  it.effect("verifies each direction only with its own key", () =>
    withKeys(
      Effect.gen(function* () {
        const signer = yield* AppDispatchSigner;

        const dispatch = signer.dispatchHeaders(REQUEST);
        const callback = signer.callbackHeaders(REQUEST);
        const request = { method: "POST", path: REQUEST.path };

        const verifiedDispatch = yield* signer.verifyDispatch({ ...request, headers: dispatch });
        const verifiedCallback = yield* signer.verifyCallback({ ...request, headers: callback });
        const crossed = yield* signer
          .verifyCallback({ ...request, headers: dispatch })
          .pipe(Effect.flip);

        expect(verifiedDispatch).toEqual({
          webhookId: REQUEST.webhookId,
          timestamp: NOW_SECONDS,
          target: REQUEST.target,
        });
        expect(verifiedCallback.target).toBe(REQUEST.target);
        expect(crossed).toMatchObject({ direction: "callback", reason: "SignatureMismatch" });
      }),
    ),
  );

  it.effect("rejects a changed method, path, target or id and stale or missing headers", () =>
    withKeys(
      Effect.gen(function* () {
        const signer = yield* AppDispatchSigner;

        const headers = signer.dispatchHeaders(REQUEST);
        const reasonFor = (
          request: { readonly method: string; readonly path: string },
          sent: Record<string, string>,
        ) =>
          signer.verifyDispatch({ ...request, headers: sent }).pipe(
            Effect.flip,
            Effect.map((error) => error.reason),
          );
        const stale = signer.dispatchHeaders({
          ...REQUEST,
          timestamp: String(NOW_SECONDS - 301),
        });
        const { "reintersect-dispatch-target": _target, ...withoutTarget } = headers;

        expect(yield* reasonFor({ method: "GET", path: REQUEST.path }, headers)).toBe(
          "SignatureMismatch",
        );
        expect(
          yield* reasonFor({ method: "POST", path: "/i/install_2/reintersect" }, headers),
        ).toBe("SignatureMismatch");
        expect(
          yield* reasonFor(REQUEST, { ...headers, "reintersect-dispatch-target": "app_other_v1" }),
        ).toBe("SignatureMismatch");
        expect(yield* reasonFor(REQUEST, { ...headers, "webhook-id": "msg_replayed" })).toBe(
          "SignatureMismatch",
        );
        expect(yield* reasonFor(REQUEST, stale)).toBe("TimestampOutsideTolerance");
        expect(yield* reasonFor(REQUEST, withoutTarget)).toBe("MissingHeaders");
      }),
    ),
  );

  it.effect("reports missing and malformed keys by variable without echoing them", () =>
    Effect.gen(function* () {
      const nonCanonical = DISPATCH_KEY.slice(0, -1);

      const missing = yield* withKeys(Effect.asVoid(AppDispatchSigner), [
        ["APP_DISPATCH_HMAC_KEY", DISPATCH_KEY],
      ]).pipe(Effect.flip);
      const short = yield* withKeys(Effect.asVoid(AppDispatchSigner), [
        ["APP_DISPATCH_HMAC_KEY", Buffer.alloc(16, 7).toString("base64")],
        ["APP_RUNTIME_CALLBACK_KEY", CALLBACK_KEY],
      ]).pipe(Effect.flip);
      const malformed = yield* withKeys(Effect.asVoid(AppDispatchSigner), [
        ["APP_DISPATCH_HMAC_KEY", nonCanonical],
        ["APP_RUNTIME_CALLBACK_KEY", CALLBACK_KEY],
      ]).pipe(Effect.flip);

      expect(missing).toMatchObject({ variable: "APP_RUNTIME_CALLBACK_KEY", reason: "Missing" });
      expect(short).toMatchObject({ variable: "APP_DISPATCH_HMAC_KEY", reason: "Malformed" });
      expect(malformed).toMatchObject({ variable: "APP_DISPATCH_HMAC_KEY", reason: "Malformed" });
      expect(JSON.stringify(malformed)).not.toContain(nonCanonical);
    }),
  );
});
