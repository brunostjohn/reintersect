import { provideZeroCitationData } from "./citationData";
import { provideZeroCustomEmojiData } from "./customEmojiData";
import { provideZeroIntegrationEditorData } from "./integrationEditorData";
import { provideZeroMentionData } from "./mentionData";
import { provideZeroPollData } from "./pollData";
import { provideZeroReferenceData } from "./referenceData";

export const provideZeroEditorData = () => {
  provideZeroMentionData();
  provideZeroCustomEmojiData();
  provideZeroCitationData();
  provideZeroReferenceData();
  provideZeroPollData();
  provideZeroIntegrationEditorData();
};
