import { Array, Config, Effect, Option, pipe, Record, Redacted, Schema } from "effect";
import {
  type ExpoPushMessage,
  type ExpoPushReceipt,
  type ExpoPushReceiptId,
  type ExpoPushTicket,
  Expo as ExpoServerSdk,
} from "expo-server-sdk";
import {
  ExpoError,
  GetPushNotificationReceiptsError,
  SendPushNotificationError,
} from "#errors/expo";

export type { ExpoPushMessage, ExpoPushReceipt, ExpoPushReceiptId, ExpoPushTicket };

export interface PendingPushReceipt {
  readonly receiptId: ExpoPushReceiptId;
  readonly expoPushToken: string;
}

export interface SendPushNotificationsResult {
  readonly tickets: ExpoPushTicket[];
  readonly pendingReceipts: PendingPushReceipt[];
  readonly unregisteredTokens: string[];
}

export interface CheckPushNotificationReceiptsResult {
  readonly receipts: { [id: string]: ExpoPushReceipt };
  readonly unregisteredTokens: string[];
}

export interface PushDeviceNotRegisteredOptions<E, R> {
  readonly onDeviceNotRegistered?: (tokens: readonly string[]) => Effect.Effect<void, E, R>;
}

const EXPO_PUSH_TOKEN_PATTERN = /Expo(?:nent)?PushToken\[[^\]]*\]/g;

export const redactExpoPushTokens = (text: string) =>
  text.replace(EXPO_PUSH_TOKEN_PATTERN, "[token]");

const SdkError = Schema.Struct({ message: Schema.String });

const sdkErrorMessage = (error: unknown) =>
  Option.match(Schema.decodeUnknownOption(SdkError)(error), {
    onNone: () => "unknown cause",
    onSome: ({ message }) => redactExpoPushTokens(message),
  });

export const summarizePushErrors = (results: ReadonlyArray<ExpoPushTicket | ExpoPushReceipt>) => {
  const errorsByCode = pipe(
    results,
    Array.flatMap((result) =>
      result.status === "error" && result.details?.error !== "DeviceNotRegistered"
        ? [{ code: result.details?.error ?? "Unknown", message: result.message }]
        : [],
    ),
    Array.groupBy(({ code }) => code),
  );

  return {
    countsByCode: Record.map(errorsByCode, (errors) => errors.length),
    messageByCode: Record.map(errorsByCode, ([{ message }]) => redactExpoPushTokens(message)),
  };
};

const logPushErrors = Effect.fnUntraced(function* (
  message: string,
  results: ReadonlyArray<ExpoPushTicket | ExpoPushReceipt>,
) {
  const { countsByCode, messageByCode } = summarizePushErrors(results);
  if (Record.isEmptyRecord(countsByCode)) return;

  yield* Effect.annotateCurrentSpan(Record.mapKeys(countsByCode, (code) => `pushErrors.${code}`));
  yield* Effect.logError(message, { countsByCode, messageByCode, resultCount: results.length });
});

export const expandPushMessageRecipients = (messages: readonly ExpoPushMessage[]): string[] =>
  messages.flatMap(({ to }) => Array.ensure(to));

export const collectUnregisteredTokensFromTickets = (
  messages: readonly ExpoPushMessage[],
  tickets: readonly ExpoPushTicket[],
): string[] => {
  const recipients = expandPushMessageRecipients(messages);

  return tickets.flatMap((ticket, index) => {
    if (ticket.status !== "error" || ticket.details?.error !== "DeviceNotRegistered") return [];
    const token = ticket.details?.expoPushToken ?? recipients[index];
    return token ? [token] : [];
  });
};

export const collectPendingPushReceipts = (
  messages: readonly ExpoPushMessage[],
  tickets: readonly ExpoPushTicket[],
): PendingPushReceipt[] => {
  const recipients = expandPushMessageRecipients(messages);

  return tickets.flatMap((ticket, index) => {
    if (ticket.status !== "ok") return [];
    const expoPushToken = recipients[index];
    return expoPushToken ? [{ expoPushToken, receiptId: ticket.id }] : [];
  });
};

export const collectUnregisteredTokensFromReceipts = (
  pendingReceipts: readonly PendingPushReceipt[],
  receipts: { readonly [id: string]: ExpoPushReceipt },
): string[] =>
  pendingReceipts.flatMap(({ receiptId, expoPushToken }) => {
    const receipt = receipts[receiptId];
    if (receipt?.status !== "error" || receipt.details?.error !== "DeviceNotRegistered") return [];
    return [receipt.details?.expoPushToken ?? expoPushToken];
  });

export class Expo extends Effect.Service<Expo>()("@reintersect/effect/expo/Expo", {
  effect: Effect.gen(function* () {
    const expoToken = yield* Config.option(Config.redacted("EXPO_ACCESS_TOKEN"));

    const client = yield* Effect.sync(
      () =>
        new ExpoServerSdk({
          accessToken: Option.match(expoToken, {
            onNone: () => undefined,
            onSome: Redacted.value,
          }),
        }),
    ).pipe(Effect.withSpan("expo.createClient"));

    const sendChunk = (chunk: ExpoPushMessage[]) =>
      Effect.tryPromise({
        try: async () => await client.sendPushNotificationsAsync(chunk),
        catch: (error) =>
          new ExpoError({
            message: `Failed to send push notification chunk: ${sdkErrorMessage(error)}`,
            cause: Option.some(new SendPushNotificationError({ originalError: error })),
          }),
      }).pipe(Effect.withSpan("expo.sendPushNotificationChunk"));

    const getReceiptsChunk = (chunk: ExpoPushReceiptId[]) =>
      Effect.tryPromise({
        try: async () => await client.getPushNotificationReceiptsAsync(chunk),
        catch: (error) =>
          new ExpoError({
            message: `Failed to get notification receipts chunk: ${sdkErrorMessage(error)}`,
            cause: Option.some(new GetPushNotificationReceiptsError({ originalError: error })),
          }),
      }).pipe(Effect.withSpan("expo.getPushNotificationReceiptsChunk"));

    return {
      sendPushNotification: (message: ExpoPushMessage) =>
        Effect.tryPromise({
          try: async () => await client.sendPushNotificationsAsync([message]),
          catch: (error) =>
            new ExpoError({
              message: `Failed to send push notification: ${sdkErrorMessage(error)}`,
              cause: Option.some(new SendPushNotificationError({ originalError: error })),
            }),
        }).pipe(Effect.withSpan("expo.sendPushNotification")),
      getNotificationReceipt: (receiptId: ExpoPushReceiptId) =>
        Effect.tryPromise({
          try: async () => await client.getPushNotificationReceiptsAsync([receiptId]),
          catch: (error) =>
            new ExpoError({
              message: `Failed to get notification receipt: ${sdkErrorMessage(error)}`,
              cause: Option.some(new GetPushNotificationReceiptsError({ originalError: error })),
            }),
        }).pipe(Effect.withSpan("expo.getNotificationReceipt")),
      sendPushNotifications: <E = never, R = never>(
        messages: readonly ExpoPushMessage[],
        options?: PushDeviceNotRegisteredOptions<E, R>,
      ): Effect.Effect<SendPushNotificationsResult, ExpoError | E, R> =>
        Effect.gen(function* () {
          if (messages.length === 0) {
            return { pendingReceipts: [], tickets: [], unregisteredTokens: [] };
          }

          const chunks = client.chunkPushNotifications([...messages]);
          const ticketChunks = yield* Effect.forEach(chunks, sendChunk);
          const tickets = ticketChunks.flat();

          const unregisteredTokens = collectUnregisteredTokensFromTickets(messages, tickets);
          const pendingReceipts = collectPendingPushReceipts(messages, tickets);

          yield* logPushErrors("Expo push tickets reported errors", tickets);

          if (unregisteredTokens.length > 0 && options?.onDeviceNotRegistered) {
            yield* options.onDeviceNotRegistered(unregisteredTokens);
          }

          yield* Effect.annotateCurrentSpan({
            messageCount: messages.length,
            ticketCount: tickets.length,
            unregisteredCount: unregisteredTokens.length,
          });

          return { pendingReceipts, tickets, unregisteredTokens };
        }).pipe(Effect.withSpan("expo.sendPushNotifications")),
      checkPushNotificationReceipts: <E = never, R = never>(
        pendingReceipts: readonly PendingPushReceipt[],
        options?: PushDeviceNotRegisteredOptions<E, R>,
      ): Effect.Effect<CheckPushNotificationReceiptsResult, ExpoError | E, R> =>
        Effect.gen(function* () {
          if (pendingReceipts.length === 0) {
            return { receipts: {}, unregisteredTokens: [] };
          }

          const chunks = client.chunkPushNotificationReceiptIds(
            pendingReceipts.map(({ receiptId }) => receiptId),
          );
          const receiptMaps = yield* Effect.forEach(chunks, getReceiptsChunk);
          const receipts = Object.assign({}, ...receiptMaps) as {
            [id: string]: ExpoPushReceipt;
          };

          const unregisteredTokens = collectUnregisteredTokensFromReceipts(
            pendingReceipts,
            receipts,
          );

          yield* logPushErrors("Expo push receipts reported errors", Record.values(receipts));

          if (unregisteredTokens.length > 0 && options?.onDeviceNotRegistered) {
            yield* options.onDeviceNotRegistered(unregisteredTokens);
          }

          yield* Effect.annotateCurrentSpan({
            receiptCount: pendingReceipts.length,
            unregisteredCount: unregisteredTokens.length,
          });

          return { receipts, unregisteredTokens };
        }).pipe(Effect.withSpan("expo.checkPushNotificationReceipts")),
    };
  }),
}) {}
