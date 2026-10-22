import type { ConnectChatProvider } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { CHAT_CONVERSION_NOTICE_JOB_IDS, CHAT_TITLE_JOB_IDS } from "#connect/chat/types";
import { defineJob } from "#lib/jobs/defineJob";

export const CHAT_CONVERSION_NOTICE_PEER_KEYS = {
  slack: "slackPeerId",
  discord: "discordPeerId",
} as const satisfies Record<ConnectChatProvider, string>;

export const conversionNoticePayload = (
  peerKey: (typeof CHAT_CONVERSION_NOTICE_PEER_KEYS)[ConnectChatProvider],
) =>
  Schema.Struct({
    chatPeerId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey(peerKey)),
    convertedPeerId: Schema.String,
  });

export const defineChatTitleJob = <Provider extends ConnectChatProvider>(provider: Provider) =>
  defineJob({
    id: CHAT_TITLE_JOB_IDS[provider],
    payload: Schema.Struct({ objectId: Schema.String }),
  });

export const defineChatConversionNoticeJob = <Provider extends ConnectChatProvider>(
  provider: Provider,
) =>
  defineJob({
    id: CHAT_CONVERSION_NOTICE_JOB_IDS[provider],
    payload: conversionNoticePayload(CHAT_CONVERSION_NOTICE_PEER_KEYS[provider]),
  });
