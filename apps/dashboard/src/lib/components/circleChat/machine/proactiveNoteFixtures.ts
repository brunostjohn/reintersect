import type { JSONContent } from "@tiptap/core";
import type {
  ChatMessageRow,
  ConversationLabel,
  LinkedRecord,
  ProactiveCase,
  RelatedConversation,
} from "$lib/components/circleChat/types";
import type { HostedIntegrationBlocks } from "$lib/components/editor/adapters/integrationBlockRows";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { message } from "$lib/components/circleChat/chat/chatStoryFixtures";
import { chatAuthor } from "$lib/components/circleChat/rowLabels";
import { actorRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { MACHINE_STORY_VIEWER, STORY_PERSON } from "./machineStoryFixtures";

export const REINTERSECT = chatAuthor({
  actor: actorRow(STORY_PERSON.reintersect),
  fallbackId: "actor-reintersect",
  viewerId: MACHINE_STORY_VIEWER,
});

interface ProactiveNoteOptions {
  readonly id: string;
  readonly case: ProactiveCase;
  readonly minutes: number;
  readonly text?: string;
  readonly content?: JSONContent;
  readonly integrationBlocks?: HostedIntegrationBlocks;
  readonly conversation?: ConversationLabel;
  readonly decision?: LinkedRecord;
  readonly related?: RelatedConversation;
  readonly citations?: ReadonlyArray<string>;
}

const noteBody = ({ id, minutes, text, content, conversation }: ProactiveNoteOptions) => {
  const row = message({
    id,
    author: REINTERSECT,
    minutes,
    text: text === undefined ? undefined : [text],
    content,
    conversation,
  });

  return content === undefined ? row : { ...row, plainText: plainTextFromContent(content) };
};

export const proactiveRow = (options: ProactiveNoteOptions): ChatMessageRow => ({
  ...noteBody(options),
  ...(options.integrationBlocks === undefined
    ? {}
    : { integrationBlocks: options.integrationBlocks }),
  proactive: {
    id: `proactive-${options.id}`,
    case: options.case,
    citationMessageIds: options.citations ?? [],
    decision: options.decision ?? null,
    related: options.related ?? null,
    dismissed: false,
    feedback: null,
  },
});
