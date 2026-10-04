import { provideZeroCitationData } from "./citationData";
import { provideZeroCustomEmojiData } from "./customEmojiData";
import { provideZeroMentionData } from "./mentionData";
import { provideZeroPollData } from "./pollData";
import { provideZeroReferenceData } from "./referenceData";

export const provideZeroEditorData = () => {
  provideZeroMentionData();
  provideZeroCustomEmojiData();
  provideZeroCitationData();
  provideZeroReferenceData();
  provideZeroPollData();
};
