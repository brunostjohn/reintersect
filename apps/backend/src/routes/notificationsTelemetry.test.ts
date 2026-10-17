import { NodeSdk } from "@effect/opentelemetry";
import { Headers as EffectHeaders } from "@effect/platform";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-node";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Layer, Mailbox, Stream } from "effect";
import { stringify } from "superjson";
import { describe, expect, test } from "vitest";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { NotificationsRPC } from "#rpc";
import { NotificationRPCLive } from "./notifications";

const PUBLISH_SPAN_CONTEXT = {
  sampled: true,
  spanId: "5555555555555555",
  traceId: "55555555555555555555555555555555",
};

const delivery = {
  archivedAt: null,
  avatar: null,
  body: "Notification body",
  createdAt: new Date("2026-07-23T12:00:00.000Z"),
  data: {},
  deleteKeys: [],
  deliveredAt: [],
  firstSeenAt: null,
  id: "notification-id",
  isArchived: false,
  isRead: false,
  isSnoozed: false,
  memberId: "member-id",
  notificationType: "new-direct-message",
  organizationId: "organization-id",
  primaryActionLabel: null,
  primaryActionUrl: null,
  readAt: null,
  readKeys: [],
  redirectUrl: "/people/sender-id",
  secondaryActionLabel: null,
  secondaryActionUrl: null,
  snoozedUntil: null,
  subject: "Test notification",
  tags: ["messages"],
  updatedAt: new Date("2026-07-23T12:00:00.000Z"),
};

const orgLayer = Layer.succeed(CurrentOrgAndMember, {
  member: { id: "member-id" },
} as never);

const redisLayer = (payloads: ReadonlyArray<string>) =>
  Layer.succeed(RedisClientService, {
    subscribe: () => Effect.succeed({ subscribe: Effect.succeed(Stream.fromIterable(payloads)) }),
  } as never);

const listen = async (payloads: ReadonlyArray<string>, exporter: InMemorySpanExporter) =>
  await Effect.gen(function* () {
    const handler = yield* NotificationsRPC.accessHandler("ListenNotifications");
    const delivered = handler(void 0, EffectHeaders.empty);
    const stream = Effect.isEffect(delivered)
      ? Stream.unwrap(Effect.map(delivered, Mailbox.toStream))
      : delivered;

    yield* stream.pipe(Stream.take(2), Stream.runCollect);

    return exporter.getFinishedSpans();
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        NotificationRPCLive.pipe(Layer.provide(Layer.mergeAll(redisLayer(payloads), orgLayer))),
        NodeSdk.layer(() => ({
          resource: { serviceName: "backend-notifications-test" },
          spanProcessor: [new SimpleSpanProcessor(exporter)],
        })),
      ),
    ),
    Effect.withTracerEnabled(true),
    Effect.scoped,
    Effect.runPromise,
  );

describe("notification delivery telemetry", () => {
  test("roots each delivery and links it to the publishing span", async () => {
    const spans = await listen(
      [stringify({ ...delivery, traceContext: PUBLISH_SPAN_CONTEXT })],
      new InMemorySpanExporter(),
    );
    const deliver = spans.find(({ name }) => name === "notifications.listenNotifications.deliver");

    expect(deliver?.parentSpanContext).toBeUndefined();
    expect(deliver?.links).toContainEqual(
      expect.objectContaining({
        context: expect.objectContaining({
          spanId: PUBLISH_SPAN_CONTEXT.spanId,
          traceId: PUBLISH_SPAN_CONTEXT.traceId,
        }),
      }),
    );
    expect(deliver?.attributes["notification.trace_continued"]).toBe(true);
    expect(deliver?.attributes["notification.id"]).toBe("notification-id");
  });

  test("still delivers when the publisher sent no trace context", async () => {
    const spans = await listen([stringify(delivery)], new InMemorySpanExporter());
    const deliver = spans.find(({ name }) => name === "notifications.listenNotifications.deliver");

    expect(deliver?.attributes["notification.trace_continued"]).toBe(false);
    expect(deliver?.attributes["notification.id"]).toBe("notification-id");
  });
});
