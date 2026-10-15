import type {
  Notification,
  NotificationDelivery,
  NotificationStreamEvent,
} from "@reintersect/effect/schema";
import { Socket } from "@effect/platform";
import { RpcClientError } from "@effect/rpc/RpcClientError";
import { it as effectIt } from "@effect/vitest";
import { Atom, Registry } from "@reintersect/effect-atom-svelte";
import { Effect, Layer, Mailbox, type Stream, TestClock } from "effect";
import { afterEach, describe, expect, it } from "vitest";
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
  ...makeNotification(id),
  organizationId: "organization-1",
});

const disposers: Array<() => void> = [];

afterEach(() => {
  for (const dispose of disposers) dispose();
  disposers.length = 0;
});

const createFixture = (
  mailboxes: Array<Mailbox.Mailbox<NotificationStreamEvent, RpcClientError>>,
  clockLayer = Layer.empty,
) => {
  const requests: number[] = [];
  function client(
    _tag: "ListenNotifications",
    _payload: ListenNotificationsPayload,
    options: { readonly asMailbox: true },
  ): Effect.Effect<Mailbox.Mailbox<NotificationStreamEvent, RpcClientError>>;
  function client(
    _tag: "ListenNotifications",
    _payload: ListenNotificationsPayload,
    options?: { readonly asMailbox?: false },
  ): Stream.Stream<NotificationStreamEvent, RpcClientError>;
  function client(
    _tag: "ListenNotifications",
    _payload: ListenNotificationsPayload,
    options?: { readonly asMailbox?: boolean },
  ):
    | Effect.Effect<Mailbox.Mailbox<NotificationStreamEvent, RpcClientError>>
    | Stream.Stream<NotificationStreamEvent, RpcClientError> {
    const mailbox = mailboxes[Math.min(requests.length, mailboxes.length - 1)];
    if (!mailbox) throw new Error("Missing mailbox");
    requests.push(requests.length);
    return options?.asMailbox ? Effect.succeed(mailbox) : Mailbox.toStream(mailbox);
  }
  const registry = Registry.make({
    initialValues: [
      Atom.initialValue(
        NotificationsRPCClient.runtime.layer,
        Layer.merge(Layer.succeed(NotificationsRPCClient, client), clockLayer),
      ),
    ],
  });
  const received: NotificationDelivery[] = [];
  const ready: boolean[] = [];
  const unmount = registry.mount(notificationSubscriptionAtom);
  disposers.push(() => {
    registry.set(notificationSubscriptionAtom, Atom.Interrupt);
    unmount();
    registry.dispose();
  });
  registry.set(notificationSubscriptionAtom, {
    onEvent: (event) => {
      ready.push(true);
      if (!("kind" in event)) received.push(event);
    },
    onDisconnect: () => ready.push(false),
  });
  return { received, ready, registry, requests };
};

const makeMailbox = () =>
  Effect.runPromise(Mailbox.make<NotificationStreamEvent, RpcClientError>());

const closedSocket = () =>
  new RpcClientError({
    reason: "Protocol",
    message: "Socket closed",
    cause: new Socket.SocketCloseError({ reason: "Close", code: 1000 }),
  });

describe("notificationSubscriptionAtom", () => {
  it("delivers every notification in a batch exactly once", async () => {
    const first = makeDelivery("notification-1");
    const second = makeDelivery("notification-2");
    const mailbox = await makeMailbox();
    const { received } = createFixture([mailbox]);

    await Effect.runPromise(mailbox.offerAll([first, second]));
    await expect.poll(() => received).toEqual([first, second]);
  });

  it("resubscribes after socket closure and drops ready presence while reconnecting", async () => {
    const first = await makeMailbox();
    const second = await makeMailbox();
    const { received, ready, requests } = createFixture([first, second]);
    await Effect.runPromise(first.offer({ kind: "notificationReady" }));
    await expect.poll(() => ready.at(-1)).toBe(true);

    await Effect.runPromise(first.fail(closedSocket()));
    await expect.poll(() => ready.at(-1)).toBe(false);
    await expect.poll(() => requests.length).toBe(2);
    await Effect.runPromise(second.offer({ kind: "notificationReady" }));
    await expect.poll(() => ready.at(-1)).toBe(true);
    const delivery = makeDelivery("after-reconnect");
    await Effect.runPromise(second.offer(delivery));
    await expect.poll(() => received).toEqual([delivery]);
  });

  it("resubscribes when the server ends the stream normally", async () => {
    const first = await makeMailbox();
    const second = await makeMailbox();
    const { ready, requests } = createFixture([first, second]);
    await Effect.runPromise(first.offer({ kind: "notificationReady" }));
    await expect.poll(() => ready.at(-1)).toBe(true);
    await Effect.runPromise(first.end);
    await expect.poll(() => ready.at(-1)).toBe(false);
    await expect.poll(() => requests.length).toBe(2);
    await Effect.runPromise(second.offer({ kind: "notificationReady" }));
    await expect.poll(() => ready.at(-1)).toBe(true);
  });

  it("interrupts delivery and clears presence when its owner stops", async () => {
    const mailbox = await makeMailbox();
    const { received, ready, registry } = createFixture([mailbox]);
    await Effect.runPromise(mailbox.offer({ kind: "notificationReady" }));
    await expect.poll(() => ready.at(-1)).toBe(true);

    registry.set(notificationSubscriptionAtom, Atom.Interrupt);
    await expect.poll(() => ready.at(-1)).toBe(false);
    await Effect.runPromise(mailbox.offer(makeDelivery("after-unmount")));
    expect(received).toEqual([]);
  });

  it("does not retry protocol decoding failures", async () => {
    const mailbox = await makeMailbox();
    const { registry, requests } = createFixture([mailbox]);
    await Effect.runPromise(
      mailbox.fail(
        new RpcClientError({
          reason: "Protocol",
          message: "Invalid payload",
          cause: new Error("decode failed"),
        }),
      ),
    );
    await expect.poll(() => registry.get(notificationSubscriptionAtom)._tag).toBe("Failure");
    expect(registry.get(notificationSubscriptionAtom).waiting).toBe(false);
    expect(requests).toHaveLength(1);
  });

  effectIt.effect("stops after five reconnect attempts when the transport never recovers", () =>
    Effect.gen(function* () {
      const testClock = yield* TestClock.testClock();
      const mailbox = yield* Mailbox.make<NotificationStreamEvent, RpcClientError>();

      const clockLayer = Layer.scopedDiscard(Effect.withClockScoped(testClock));
      const { registry, requests } = createFixture([mailbox], clockLayer);
      yield* mailbox.fail(closedSocket());

      yield* Effect.promise(() =>
        expect
          .poll(() =>
            Effect.runPromise(testClock.sleeps).then((sleeps) => Array.from(sleeps).length),
          )
          .toBeGreaterThan(0),
      );
      yield* testClock.adjust("1 minute");
      yield* Effect.promise(() =>
        expect.poll(() => registry.get(notificationSubscriptionAtom).waiting).toBe(false),
      );

      expect(registry.get(notificationSubscriptionAtom)._tag).toBe("Failure");
      expect(requests).toHaveLength(6);
    }),
  );
});
