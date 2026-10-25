import type { DbObjectGroup } from "./types.ts";

export const VOICE_SHAPE: DbObjectGroup = {
  id: "voice_shape",
  functions: [],
  triggers: [],
  checks: [
    {
      name: "VoiceMemo_message_check",
      table: "VoiceMemo",
      expression: `("commentId" IS NULL) <> ("memberChatMessageId" IS NULL)`,
    },
    {
      name: "VoiceSpeakerClip_owner_check",
      table: "VoiceSpeakerClip",
      expression: `("callParticipantId" IS NULL) <> ("memoSpeakerId" IS NULL)`,
    },
    {
      name: "CallParticipant_voice_shape_check",
      table: "CallParticipant",
      expression: `("kind" = 'voice') = ("deviceParticipantId" IS NOT NULL) AND ("kind" = 'voice') = ("voiceIndex" IS NOT NULL)`,
    },
    {
      name: "Person_member_kind_check",
      table: "Person",
      expression: `"kind" = 'member' OR "memberId" IS NULL`,
    },
  ],
  partialIndexes: [],
};
