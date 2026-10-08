import type {
  ExpoPushMessage,
  ExpoPushReceipt,
  ExpoPushReceiptId,
  ExpoPushTicket,
} from "expo-server-sdk";
import { Context, Effect, Layer, Option, Ref } from "effect";
import { ExpoError, GetPushNotificationReceiptsError } from "#errors/index";
import {
  type CheckPushNotificationReceiptsResult,
  collectPendingPushReceipts,
  collectUnregisteredTokensFromReceipts,
  collectUnregisteredTokensFromTickets,
  Expo,
  expandPushMessageRecipients,
  type PendingPushReceipt,
  type PushDeviceNotRegisteredOptions,
  type SendPushNotificationsResult,
} from "#services/index";

export class ExpoTest extends Context.Tag("@reintersect/effect/testFixtures/expo")<
  ExpoTest,
  {
    getSentPushNotifications: Effect.Effect<ExpoPushMessage[]>;
    setNextTickets: (tickets: ExpoPushTicket[]) => Effect.Effect<void>;
    setReceipt: (receiptId: ExpoPushReceiptId, receipt: ExpoPushReceipt) => Effect.Effect<void>;
    sendPushNotification: (message: ExpoPushMessage) => Effect.Effect<ExpoPushTicket[]>;
    sendPushNotifications: <E = never, R = never>(
      messages: readonly ExpoPushMessage[],
      options?: PushDeviceNotRegisteredOptions<E, R>,
    ) => Effect.Effect<SendPushNotificationsResult, E, R>;
    checkPushNotificationReceipts: <E = never, R = never>(
      pendingReceipts: readonly PendingPushReceipt[],
      options?: PushDeviceNotRegisteredOptions<E, R>,
    ) => Effect.Effect<CheckPushNotificationReceiptsResult, E, R>;
    getNotificationReceipt: (
      receiptId: ExpoPushReceiptId,
    ) => Effect.Effect<{ [id: string]: ExpoPushReceipt }, ExpoError>;
  }
>() {}

const ExpoTestLive = Layer.effect(
  ExpoTest,
  Effect.gen(function* () {
    const sentNotifications = yield* Ref.make<ExpoPushMessage[]>([]);
    const notificationReceipts = yield* Ref.make<{ [id: string]: ExpoPushReceipt }>({});
    const queuedTickets = yield* Ref.make<ExpoPushTicket[]>([]);
    const receiptCounter = yield* Ref.make(0);

    return {
      getSentPushNotifications: Ref.get(sentNotifications),
      setNextTickets: (tickets: ExpoPushTicket[]) => Ref.set(queuedTickets, [...tickets]),
      setReceipt: (receiptId: ExpoPushReceiptId, receipt: ExpoPushReceipt) =>
        Ref.update(notificationReceipts, (receipts) => ({ ...receipts, [receiptId]: receipt })),
      sendPushNotification: (message: ExpoPushMessage) =>
        Ref.update(sentNotifications, (sent) => [...sent, message]).pipe(
          Effect.as([] as ExpoPushTicket[]),
        ),
      sendPushNotifications: <E = never, R = never>(
        messages: readonly ExpoPushMessage[],
        options?: PushDeviceNotRegisteredOptions<E, R>,
      ): Effect.Effect<SendPushNotificationsResult, E, R> =>
        Effect.gen(function* () {
          yield* Ref.update(sentNotifications, (sent) => [...sent, ...messages]);

          const queued = yield* Ref.getAndSet(queuedTickets, []);
          const recipients = expandPushMessageRecipients(messages);
          const tickets = yield* Effect.forEach(recipients, (_recipient, index) => {
            const queuedTicket = queued[index];
            return queuedTicket
              ? Effect.succeed(queuedTicket)
              : Ref.updateAndGet(receiptCounter, (count) => count + 1).pipe(
                  Effect.map(
                    (count): ExpoPushTicket => ({ id: `test-receipt-${count}`, status: "ok" }),
                  ),
                );
          });

          const unregisteredTokens = collectUnregisteredTokensFromTickets(messages, tickets);
          const pendingReceipts = collectPendingPushReceipts(messages, tickets);

          if (unregisteredTokens.length > 0 && options?.onDeviceNotRegistered) {
            yield* options.onDeviceNotRegistered(unregisteredTokens);
          }

          return { pendingReceipts, tickets, unregisteredTokens };
        }),
      checkPushNotificationReceipts: <E = never, R = never>(
        pendingReceipts: readonly PendingPushReceipt[],
        options?: PushDeviceNotRegisteredOptions<E, R>,
      ): Effect.Effect<CheckPushNotificationReceiptsResult, E, R> =>
        Effect.gen(function* () {
          const storedReceipts = yield* Ref.get(notificationReceipts);
          const receipts = Object.fromEntries(
            pendingReceipts.flatMap(({ receiptId }) => {
              const receipt = storedReceipts[receiptId];
              return receipt ? [[receiptId, receipt] as const] : [];
            }),
          );

          const unregisteredTokens = collectUnregisteredTokensFromReceipts(
            pendingReceipts,
            receipts,
          );

          if (unregisteredTokens.length > 0 && options?.onDeviceNotRegistered) {
            yield* options.onDeviceNotRegistered(unregisteredTokens);
          }

          return { receipts, unregisteredTokens };
        }),
      getNotificationReceipt: (receiptId: ExpoPushReceiptId) =>
        Ref.get(notificationReceipts).pipe(
          Effect.map((receipts) => Option.fromNullable(receipts[receiptId])),
          Effect.flatMap(
            Option.match({
              onNone: () =>
                Effect.fail(
                  new ExpoError({
                    message: `Notification receipt not found for id: ${receiptId}`,
                    cause: Option.some(
                      new GetPushNotificationReceiptsError({
                        originalError: new Error(
                          `Notification receipt not found for id: ${receiptId}`,
                        ),
                      }),
                    ),
                  }),
                ),
              onSome: (receipt) => Effect.succeed({ [receiptId]: receipt }),
            }),
          ),
        ),
    };
  }),
);

const ExpoTestService = Layer.effect(
  Expo,
  Effect.gen(function* () {
    const expo = yield* ExpoTest;

    return {
      _tag: "@reintersect/effect/expo/Expo",
      sendPushNotification: (message: ExpoPushMessage) => expo.sendPushNotification(message),
      sendPushNotifications: <E = never, R = never>(
        messages: readonly ExpoPushMessage[],
        options?: PushDeviceNotRegisteredOptions<E, R>,
      ) => expo.sendPushNotifications(messages, options),
      checkPushNotificationReceipts: <E = never, R = never>(
        pendingReceipts: readonly PendingPushReceipt[],
        options?: PushDeviceNotRegisteredOptions<E, R>,
      ) => expo.checkPushNotificationReceipts(pendingReceipts, options),
      getNotificationReceipt: (receiptId: ExpoPushReceiptId) =>
        expo.getNotificationReceipt(receiptId),
    };
  }),
);

export const ExpoTestLayer = Layer.mergeAll(
  ExpoTestLive,
  ExpoTestService.pipe(Layer.provide(ExpoTestLive)),
);
