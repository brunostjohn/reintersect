import type { CallCardDisplay, ChatEntry, MessageDisplay } from "$lib/components/replica/types";
import type { MessageSegment, StoryAuthor, StoryMessage } from "$lib/story/types";
import { CHROME } from "$lib/components/replica/base/chrome";
import {
  DATA_MESSAGES,
  PEOPLE,
  PRODUCT_MESSAGES,
  REFERENCES,
  SENT_MESSAGES,
} from "$lib/story/fixtures";

interface MessageEntryOptions {
  message: StoryMessage;
  display?: Partial<MessageDisplay>;
}

interface DayEntryOptions {
  id: string;
  label: string;
  progress?: number;
}

const STORY_MESSAGES: readonly StoryMessage[] = [
  ...Object.values(PRODUCT_MESSAGES),
  ...Object.values(SENT_MESSAGES),
  ...Object.values(DATA_MESSAGES),
];

export const SETTLED_MESSAGE: MessageDisplay = {
  progress: 1,
  grouped: false,
  tag: null,
  flash: 0,
  reactions: [],
  hint: null,
  run: null,
  attachment: null,
  pullRequest: null,
};

export const messageEntry = ({ message, display }: MessageEntryOptions) =>
  ({
    kind: "message",
    id: message.id,
    message,
    display: { ...SETTLED_MESSAGE, ...display },
  }) satisfies ChatEntry;

export const dayEntry = ({ id, label, progress = 1 }: DayEntryOptions) =>
  ({ kind: "day", id, label, progress }) satisfies ChatEntry;

export const callEntry = (id: string, display: CallCardDisplay) =>
  ({ kind: "call", id, display }) satisfies ChatEntry;

export const storyMessage = (id: string) => STORY_MESSAGES.find((message) => message.id === id);

export const authorName = (author: StoryAuthor) =>
  author.kind === "person" ? PEOPLE[author.person].name : CHROME.reintersect;

const segmentText = (segment: MessageSegment) => {
  if (segment.kind === "text") return segment.text;
  if (segment.kind === "mention") return segment.label;

  return REFERENCES[segment.reference].label;
};

export const plainText = (message: StoryMessage) => message.body.map(segmentText).join("");

export const mentionedPerson = (label: string) =>
  Object.values(PEOPLE).find((person) => `@${person.firstName}` === label);
