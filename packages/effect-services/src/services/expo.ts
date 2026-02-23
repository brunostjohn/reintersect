import { Config, Effect, Option, Redacted } from "effect";
import {
  type ExpoPushMessage,
  type ExpoPushReceiptId,
  Expo as ExpoServerSdk,
} from "expo-server-sdk";
import {
  ExpoError,
  GetPushNotificationReceiptsError,
  SendPushNotificationError,
} from "@/errors/expo";

export class Expo extends Effect.Service<Expo>()("@reintersect/effect-services/expo/Expo", {
  effect: Effect.gen(function* () {
    const expoToken = yield* Config.redacted("EXPO_ACCESS_TOKEN");

    const client = yield* Effect.sync(
      () =>
        new ExpoServerSdk({
          accessToken: Redacted.value(expoToken),
        }),
    ).pipe(Effect.withSpan("expo.createClient"));

    return {
      sendPushNotification: (message: ExpoPushMessage) =>
        Effect.tryPromise({
          try: async () => await client.sendPushNotificationsAsync([message]),
          catch: (error) =>
            new ExpoError({
              message: "Failed to send push notification",
              cause: Option.some(new SendPushNotificationError({ originalError: error })),
            }),
        }).pipe(Effect.withSpan("expo.sendPushNotification")),
      getNotificationReceipt: (receiptId: ExpoPushReceiptId) =>
        Effect.tryPromise({
          try: async () => await client.getPushNotificationReceiptsAsync([receiptId]),
          catch: (error) =>
            new ExpoError({
              message: "Failed to get notification receipt",
              cause: Option.some(new GetPushNotificationReceiptsError({ originalError: error })),
            }),
        }).pipe(Effect.withSpan("expo.getNotificationReceipt")),
    };
  }),
}) {}
