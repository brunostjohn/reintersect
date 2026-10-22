import { makeChatConversionNoticeJob } from "#connect/chat/jobs";
import { postDiscordConversionNotice } from "#connect/discord/notices";
import { ConnectConversionDiscordNoticeDefinition } from "#jobDefinitions/connectConversionDiscordNotice";

export const ConnectConversionDiscordNotice = makeChatConversionNoticeJob({
  definition: ConnectConversionDiscordNoticeDefinition,
  post: postDiscordConversionNotice,
});
