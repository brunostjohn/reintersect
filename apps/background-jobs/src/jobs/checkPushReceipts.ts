import { Expo } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { prunePushTokens, pruneStalePushTokens } from "#lib/notifications/expoPush";
import { CHECK_PUSH_RECEIPTS_JOB_ID } from "#services/pushReceiptsQueue";

export const CheckPushReceipts = createJob({
  id: CHECK_PUSH_RECEIPTS_JOB_ID,
  payload: Schema.Struct({
    receipts: Schema.Array(
      Schema.Struct({
        receiptId: Schema.String,
        expoPushToken: Schema.String,
      }),
    ),
  }),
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
