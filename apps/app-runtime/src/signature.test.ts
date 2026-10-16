import { describe, expect, it } from "@effect/vitest";
import { reintersectAppDispatchCanonicalString } from "@reintersect/api/apps/runtime";
import { Effect, Encoding, TestClock } from "effect";
import { DISPATCH_KEY, DISPATCH_ORIGIN, NOW_SECONDS } from "#fixtures";
import { importHmacKey, signedHeaders, verifyDispatch } from "#signature";

const GOLDEN_KEY = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=";
const GOLDEN_CANONICAL =
  "POST\n/i/install_1/reintersect?attempt=1\nmsg_2mJ8Zr4Q\n1790000000\napp_app1_v3";
const GOLDEN_SIGNATURE = "4HT0FsqFPeqQ+/qp/TM0eUVbSUAOewchC91E0X0HtO8=";

const REQUEST = {
  method: "post",
  path: "/i/install_1/reintersect?attempt=1",
  webhookId: "msg_2mJ8Zr4Q",
  timestamp: `${NOW_SECONDS}`,
  target: "app_app1_v3",
};

const signedRequest = (headers: Readonly<Record<string, string>>, method = "POST") =>
  new Request(`${DISPATCH_ORIGIN}${REQUEST.path}`, { method, headers });

const rejection = (request: Request) =>
  importHmacKey("APP_DISPATCH_HMAC_KEY", GOLDEN_KEY).pipe(
    Effect.flatMap((key) => verifyDispatch(key, request)),
    Effect.flip,
    Effect.map((error) => error._tag === "DispatchUnauthorized" && error.reason),
  );

describe("dispatch signature", () => {
  it.effect("signs the T22 golden vector bit for bit", () =>
    Effect.gen(function* () {
      const key = yield* importHmacKey("APP_DISPATCH_HMAC_KEY", GOLDEN_KEY);

      const headers = yield* signedHeaders(key, REQUEST);

      expect(DISPATCH_KEY).toBe(GOLDEN_KEY);
      expect(reintersectAppDispatchCanonicalString(REQUEST)).toBe(GOLDEN_CANONICAL);
      expect(headers).toEqual({
        "webhook-id": REQUEST.webhookId,
        "webhook-timestamp": REQUEST.timestamp,
        "reintersect-dispatch": GOLDEN_SIGNATURE,
        "reintersect-dispatch-target": REQUEST.target,
      });
    }),
  );

  it.effect("accepts the golden headers on the signed path within the skew window", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime((NOW_SECONDS + 299) * 1000);

      const key = yield* importHmacKey("APP_DISPATCH_HMAC_KEY", GOLDEN_KEY);

      const verified = yield* verifyDispatch(
        key,
        signedRequest({
          "webhook-id": REQUEST.webhookId,
          "webhook-timestamp": REQUEST.timestamp,
          "reintersect-dispatch": GOLDEN_SIGNATURE,
          "reintersect-dispatch-target": REQUEST.target,
        }),
      );

      expect(verified).toEqual({
        webhookId: REQUEST.webhookId,
        timestamp: NOW_SECONDS,
        target: REQUEST.target,
      });
    }),
  );

  it.effect("rejects tampering, skew and missing headers", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_SECONDS * 1000);

      const golden = {
        "webhook-id": REQUEST.webhookId,
        "webhook-timestamp": REQUEST.timestamp,
        "reintersect-dispatch": GOLDEN_SIGNATURE,
        "reintersect-dispatch-target": REQUEST.target,
      };
      const { "reintersect-dispatch-target": _target, ...withoutTarget } = golden;

      expect(yield* rejection(signedRequest(golden, "GET"))).toBe("SignatureMismatch");
      expect(
        yield* rejection(
          new Request(`${DISPATCH_ORIGIN}/i/install_2/reintersect`, {
            method: "POST",
            headers: golden,
          }),
        ),
      ).toBe("SignatureMismatch");
      expect(
        yield* rejection(
          signedRequest({ ...golden, "reintersect-dispatch-target": "app_other_v1" }),
        ),
      ).toBe("SignatureMismatch");
      expect(yield* rejection(signedRequest({ ...golden, "webhook-id": "msg_replayed" }))).toBe(
        "SignatureMismatch",
      );
      expect(
        yield* rejection(signedRequest({ ...golden, "reintersect-dispatch": "not base64!" })),
      ).toBe("SignatureMismatch");
      expect(yield* rejection(signedRequest({ ...golden, "webhook-timestamp": "17e8" }))).toBe(
        "InvalidTimestamp",
      );
      expect(yield* rejection(signedRequest(withoutTarget))).toBe("MissingHeaders");

      yield* TestClock.setTime((NOW_SECONDS + 301) * 1000);

      expect(yield* rejection(signedRequest(golden))).toBe("TimestampOutsideTolerance");

      yield* TestClock.setTime((NOW_SECONDS - 301) * 1000);

      expect(yield* rejection(signedRequest(golden))).toBe("TimestampOutsideTolerance");
    }),
  );

  it.effect("refuses keys that are not canonical base64 of 32 bytes", () =>
    Effect.gen(function* () {
      const short = Encoding.encodeBase64(new Uint8Array(16).fill(7));

      const malformed = yield* importHmacKey(
        "APP_RUNTIME_CALLBACK_KEY",
        GOLDEN_KEY.slice(0, -1),
      ).pipe(Effect.flip);
      const truncated = yield* importHmacKey("APP_DISPATCH_HMAC_KEY", short).pipe(Effect.flip);

      expect(malformed).toMatchObject({
        _tag: "RuntimeKeyMalformed",
        variable: "APP_RUNTIME_CALLBACK_KEY",
      });
      expect(truncated).toMatchObject({
        _tag: "RuntimeKeyMalformed",
        variable: "APP_DISPATCH_HMAC_KEY",
      });
      expect(JSON.stringify(malformed)).not.toContain(GOLDEN_KEY.slice(0, 12));
    }),
  );
});
