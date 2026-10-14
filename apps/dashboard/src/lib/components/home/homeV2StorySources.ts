// i18n-ignore-file: storybook fixtures for the real Home
import type { StoryCircle, StoryPerson } from "./homeV2StoryCast";
import { Option, Schema } from "effect";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import {
  ADA,
  BACKEND,
  KAI,
  MAYA,
  MINUTE,
  MIRA,
  NOW,
  PEOPLE,
  PRODUCT,
  THEO,
} from "./homeV2StoryCast";

interface MessageSpec {
  readonly id: string;
  readonly author: StoryPerson;
  readonly minutesAgo: number;
  readonly text: string;
  readonly paneOnly?: boolean;
}

interface ConversationSpec {
  readonly postId: string;
  readonly circle: StoryCircle;
  readonly messages: ReadonlyArray<MessageSpec>;
}

const messagesOf = ({ postId, circle, messages }: ConversationSpec) =>
  messages.map(({ id, author, minutesAgo, text, paneOnly = false }) => ({
    id,
    postId,
    repliesToId: null,
    createdAt: NOW - minutesAgo * MINUTE,
    content: plainTextDoc(text),
    author: { id: `actor-${author.id}`, kind: "member", memberId: author.id, member: author },
    team: circle,
    streamEntry: paneOnly ? null : { id: `entry-${id}` },
  }));

const MESSAGES = [
  ...messagesOf({
    postId: "post-pricing",
    circle: PRODUCT,
    messages: [
      {
        id: "message-pricing-1",
        author: THEO,
        minutesAgo: 300,
        text: "Annual at 20% off is set up as a coupon, not a price.",
      },
      {
        id: "message-pricing-2",
        author: ADA,
        minutesAgo: 290,
        text: "Partners need the brief before we show a discount.",
      },
      {
        id: "message-pricing-3",
        author: MAYA,
        minutesAgo: 280,
        text: "Then Thursday 16 October, monthly at €12, no discount yet.",
      },
    ],
  }),
  ...messagesOf({
    postId: "post-webhooks",
    circle: BACKEND,
    messages: [
      {
        id: "message-webhooks-1",
        author: ADA,
        minutesAgo: 200,
        text: "Fieldwork times out at 10s. Could we back off to 30s?",
      },
      {
        id: "message-webhooks-2",
        author: MIRA,
        minutesAgo: 190,
        text: "Works for me, as long as we cap the retries at 5.",
        paneOnly: true,
      },
    ],
  }),
  ...messagesOf({
    postId: "post-sdk",
    circle: BACKEND,
    messages: [
      {
        id: "message-sdk-1",
        author: MIRA,
        minutesAgo: 120,
        text: "The README still shows the 0.8 retry example.",
      },
      {
        id: "message-sdk-2",
        author: THEO,
        minutesAgo: 110,
        text: "Fixing it now, then I'll tag 0.9.",
      },
    ],
  }),
];

interface PromptSpec {
  readonly id: string;
  readonly chat: string;
  readonly agent: string;
  readonly author: StoryPerson;
  readonly minutesAgo: number;
  readonly text: string;
}

const prompt = ({ id, chat, agent, author, minutesAgo, text }: PromptSpec) => ({
  id,
  conversationId: chat,
  userMessageId: `prompt-${id}`,
  assistantMessageId: null,
  conversation: { id: chat, conversationType: agent },
  userMessage: {
    authorId: author.id,
    content: plainTextDoc(text),
    createdAt: NOW - minutesAgo * MINUTE,
    author,
  },
});

interface ReplySpec {
  readonly id: string;
  readonly chat: string;
  readonly agent: string;
  readonly minutesAgo: number;
  readonly text: string;
  readonly failed?: boolean;
}

const reply = ({ id, chat, agent, minutesAgo, text, failed = false }: ReplySpec) => ({
  id,
  conversationId: chat,
  userMessageId: null,
  assistantMessageId: `reply-${id}`,
  conversation: { id: chat, conversationType: agent },
  assistantMessage: {
    createdAt: NOW - minutesAgo * MINUTE,
    transcriptSummary: failed
      ? { lastText: null, outcome: { kind: "failed", sentence: text } }
      : { lastText: text, outcome: null },
  },
});

const AGENT_MESSAGES = [
  prompt({
    id: "event-changelog-ask",
    chat: "chat-changelog",
    agent: "reintersect",
    author: KAI,
    minutesAgo: 420,
    text: "Draft the October changelog from what we merged.",
  }),
  reply({
    id: "event-changelog-reply",
    chat: "chat-changelog",
    agent: "reintersect",
    minutesAgo: 410,
    text: "Here's the October changelog: 9 entries, grouped into Calls, Imports and Agents.",
  }),
  prompt({
    id: "event-imports-ask",
    chat: "chat-imports",
    agent: "claudeCode",
    author: MAYA,
    minutesAgo: 360,
    text: "Can imports over 50 MB be split so they stop timing out?",
  }),
  reply({
    id: "event-imports-reply",
    chat: "chat-imports",
    agent: "claudeCode",
    minutesAgo: 340,
    text: "Imports are chunked at 50 MB and I opened a draft pull request.",
  }),
  reply({
    id: "event-e2e-reply",
    chat: "chat-e2e",
    agent: "codex",
    minutesAgo: 250,
    text: "The sandbox ran out of time before the calls suite finished.",
    failed: true,
  }),
];

const decodeMessageIds = Schema.decodeUnknownOption(
  Schema.Struct({ messageIds: Schema.Array(Schema.String) }),
);

const decodeMemberId = Schema.decodeUnknownOption(Schema.Struct({ memberId: Schema.String }));

const idsOf = (args: unknown) =>
  Option.match(decodeMessageIds(args), {
    onNone: (): ReadonlyArray<string> => [],
    onSome: ({ messageIds }) => messageIds,
  });

const personOf = (args: unknown) =>
  Option.getOrUndefined(
    Option.flatMapNullable(decodeMemberId(args), ({ memberId }) =>
      PEOPLE.find(({ id }) => id === memberId),
    ),
  );

export const HOME_STORY_SOURCE_ROWS: Readonly<Record<string, (args: unknown) => unknown>> = {
  "people.person": personOf,
  "home.briefMessages": (args) => MESSAGES.filter(({ id }) => idsOf(args).includes(id)),
  "home.briefAgentMessages": (args) => AGENT_MESSAGES.filter(({ id }) => idsOf(args).includes(id)),
};
