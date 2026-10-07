import { makeChatConversionNoticeJob } from "#connect/chat/jobs";
import { postConversionNotice } from "#connect/slack/conversionNotice";

export const ConnectConversionSlackNotice = makeChatConversionNoticeJob({
  provider: "slack",
  post: postConversionNotice,
});
