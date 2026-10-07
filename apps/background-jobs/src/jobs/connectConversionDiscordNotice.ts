import { makeChatConversionNoticeJob } from "#connect/chat/jobs";
import { postDiscordConversionNotice } from "#connect/discord/notices";

export const ConnectConversionDiscordNotice = makeChatConversionNoticeJob({
  provider: "discord",
  post: postDiscordConversionNotice,
});
