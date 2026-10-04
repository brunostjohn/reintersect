import { Effect, Schema } from "effect";
import { postConversionNotice } from "#connect/slack/conversionNotice";
import { createJob } from "#lib/jobs/index";

export const ConnectConversionSlackNotice = createJob({
  id: "connect-conversion-slack-notice",
  payload: Schema.Struct({ slackPeerId: Schema.String, convertedPeerId: Schema.String }),
  run: Effect.fn("ConnectConversionSlackNoticeJob.run")(function* (target) {
    yield* postConversionNotice(target);
  }),
});
