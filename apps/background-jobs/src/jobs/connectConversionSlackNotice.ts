import { makeChatConversionNoticeJob } from "#connect/chat/jobs";
import { postConversionNotice } from "#connect/slack/conversionNotice";
import { ConnectConversionSlackNoticeDefinition } from "#jobDefinitions/connectConversionSlackNotice";

export const ConnectConversionSlackNotice = makeChatConversionNoticeJob({
  definition: ConnectConversionSlackNoticeDefinition,
  post: postConversionNotice,
});
