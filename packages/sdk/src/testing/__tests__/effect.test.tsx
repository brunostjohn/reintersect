import type { EventPayload } from "@reintersect/sdk/effect/app";
import { describe, expect, it } from "@effect/vitest";
import { provide } from "@reintersect/sdk/effect/app";
import {
  makeTestHost,
  ReintersectTestDeliveryError,
  ReintersectTestHost,
  textOf,
} from "@reintersect/sdk/effect/testing";
import { Effect, Exit, Layer, TestClock } from "effect";
import { DeploymentsTest, Release, releases } from "./effectFixtures";
import { blockValidator } from "./validator";

const hostLayer = ReintersectTestHost.layer(releases, { validator: blockValidator }).pipe(
  Layer.provide(DeploymentsTest),
);

const recap = (id: string): EventPayload<"call.recapReady"> => ({
  call: {
    id,
    conversationId: "conv_1",
    circleId: "circle_1",
    circleName: "Releases",
    title: "Release sync",
    recap: "Shipped",
    url: "https://app.reintersect.com/c/1",
    version: 1,
    startedAt: null,
    endedAt: null,
  },
});

describe("ReintersectTestHost", () => {
  it.effect("renders Effect views on the test clock and refreshes them on view", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.render(Release, { title: "v2" });
      yield* TestClock.adjust("2 minutes");
      const viewed = yield* host.view(block);

      expect(textOf(block.tree)).toContain("Rendered at 1970-01-01T00:00:00.000Z");
      expect(viewed.renders).toBe(2);
      expect(textOf(viewed.tree)).toContain("Rendered at 1970-01-01T00:02:00.000Z");
    }).pipe(Effect.provide(hostLayer)),
  );

  it.effect("runs generator actions with test services and captures Effect client pushes", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.render(Release, { title: "v2" });
      const result = yield* host.press(block, "Promote");
      const push = yield* host.expectPushed("notifications.send");

      expect(result.state).toEqual({ status: "shipped", url: "https://production.example.com" });
      expect(push).toMatchObject({
        memberId: "member_grace",
        text: "Live at https://production.example.com",
      });
    }).pipe(Effect.provide(hostLayer)),
  );

  it.effect("fails handler errors as typed delivery failures", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.render(Release, { title: "v2" });
      const exit = yield* Effect.exit(host.act(block, "promote", { environment: "staging" }));

      expect(exit).toStrictEqual(
        Exit.fail(
          new ReintersectTestDeliveryError({
            message: 'Action "promote" failed.',
            deliveryType: "block.action",
            status: 500,
            code: "handler_failed",
          }),
        ),
      );
    }).pipe(Effect.provide(hostLayer)),
  );

  it.effect("applies Effect pushes to stored blocks with encoded state", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.render(Release, { title: "v2" });
      yield* host.emit("call.recapReady", recap(block.id));
      const viewed = yield* host.view(block);

      expect(viewed.storedState).toEqual({
        status: "shipped",
        shippedAt: "2026-10-05T12:00:00.000Z",
      });
      expect(viewed.state).toEqual({
        status: "shipped",
        shippedAt: new Date("2026-10-05T12:00:00Z"),
      });
      expect(textOf(viewed.tree)).toContain("Shipped 2026-10-05T12:00:00.000Z");
    }).pipe(Effect.provide(hostLayer)),
  );

  it.effect("forgets lifecycle webhook ids once the dedupe window passes on the test clock", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const first = yield* host.emit("call.recapReady", recap("blk_x"), { webhookId: "msg_same" });
      const repeat = yield* host.emit("call.recapReady", recap("blk_x"), { webhookId: "msg_same" });
      yield* TestClock.adjust("11 minutes");
      const later = yield* host.emit("call.recapReady", recap("blk_x"), { webhookId: "msg_same" });

      expect([first, repeat, later]).toEqual([{ handled: 1 }, { duplicate: true }, { handled: 1 }]);
    }).pipe(Effect.provide(hostLayer)),
  );

  it.scoped("builds a typed host for apps whose services come from provide()", () =>
    Effect.gen(function* () {
      const host = yield* makeTestHost(provide(releases, DeploymentsTest));

      const block = yield* host.insert(Release, { title: "v3" });
      const result = yield* host.act(block, "promote", { environment: "production" });

      expect(result.block.state).toMatchObject({ status: "shipped" });
    }),
  );
});
