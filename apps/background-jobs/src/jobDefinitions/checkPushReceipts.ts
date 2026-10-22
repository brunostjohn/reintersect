import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { CHECK_PUSH_RECEIPTS_JOB_ID } from "#services/pushReceiptsQueue";

export const CheckPushReceiptsDefinition = defineJob({
  id: CHECK_PUSH_RECEIPTS_JOB_ID,
  payload: Schema.Struct({
    receipts: Schema.Array(
      Schema.Struct({
        receiptId: Schema.String,
        expoPushToken: Schema.String,
      }),
    ),
  }),
});
