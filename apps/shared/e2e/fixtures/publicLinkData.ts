import type {
  PublicChatPartSchema,
  PublicChatPayloadSchema,
  PublicDecisionPayloadSchema,
  PublicLinkKind,
  PublicPostPayloadSchema,
} from "@reintersect/effect/types/publicLink";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { deterministicUlid } from "@reintersect/database/ulid";
import { connectViewQuoteKey } from "@reintersect/effect/schema/connectView";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Number } from "effect";

type ChatPayload = typeof PublicChatPayloadSchema.Encoded;

type ChatStep = Extract<typeof PublicChatPartSchema.Encoded, { readonly _tag: "step" }>;

export interface SeededPublicLink {
  readonly kind: PublicLinkKind;
  readonly token: string;
  readonly heading: string;
  readonly text: string;
}

const PUBLIC_LINK_TOKEN_LENGTH = 43;

const linkToken = (label: string) => label.padEnd(PUBLIC_LINK_TOKEN_LENGTH, "0");

const SEEDED_AT_MS = Date.UTC(2026, 9, 1, 9, 0);

const MINUTE_MS = 60_000;

const seededAt = (minutes: number) => new Date(SEEDED_AT_MS + minutes * MINUTE_MS);

export const PUBLIC_POST_CREATED_AT = seededAt(0);

export const publicReplyAt = (index: number) => seededAt(index + 1);

export const PUBLIC_DECIDED_AT = seededAt(20);

export const PUBLIC_CHAT_PROMPT_AT = seededAt(30);

export const PUBLIC_CHAT_ANSWER_AT = seededAt(32);

export const PUBLIC_SNAPSHOT_AT = seededAt(40);

export const PUBLIC_POST_ID = "e2e-share-public-post";

export const PUBLIC_POST_TITLE = "Moving large imports onto the queue";

export const PUBLIC_POST_BODY =
  "Imports over a gigabyte time out on the request path, so they move onto the queue.";

export const CITED_REPLY = {
  id: "e2e-share-public-reply-1",
  text: "With the queue we can retry a failed batch without starting the whole import again.",
};

const SUPPORT_REPLY = {
  id: "e2e-share-public-reply-2",
  text: "Support wants a progress note while a big import runs.",
};

export const PUBLIC_REPLIES = [CITED_REPLY, SUPPORT_REPLY];

export const CITED_TEXT = "retry a failed batch without starting the whole import again";

export const PUBLIC_DECISION_ID = "e2e-share-public-decision";

export const PUBLIC_DECISION_TITLE = "Large imports run on the queue from next week";

export const PUBLIC_DECISION_SUMMARY =
  "Imports over a gigabyte move onto the queue, and support gets a progress note.";

export const PUBLIC_CHAT_ID = "e2e-share-public-chat";

export const PUBLIC_CHAT_TITLE = "Where the importer rollout stands";

export const PUBLIC_CHAT_PROMPT =
  "Where does the importer rollout stand, and what is left before it ships?";

export const PUBLIC_CHAT_HEADING = "Where the rollout stands";

export const PUBLIC_CHAT_ANSWER_MARKDOWN = Array.join(
  [
    `## ${PUBLIC_CHAT_HEADING}`,
    "",
    "Staging has run the queued importer for three nights without a failed batch.",
  ],
  "\n",
);

export const PUBLIC_CHAT_PROMPT_MESSAGE_ID = "e2e-share-public-chat-prompt";

export const PUBLIC_CHAT_ANSWER_MESSAGE_ID = "e2e-share-public-chat-answer";

export const PUBLIC_CHAT_PROMPT_EVENT_ID = deterministicUlid(
  PUBLIC_CHAT_PROMPT_AT.getTime(),
  PUBLIC_CHAT_PROMPT_MESSAGE_ID,
);

export const PUBLIC_CHAT_ANSWER_EVENT_ID = deterministicUlid(
  PUBLIC_CHAT_ANSWER_AT.getTime(),
  PUBLIC_CHAT_ANSWER_MESSAGE_ID,
);

const PUBLIC_CHAT_STEPS = [
  { _tag: "step", title: "Searched the code", icon: "folderSearch", count: 1 },
  { _tag: "step", title: "Read files", icon: "file", count: 3 },
  { _tag: "step", title: "Edited files", icon: "pencil", count: 2 },
  { _tag: "step", title: "Ran a command", icon: "terminal", count: 2 },
  { _tag: "step", title: "Used GitHub", icon: "github", count: 1 },
  { _tag: "step", title: "Opened a pull request", icon: "pullRequest", count: 1 },
] satisfies ReadonlyArray<ChatStep>;

export const PUBLIC_CHAT_STEP_TOTAL = Number.sumAll(
  Array.map(PUBLIC_CHAT_STEPS, ({ count }) => count),
);

export const PUBLIC_POST_LINK: SeededPublicLink = {
  kind: "post",
  token: linkToken("e2eSharePublicPost"),
  heading: PUBLIC_POST_TITLE,
  text: SUPPORT_REPLY.text,
};

export const PUBLIC_DECISION_LINK: SeededPublicLink = {
  kind: "decision",
  token: linkToken("e2eSharePublicDecision"),
  heading: PUBLIC_DECISION_TITLE,
  text: PUBLIC_DECISION_SUMMARY,
};

export const PUBLIC_CHAT_LINK: SeededPublicLink = {
  kind: "agentChat",
  token: linkToken("e2eSharePublicChat"),
  heading: PUBLIC_CHAT_TITLE,
  text: PUBLIC_CHAT_PROMPT,
};

export const PUBLIC_LINKS = [PUBLIC_POST_LINK, PUBLIC_DECISION_LINK, PUBLIC_CHAT_LINK];

export const STOPPED_LINK = { kind: "post", token: linkToken("e2eSharePublicStopped") } as const;

const SHARER = {
  id: BRUNO_MEMBER_ID,
  name: "Bruno St John",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Reintersect",
  peerKind: null,
} satisfies ChatPayload["owner"];

const NO_RESOURCES = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
} satisfies ChatPayload["resources"];

const replyRow = ({ id, text }: (typeof PUBLIC_REPLIES)[number], index: number) => ({
  kind: "reply" as const,
  id,
  author: SHARER,
  content: textDocument(text),
  createdAt: publicReplyAt(index).toISOString(),
  editedAt: null,
  repliesToId: null,
  reactions: [],
  fileIds: [],
  sortPath: String(index + 1).padStart(4, "0"),
  depth: 0 as const,
  rootReplyId: id,
});

export const PUBLIC_POST_PAYLOAD = {
  conversation: {
    id: PUBLIC_POST_ID,
    title: PUBLIC_POST_TITLE,
    author: SHARER,
    createdAt: PUBLIC_POST_CREATED_AT.toISOString(),
    editedAt: null,
    lastActivityAt: publicReplyAt(PUBLIC_REPLIES.length - 1).toISOString(),
    replyCount: PUBLIC_REPLIES.length,
    decision: null,
    reactions: [],
    content: textDocument(PUBLIC_POST_BODY),
    fileIds: [],
    callIds: [],
    participants: [SHARER],
    resources: NO_RESOURCES,
  },
  replies: {
    items: Array.map(PUBLIC_REPLIES, replyRow),
    previousCursor: null,
    nextCursor: null,
    anchorId: null,
    resources: NO_RESOURCES,
  },
} satisfies typeof PublicPostPayloadSchema.Encoded;

const CITED_PARAGRAPH = {
  type: "paragraph",
  content: [
    { type: "text", text: "Failed batches no longer restart an import, because we can " },
    {
      type: "text",
      text: CITED_TEXT,
      marks: [
        {
          type: "provenance",
          attrs: { sources: [{ kind: "reply", ref: CITED_REPLY.id, quote: CITED_TEXT }] },
        },
      ],
    },
    { type: "text", text: "." },
  ],
};

export const PUBLIC_DECISION_PAYLOAD = {
  decision: {
    id: PUBLIC_DECISION_ID,
    title: PUBLIC_DECISION_TITLE,
    summary: PUBLIC_DECISION_SUMMARY,
    resolvedAt: PUBLIC_DECIDED_AT.toISOString(),
    url: "",
  },
  post: { title: PUBLIC_POST_TITLE, author: SHARER },
  resources: {
    ...NO_RESOURCES,
    quotes: {
      [connectViewQuoteKey({ kind: "reply", id: CITED_REPLY.id })]: {
        visible: true,
        authorName: SHARER.name,
        authorAvatarUrl: null,
        viewerPath: "",
        sourceKind: "reply",
        content: textDocument(CITED_REPLY.text),
        createdAt: publicReplyAt(0).toISOString(),
        editedAt: null,
      },
    },
    decisions: {
      [PUBLIC_DECISION_ID]: {
        document: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: PUBLIC_DECISION_SUMMARY }] },
            CITED_PARAGRAPH,
          ],
        },
        title: PUBLIC_DECISION_TITLE,
        status: "current",
        decidedAt: PUBLIC_DECIDED_AT.toISOString(),
        owners: [SHARER],
      },
    },
  },
} satisfies typeof PublicDecisionPayloadSchema.Encoded;

export const PUBLIC_CHAT_PAYLOAD = {
  agent: { name: "Claude Code", seed: "agent_claude_code", harness: "claudeCode" },
  owner: SHARER,
  turns: [
    {
      _tag: "user",
      id: PUBLIC_CHAT_PROMPT_EVENT_ID,
      createdAt: PUBLIC_CHAT_PROMPT_AT.toISOString(),
      author: SHARER,
      content: textDocument(PUBLIC_CHAT_PROMPT),
      fileIds: [],
    },
    {
      _tag: "assistant",
      id: PUBLIC_CHAT_ANSWER_EVENT_ID,
      createdAt: PUBLIC_CHAT_ANSWER_AT.toISOString(),
      parts: [...PUBLIC_CHAT_STEPS, { _tag: "text", markdown: PUBLIC_CHAT_ANSWER_MARKDOWN }],
    },
  ],
  resources: NO_RESOURCES,
} satisfies ChatPayload;
