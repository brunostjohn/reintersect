import type {
  Notification,
  NotificationDelivery,
  NotificationStreamEvent,
} from "@reintersect/effect/schema";
import { Atom, Registry, Result } from "@reintersect/effect-atom-svelte";
import { Effect, Layer, Mailbox, type Stream } from "effect";
import { describe, expect, it } from "vitest";
import { NotificationsRPCClient } from "$lib/effect/rpc";
import { notificationSubscriptionAtom } from "./subscription";

// biome-ignore lint/suspicious/noConfusingVoidType: the generated Schema.Void RPC payload is void.
type ListenNotificationsPayload = void;

const makeNotification = (id: string): Notification => ({
  id,
  memberId: "member-1",
  body: id,
  isRead: false,
  isArchived: false,
  isSnoozed: false,
  deliveredAt: [],
  createdAt: new Date("2026-07-15T00:00:00.000Z"),
  updatedAt: new Date("2026-07-15T00:00:00.000Z"),
  tags: [],
  deleteKeys: [],
  readKeys: [],
  data: {},
  notificationType: "test",
});

const makeDelivery = (id: string): NotificationDelivery => ({
  organizationId: "organization-1",
  notification: makeNotification(id),
});

describe("notificationSubscriptionAtom", () => {
  it("emits each new notification instead of repeating the first one", async () => {
    const first = makeDelivery("notification-1");
    const second = makeDelivery("notification-2");
    const mailbox = await Effect.runPromise(Mailbox.make<NotificationStreamEvent>());
    function client(
      _tag: "ListenNotifications",
      _payload: ListenNotificationsPayload,
      options: { readonly asMailbox: true },
    ): Effect.Effect<Mailbox.Mailbox<NotificationStreamEvent>>;
    function client(
      _tag: "ListenNotifications",
      _payload: ListenNotificationsPayload,
      options?: { readonly asMailbox?: false },
    ): Stream.Stream<NotificationStreamEvent>;
    function client(
      _tag: "ListenNotifications",
      _payload: ListenNotificationsPayload,
      options?: { readonly asMailbox?: boolean },
    ):
      | Effect.Effect<Mailbox.Mailbox<NotificationStreamEvent>>
      | Stream.Stream<NotificationStreamEvent> {
      return options?.asMailbox ? Effect.succeed(mailbox) : Mailbox.toStream(mailbox);
    }
    const registry = Registry.make({
      initialValues: [
        Atom.initialValue(
          NotificationsRPCClient.runtime.layer,
          Layer.succeed(NotificationsRPCClient, client),
        ),
      ],
    });
    const received: NotificationDelivery[] = [];
    const unsubscribe = registry.subscribe(notificationSubscriptionAtom, (event) => {
      const streamEvent = Result.getOrElse(event, () => undefined);
      if (streamEvent && !("kind" in streamEvent)) received.push(streamEvent);
    });

    registry.set(notificationSubscriptionAtom, void 0);

    await Effect.runPromise(mailbox.offer(first));
    await expect.poll(() => received).toEqual([first]);

    await Effect.runPromise(mailbox.offer(second));
    await expect.poll(() => received).toEqual([first, second]);

    await Effect.runPromise(mailbox.end);
    unsubscribe();
    registry.dispose();
  });
});
