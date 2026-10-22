import { Expo } from "@reintersect/effect/services";
import { Effect } from "effect";
import { CheckPushReceiptsDefinition } from "#jobDefinitions/checkPushReceipts";
import { implementJob } from "#lib/jobs/index";
import { prunePushTokens, pruneStalePushTokens } from "#lib/notifications/expoPush";

export const CheckPushReceipts = implementJob(CheckPushReceiptsDefinition, {
  run: Effect.fn("CheckPushReceipts.run")(function* ({ receipts }) {
    const expo = yield* Expo;

    const { unregisteredTokens } = yield* expo.checkPushNotificationReceipts(receipts, {
      onDeviceNotRegistered: prunePushTokens,
    });

    yield* pruneStalePushTokens;

    yield* Effect.annotateCurrentSpan({
      receiptCount: receipts.length,
      unregisteredCount: unregisteredTokens.length,
    });
  }),
});
