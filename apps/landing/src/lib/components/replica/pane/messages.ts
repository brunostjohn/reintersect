import type { ConversationId, MessageSegment, StoryMessage } from "$lib/story/types";
import { DATA_MESSAGES, PRODUCT_MESSAGES, REFERENCES } from "$lib/story/fixtures";

const STORY_MESSAGES: readonly StoryMessage[] = [
  ...Object.values(PRODUCT_MESSAGES),
  ...Object.values(DATA_MESSAGES),
];

export const storyMessage = (id: string) => STORY_MESSAGES.find((message) => message.id === id);

export const openingMessage = (conversation: ConversationId) =>
  STORY_MESSAGES.find((message) => message.conversation === conversation);

const segmentText = (segment: MessageSegment) => {
  if (segment.kind === "text") return segment.text;
  if (segment.kind === "mention") return segment.label;

  return REFERENCES[segment.reference].label;
};

export const plainText = (body: readonly MessageSegment[]) => body.map(segmentText).join("");
