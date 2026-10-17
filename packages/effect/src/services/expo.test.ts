import type { ExpoPushMessage, ExpoPushReceipt, ExpoPushTicket } from "expo-server-sdk";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Ref } from "effect";
import {
  collectPendingPushReceipts,
  collectUnregisteredTokensFromReceipts,
  collectUnregisteredTokensFromTickets,
  Expo,
  expandPushMessageRecipients,
  redactExpoPushTokens,
  summarizePushErrors,
} from "#services/expo";
import { ExpoTest, ExpoTestLayer } from "#testFixtures/expo";

const message = (to: ExpoPushMessage["to"]): ExpoPushMessage => ({
  body: "Notification body",
  title: "Notification title",
  to,
});

describe("expandPushMessageRecipients", () => {
  it("flattens `to` arrays in message order to align with ticket order", () => {
    expect(
      expandPushMessageRecipients([message("token-a"), message(["token-b", "token-c"])]),
    ).toEqual(["token-a", "token-b", "token-c"]);
  });
});

describe("collectUnregisteredTokensFromTickets", () => {
  it("collects DeviceNotRegistered tokens from ticket details", () => {
    const tickets: ExpoPushTicket[] = [
      { id: "receipt-1", status: "ok" },
      {
        details: { error: "DeviceNotRegistered", expoPushToken: "token-b" },
        message: "device gone",
        status: "error",
      },
    ];

    expect(
      collectUnregisteredTokensFromTickets([message("token-a"), message("token-b")], tickets),
    ).toEqual(["token-b"]);
  });

  it("falls back to recipient order when details omit the token", () => {
    const tickets: ExpoPushTicket[] = [
      { details: { error: "DeviceNotRegistered" }, message: "device gone", status: "error" },
      { id: "receipt-1", status: "ok" },
    ];

    expect(
      collectUnregisteredTokensFromTickets([message("token-a"), message("token-b")], tickets),
    ).toEqual(["token-a"]);
  });

  it("ignores non-DeviceNotRegistered errors", () => {
    const tickets: ExpoPushTicket[] = [
      { details: { error: "MessageTooBig" }, message: "too big", status: "error" },
    ];

    expect(collectUnregisteredTokensFromTickets([message("token-a")], tickets)).toEqual([]);
  });
});

describe("collectPendingPushReceipts", () => {
  it("pairs receipt ids with the tokens they were issued for", () => {
    const tickets: ExpoPushTicket[] = [
      { id: "receipt-1", status: "ok" },
      { details: { error: "DeviceNotRegistered" }, message: "device gone", status: "error" },
      { id: "receipt-2", status: "ok" },
    ];

    expect(
      collectPendingPushReceipts([message("token-a"), message(["token-b", "token-c"])], tickets),
    ).toEqual([
      { expoPushToken: "token-a", receiptId: "receipt-1" },
      { expoPushToken: "token-c", receiptId: "receipt-2" },
    ]);
  });
});

describe("collectUnregisteredTokensFromReceipts", () => {
  it("maps DeviceNotRegistered receipts back to their tokens", () => {
    const unregistered = collectUnregisteredTokensFromReceipts(
      [
        { expoPushToken: "token-a", receiptId: "receipt-1" },
        { expoPushToken: "token-b", receiptId: "receipt-2" },
      ],
      {
        "receipt-1": { status: "ok" },
        "receipt-2": {
          details: { error: "DeviceNotRegistered" },
          message: "device gone",
          status: "error",
        },
      },
    );

    expect(unregistered).toEqual(["token-b"]);
  });
});

describe("redactExpoPushTokens", () => {
  it("replaces Expo and Exponent push tokens", () => {
    expect(
      redactExpoPushTokens("ExponentPushToken[abc123] and ExpoPushToken[def456] were rejected"),
    ).toBe("[token] and [token] were rejected");
  });
});

describe("summarizePushErrors", () => {
  it("counts ticket errors by code and keeps the first message per code", () => {
    const tickets: ExpoPushTicket[] = [
      { id: "receipt-1", status: "ok" },
      { details: { error: "InvalidCredentials" }, message: "Missing FCM key", status: "error" },
      { details: { error: "MessageTooBig" }, message: "Payload too large", status: "error" },
      { details: { error: "InvalidCredentials" }, message: "Another FCM failure", status: "error" },
    ];

    expect(summarizePushErrors(tickets)).toEqual({
      countsByCode: { InvalidCredentials: 2, MessageTooBig: 1 },
      messageByCode: { InvalidCredentials: "Missing FCM key", MessageTooBig: "Payload too large" },
    });
  });

  it("leaves DeviceNotRegistered to token pruning", () => {
    const tickets: ExpoPushTicket[] = [
      { details: { error: "DeviceNotRegistered" }, message: "device gone", status: "error" },
    ];

    expect(summarizePushErrors(tickets)).toEqual({ countsByCode: {}, messageByCode: {} });
  });

  it("groups errors without a code under Unknown", () => {
    const tickets: ExpoPushTicket[] = [
      { message: "Something went wrong", status: "error" },
      { details: {}, message: "Something else went wrong", status: "error" },
    ];

    expect(summarizePushErrors(tickets)).toEqual({
      countsByCode: { Unknown: 2 },
      messageByCode: { Unknown: "Something went wrong" },
    });
  });

  it("redacts push tokens from the representative message", () => {
    const tickets: ExpoPushTicket[] = [
      {
        details: { error: "DeveloperError", expoPushToken: "ExponentPushToken[abc123]" },
        message: '"ExponentPushToken[abc123]" is not a valid Expo push token',
        status: "error",
      },
    ];

    expect(summarizePushErrors(tickets).messageByCode).toEqual({
      DeveloperError: '"[token]" is not a valid Expo push token',
    });
  });

  it("summarizes receipt errors", () => {
    const receipts: { [id: string]: ExpoPushReceipt } = {
      "receipt-1": { status: "ok" },
      "receipt-2": {
        details: { error: "MessageRateExceeded" },
        message: "Too many messages",
        status: "error",
      },
    };

    expect(summarizePushErrors(Object.values(receipts))).toEqual({
      countsByCode: { MessageRateExceeded: 1 },
      messageByCode: { MessageRateExceeded: "Too many messages" },
    });
  });
});

describe("Expo.sendPushNotifications (test fixture)", () => {
  it.effect("records sent messages and invokes the pruning callback for dead tokens", () =>
    Effect.gen(function* () {
      const expo = yield* Expo;
      const expoTest = yield* ExpoTest;
      const pruned = yield* Ref.make<readonly string[]>([]);

      yield* expoTest.setNextTickets([
        { id: "receipt-1", status: "ok" },
        {
          details: { error: "DeviceNotRegistered", expoPushToken: "token-b" },
          message: "device gone",
          status: "error",
        },
      ]);

      const result = yield* expo.sendPushNotifications([message("token-a"), message("token-b")], {
        onDeviceNotRegistered: (tokens) => Ref.set(pruned, tokens),
      });

      expect(result.unregisteredTokens).toEqual(["token-b"]);
      expect(result.pendingReceipts).toEqual([
        { expoPushToken: "token-a", receiptId: "receipt-1" },
      ]);
      expect(yield* Ref.get(pruned)).toEqual(["token-b"]);

      const sent = yield* expoTest.getSentPushNotifications;
      expect(sent).toHaveLength(2);
    }).pipe(Effect.provide(ExpoTestLayer)),
  );

  it.effect("does not invoke the pruning callback when all tickets are ok", () =>
    Effect.gen(function* () {
      const expo = yield* Expo;
      const pruned = yield* Ref.make(false);

      const result = yield* expo.sendPushNotifications([message("token-a")], {
        onDeviceNotRegistered: () => Ref.set(pruned, true),
      });

      expect(result.unregisteredTokens).toEqual([]);
      expect(result.pendingReceipts).toHaveLength(1);
      expect(yield* Ref.get(pruned)).toBe(false);
    }).pipe(Effect.provide(ExpoTestLayer)),
  );
});

describe("Expo.checkPushNotificationReceipts (test fixture)", () => {
  it.effect("prunes tokens whose receipts report DeviceNotRegistered", () =>
    Effect.gen(function* () {
      const expo = yield* Expo;
      const expoTest = yield* ExpoTest;
      const pruned = yield* Ref.make<readonly string[]>([]);

      yield* expoTest.setReceipt("receipt-1", { status: "ok" });
      yield* expoTest.setReceipt("receipt-2", {
        details: { error: "DeviceNotRegistered" },
        message: "device gone",
        status: "error",
      });

      const result = yield* expo.checkPushNotificationReceipts(
        [
          { expoPushToken: "token-a", receiptId: "receipt-1" },
          { expoPushToken: "token-b", receiptId: "receipt-2" },
        ],
        { onDeviceNotRegistered: (tokens) => Ref.set(pruned, tokens) },
      );

      expect(result.unregisteredTokens).toEqual(["token-b"]);
      expect(yield* Ref.get(pruned)).toEqual(["token-b"]);
    }).pipe(Effect.provide(ExpoTestLayer)),
  );
});
