import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Fiber, TestClock } from "effect";
import { ReintersectAppTransport } from "#client/auth";
import { makeEffectHandlerClient } from "#client/handler";
import { Launch } from "./fixtures";
import {
  apiError,
  deliverySession,
  fakeHttp,
  INSTALL_TOKEN,
  type Reply,
  type Responder,
  wireBlock,
} from "./harness";

const failureOf = (respond: Responder) =>
  Effect.gen(function* () {
    const host = yield* fakeHttp(respond);
    const client = makeEffectHandlerClient(deliverySession());

    const error = yield* client.blocks
      .update(Launch, "blk_1", { state: { status: "shipped" }, expectedVersion: 2 })
      .pipe(Effect.provideService(ReintersectAppTransport, host.client), Effect.flip);

    return { error, requests: yield* host.requests };
  });

const unavailable: Reply = {
  status: 503,
  body: apiError("ReintersectApiServiceUnavailableError"),
};

describe("app client errors", () => {
  it.effect("maps API leaves to tagged errors", () =>
    Effect.gen(function* () {
      const conflict = yield* failureOf(() => ({
        status: 409,
        body: apiError("ReintersectAppBlockVersionConflictError", {
          blockId: "blk_1",
          expectedVersion: 2,
          currentVersion: 5,
        }),
      }));
      const missing = yield* failureOf(() => ({
        status: 404,
        body: apiError("ReintersectAppBlockNotFoundError", { blockId: "blk_1" }),
      }));
      const revoked = yield* failureOf(() => ({
        status: 403,
        body: apiError("ReintersectAppInstallRevokedError", { installId: "inst_1" }),
      }));
      const invalidToken = yield* failureOf(() => ({
        status: 401,
        body: apiError("ReintersectAppTokenInvalidError"),
      }));

      expect(conflict.error).toMatchObject({
        _tag: "ReintersectAppBlockVersionConflictError",
        currentVersion: 5,
      });
      expect(missing.error._tag).toBe("ReintersectAppBlockNotFoundError");
      expect(revoked.error._tag).toBe("ReintersectAppInstallRevokedError");
      expect(invalidToken.error._tag).toBe("ReintersectAppTokenInvalidError");
    }),
  );

  it.effect("keeps unknown scopes open and unknown leaves as unknown errors", () =>
    Effect.gen(function* () {
      const scope = yield* failureOf(() => ({
        status: 403,
        body: apiError("ReintersectAppScopeMissingError", { scope: "calendar:write" }),
      }));
      const future = yield* failureOf(() => ({
        status: 409,
        body: apiError("ReintersectAppBlockArchivedError", { blockId: "blk_1" }),
      }));

      expect(scope.error).toMatchObject({
        _tag: "ReintersectAppScopeMissingError",
        scope: "calendar:write",
      });
      expect(future.error).toMatchObject({ _tag: "ReintersectApiUnknownError", status: 409 });
    }),
  );

  it.effect("reports invalid success bodies and network failures without tokens", () =>
    Effect.gen(function* () {
      const invalid = yield* failureOf(() => ({ status: 200, body: { id: 1 } }));
      const offline = yield* failureOf(() => "network");

      expect(invalid.error).toMatchObject({
        _tag: "ReintersectSdkInvalidResponseError",
        reason: "invalid-body",
      });
      expect(offline.error).toMatchObject({
        _tag: "ReintersectSdkNetworkError",
        url: "https://api.example.com/v0/blocks/blk_1",
      });
      expect(JSON.stringify(offline.error)).not.toContain(INSTALL_TOKEN);
      expect(String(offline.error)).not.toContain(INSTALL_TOKEN);
    }),
  );

  it.effect("makes one attempt for writes", () =>
    Effect.gen(function* () {
      const { error, requests } = yield* failureOf(() => unavailable);

      expect(error._tag).toBe("ReintersectApiServiceUnavailableError");
      expect(requests).toHaveLength(1);
    }),
  );

  it.effect("retries transient read failures with a bounded schedule", () =>
    Effect.gen(function* () {
      const recovering = yield* fakeHttp((_, index) =>
        index === 0 ? unavailable : { status: 200, body: wireBlock() },
      );
      const failing = yield* fakeHttp(() => "network");
      const client = makeEffectHandlerClient(deliverySession());

      const recovered = yield* Effect.fork(
        client.blocks
          .get(Launch, "blk_1")
          .pipe(Effect.provideService(ReintersectAppTransport, recovering.client)),
      );
      const exhausted = yield* Effect.fork(
        client.blocks
          .get(Launch, "blk_1")
          .pipe(Effect.provideService(ReintersectAppTransport, failing.client), Effect.flip),
      );
      yield* TestClock.adjust(Duration.seconds(10));

      expect((yield* Fiber.join(recovered)).id).toBe("blk_1");
      expect((yield* Fiber.join(exhausted))._tag).toBe("ReintersectSdkNetworkError");
      expect(yield* recovering.requests).toHaveLength(2);
      expect(yield* failing.requests).toHaveLength(3);
    }),
  );
});
