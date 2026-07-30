import type {
  ExpoPushMessage,
  ExpoPushReceipt,
  ExpoPushReceiptId,
  ExpoPushTicket,
} from "expo-server-sdk";
import { Context, Effect, Layer, Option } from "effect";
import { ExpoError, GetPushNotificationReceiptsError } from "#errors/index";
import { Expo } from "#services/index";

export class ExpoTest extends Context.Tag("@reintersect/effect/testFixtures/expo")<
  ExpoTest,
  {
    getSentPushNotifications: Effect.Effect<ExpoPushMessage[]>;
    sendPushNotification: (message: ExpoPushMessage) => Effect.Effect<ExpoPushTicket[]>;
    getNotificationReceipt: (
      receiptId: ExpoPushReceiptId,
    ) => Effect.Effect<{ [id: string]: ExpoPushReceipt }, ExpoError>;
  }
>() {}

const ExpoTestLive = Layer.effect(
  ExpoTest,
  Effect.gen(function* () {
    const sentNotifications = [] as ExpoPushMessage[];
    const notificationReceipts = {} as { [id: string]: ExpoPushReceipt };

    return {
      getSentPushNotifications: Effect.succeed(sentNotifications),
      sendPushNotification: (message: ExpoPushMessage) => {
        sentNotifications.push(message);
        return Effect.succeed([]);
      },
      getNotificationReceipt: (receiptId: ExpoPushReceiptId) =>
        Effect.gen(function* () {
          const receipt = notificationReceipts[receiptId];
          if (!receipt) {
            return yield* Effect.fail(
              new ExpoError({
                message: `Notification receipt not found for id: ${receiptId}`,
                cause: Option.some(
                  new GetPushNotificationReceiptsError({
                    originalError: new Error(`Notification receipt not found for id: ${receiptId}`),
                  }),
                ),
              }),
            );
          }
          return yield* Effect.succeed({ [receiptId]: receipt });
        }),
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
      getNotificationReceipt: (receiptId: ExpoPushReceiptId) =>
        expo.getNotificationReceipt(receiptId),
    };
  }),
);

export const ExpoTestLayer = Layer.mergeAll(
  ExpoTestLive,
  ExpoTestService.pipe(Layer.provide(ExpoTestLive)),
);
