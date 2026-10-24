import type { ViewAuthor } from "@reintersect/connect-svelte/types";
import type {
  PublicChatCardSchema,
  PublicChatItemSchema,
  PublicChatMessageSchema,
  PublicLinkEncoded,
} from "@reintersect/effect/types/publicLink";
import { DECISION, MARA, QUIET_CONVERSATION } from "@reintersect/connect-svelte/fixtures";
import { connectViewQuoteKey } from "@reintersect/effect/schema/connectView";
import { Array } from "effect";

type MessageWire = typeof PublicChatMessageSchema.Encoded;

type ItemWire = typeof PublicChatItemSchema.Encoded;

type CardWire = typeof PublicChatCardSchema.Encoded;

const SNAPSHOT_AT = "2026-10-12T09:00:00.000Z";

const STARTED_AT = Date.parse("2026-10-09T14:00:00.000Z");

const MESSAGE_GAP_MS = 90_000;

const NO_RESOURCES = QUIET_CONVERSATION.resources;

const THEO: ViewAuthor = { ...MARA, id: "actor_theo", name: "Theo Park" };

const INES: ViewAuthor = { ...MARA, id: "actor_ines", name: "Ines Moreau" };

const IMPORTED: ViewAuthor = {
  id: "actor_imported",
  name: "Priya Raman",
  avatarUrl: null,
  kind: "imported",
  workspaceName: null,
  peerKind: null,
};

const REINTERSECT: ViewAuthor = {
  id: "reintersect",
  name: "Reintersect",
  avatarUrl: null,
  kind: "agent",
  workspaceName: null,
  peerKind: null,
};

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (...content: ReadonlyArray<Record<string, unknown>>) => ({
  type: "paragraph",
  content,
});

const doc = (...content: ReadonlyArray<Record<string, unknown>>) => ({ type: "doc", content });

const prose = (...lines: ReadonlyArray<string>) =>
  doc(...Array.map(lines, (line) => paragraph(text(line))));

const at = (index: number) => new Date(STARTED_AT + index * MESSAGE_GAP_MS).toISOString();

interface MessageOptions {
  readonly id: string;
  readonly author: ViewAuthor;
  readonly index: number;
  readonly lines: ReadonlyArray<string>;
}

const message = ({ id, author, index, lines }: MessageOptions): MessageWire => ({
  id,
  author,
  createdAt: at(index),
  editedAt: null,
  content: prose(...lines),
  fileIds: [],
  gif: false,
  replyTo: null,
  reactions: [],
  cards: [],
});

const item = (wire: MessageWire): ItemWire => ({ _tag: "message", ...wire });

const linkBase = (title: string) => ({
  link: { title, snapshotAt: SNAPSHOT_AT, includeReplies: false },
  workspace: { name: "Acme", logoUrl: null, seed: "org_acme" },
  circle: { name: "Product", emoji: "🚀" },
  sharer: MARA,
});

const SHIP_DAY = message({
  id: "message_ship_day",
  author: THEO,
  index: 0,
  lines: ["Can we ship the pricing page on Thursday, or does legal still need a pass?"],
});

const LEGAL = message({
  id: "message_legal",
  author: INES,
  index: 1,
  lines: ["Legal signed off this morning. The only open item is the annual discount copy."],
});

const SHIP_DAY_TARGET = {
  _tag: "message",
  messageId: SHIP_DAY.id,
  author: THEO,
  snippet: "Can we ship the pricing page on Thursday, or does legal still need a pass?",
  attachmentCount: 0,
} as const;

const COPY_BY_WEDNESDAY: MessageWire = {
  ...message({
    id: "message_copy",
    author: MARA,
    index: 2,
    lines: ["Shipping Thursday works. I'll have the pricing copy in by Wednesday."],
  }),
  replyTo: { ...SHIP_DAY_TARGET, onPage: true },
  reactions: [
    { emoji: "👍", count: 2, names: ["Theo Park", "Ines Moreau"] },
    { emoji: "🚀", count: 1, names: ["Theo Park"] },
  ],
};

const QUOTED: MessageWire = {
  ...message({ id: "message_quoted", author: THEO, index: 3, lines: ["That settles it then."] }),
  content: doc(
    {
      type: "quote",
      attrs: {
        source: { kind: "reply", id: COPY_BY_WEDNESDAY.id },
        anchor: { exact: "Shipping Thursday works.", prefix: "", suffix: "", start: 0 },
      },
      content: [paragraph(text("Shipping Thursday works."))],
    },
    paragraph(text("That settles it then.")),
  ),
};

const HISTORY = message({
  id: "message_imported",
  author: IMPORTED,
  index: 4,
  lines: ["For the record, the last pricing change took nine days from copy to launch."],
});

const AGENT_ANSWER: MessageWire = {
  ...message({
    id: "message_agent",
    author: REINTERSECT,
    index: 5,
    lines: ["I started a run to update the pricing table and the annual discount line."],
  }),
  cards: [{ kind: "run", title: "Update the pricing table", state: "succeeded" }],
};

const UNAVAILABLE_REPLY: MessageWire = {
  ...message({
    id: "message_orphan",
    author: INES,
    index: 6,
    lines: ["Agreed. I'll tell support before it goes live."],
  }),
  replyTo: { _tag: "unavailable" },
  editedAt: at(7),
};

const AGREED_AT = at(8);

const CARD: CardWire = {
  id: "post_pricing",
  title: "Pricing page copy",
  whereStands: "Copy lands Wednesday and the page ships Thursday, once the discount line is in.",
  lineShown: true,
  status: { phase: "agreed", engaged: true, label: null, icon: null, waitingOn: [] },
  agreed: {
    statement: "Ship the pricing page on Thursday with the new annual discount copy.",
    at: AGREED_AT,
    by: [MARA, THEO, INES],
  },
  decision: null,
  openQuestions: [
    {
      messageId: SHIP_DAY.id,
      askedBy: THEO,
      text: "Does support need a heads-up before the page goes live?",
    },
  ],
  people: [MARA, THEO, INES],
  startedBy: REINTERSECT,
  startedAt: at(0),
  lastMessageAt: at(9),
  messageCount: 7,
};

const DECISION_DOCUMENT = prose(
  "The pricing page ships on Thursday with the annual discount copy.",
  "Mara owns the copy and Theo owns the release.",
);

const DECIDED_CARD: CardWire = {
  ...CARD,
  status: { phase: "decided", engaged: true, label: null, icon: null, waitingOn: [] },
  decision: { ...DECISION, title: "Ship the pricing page on Thursday", url: "#decision" },
};

const WAITING_CARD: CardWire = {
  ...CARD,
  title: "Trial length for design partners",
  whereStands: null,
  status: { phase: "waiting", engaged: true, label: null, icon: null, waitingOn: [THEO, INES] },
  agreed: null,
  openQuestions: [],
  people: [MARA],
};

const LINE_HIDDEN_CARD: CardWire = {
  ...CARD,
  title: "Pricing page copy review",
  whereStands: "Mara is waiting on Theo to review the pricing page copy.",
  lineShown: false,
  status: { phase: "waiting", engaged: true, label: null, icon: null, waitingOn: [THEO] },
  agreed: null,
  openQuestions: [],
  people: [MARA, THEO],
  messageCount: 2,
};

const DISCUSSING_CARD: CardWire = {
  ...CARD,
  title: "Pricing page ship day",
  whereStands: null,
  status: { phase: "discussing", engaged: false, label: null, icon: null, waitingOn: [] },
  agreed: null,
  openQuestions: [],
  people: [THEO, INES],
  lastMessageAt: at(1),
  messageCount: 2,
};

const ITEMS: ReadonlyArray<ItemWire> = [
  item(SHIP_DAY),
  item(LEGAL),
  item(COPY_BY_WEDNESDAY),
  item(QUOTED),
  {
    _tag: "call",
    id: "call_pricing",
    at: at(4),
    title: "Pricing sync",
    startedAt: at(4),
    durationSeconds: 1500,
    participantCount: 3,
  },
  { _tag: "callTopic", id: "event_topic", at: at(4), callTitle: "Pricing sync" },
  item(HISTORY),
  item(AGENT_ANSWER),
  {
    _tag: "run",
    id: "event_run",
    at: at(5),
    title: "Update the pricing table",
    state: "succeeded",
    startedBy: MARA,
  },
  item(UNAVAILABLE_REPLY),
  {
    _tag: "agreed",
    id: "agreed:post_pricing",
    at: AGREED_AT,
    statement: "Ship the pricing page on Thursday with the new annual discount copy.",
  },
];

const QUOTE_RESOURCES = {
  ...NO_RESOURCES,
  quotes: {
    [connectViewQuoteKey({ kind: "reply", id: COPY_BY_WEDNESDAY.id })]: {
      visible: true as const,
      authorName: MARA.name,
      authorAvatarUrl: null,
      viewerPath: "#chat-message_copy",
      sourceKind: "reply" as const,
      content: COPY_BY_WEDNESDAY.content,
      createdAt: COPY_BY_WEDNESDAY.createdAt,
      editedAt: null,
    },
  },
};

const DECISION_RESOURCES = {
  ...QUOTE_RESOURCES,
  decisions: {
    [DECISION.id]: {
      document: DECISION_DOCUMENT,
      title: "Ship the pricing page on Thursday",
      status: "current" as const,
      decidedAt: DECISION.resolvedAt,
      owners: [MARA, THEO],
    },
  },
};

const LONG_AUTHORS = [MARA, THEO, INES];

const LONG_MESSAGE_COUNT = 1000;

const LONG_OMITTED = 240;

const LONG_ITEMS = Array.makeBy(LONG_MESSAGE_COUNT, (index) =>
  item(
    message({
      id: `message_long_${index}`,
      author: LONG_AUTHORS[index % LONG_AUTHORS.length] ?? MARA,
      index,
      lines: [`Point ${index + 1} on the pricing rollout, with enough detail to wrap a line.`],
    }),
  ),
);

export const PUBLIC_CHAT_STORY_FIXTURES = {
  message: {
    ...linkBase("Shipping Thursday works. I'll have the pricing copy in by Wednesday."),
    kind: "chatMessage",
    payload: {
      message: { ...COPY_BY_WEDNESDAY, replyTo: null },
      conversation: { title: CARD.title },
      resources: NO_RESOURCES,
    },
  },
  messageReply: {
    ...linkBase("Shipping Thursday works. I'll have the pricing copy in by Wednesday."),
    sharer: THEO,
    kind: "chatMessage",
    payload: {
      message: {
        ...COPY_BY_WEDNESDAY,
        replyTo: { ...SHIP_DAY_TARGET, snippet: "", onPage: false },
      },
      conversation: null,
      resources: NO_RESOURCES,
    },
  },
  messageFromReintersect: {
    ...linkBase("I started a run to update the pricing table and the annual discount line."),
    kind: "chatMessage",
    payload: {
      message: AGENT_ANSWER,
      conversation: { title: CARD.title },
      resources: NO_RESOURCES,
    },
  },
  messageWithoutText: {
    ...linkBase(""),
    kind: "chatMessage",
    payload: {
      message: { ...SHIP_DAY, content: doc() },
      conversation: null,
      resources: NO_RESOURCES,
    },
  },
  conversation: {
    ...linkBase(CARD.title),
    kind: "chatConversation",
    payload: {
      shape: "whole",
      card: CARD,
      opening: null,
      items: ITEMS,
      omitted: 0,
      resources: QUOTE_RESOURCES,
    },
  },
  conversationFromPost: {
    ...linkBase(DECIDED_CARD.title),
    kind: "chatConversation",
    payload: {
      shape: "whole",
      card: { ...DECIDED_CARD, startedBy: MARA },
      opening: {
        author: MARA,
        createdAt: at(0),
        content: prose("We need to settle the pricing page before the November freeze."),
        fileIds: [],
      },
      items: [
        ...ITEMS,
        {
          _tag: "decision",
          id: "event_decision",
          at: at(9),
          decisionId: DECISION.id,
          title: "Ship the pricing page on Thursday",
        },
      ],
      omitted: 0,
      resources: DECISION_RESOURCES,
    },
  },
  longConversation: {
    ...linkBase("Pricing rollout, every open point"),
    kind: "chatConversation",
    payload: {
      shape: "whole",
      card: {
        ...CARD,
        title: "Pricing rollout, every open point",
        messageCount: LONG_MESSAGE_COUNT + LONG_OMITTED,
      },
      opening: null,
      items: LONG_ITEMS,
      omitted: LONG_OMITTED,
      resources: NO_RESOURCES,
    },
  },
  conversationDiscussing: {
    ...linkBase(DISCUSSING_CARD.title),
    kind: "chatConversation",
    payload: {
      shape: "whole",
      card: DISCUSSING_CARD,
      opening: null,
      items: [item(SHIP_DAY), item(LEGAL)],
      omitted: 0,
      resources: NO_RESOURCES,
    },
  },
  conversationLineHidden: {
    ...linkBase(LINE_HIDDEN_CARD.title),
    kind: "chatConversation",
    payload: {
      shape: "whole",
      card: LINE_HIDDEN_CARD,
      opening: null,
      items: [item(SHIP_DAY), item(LEGAL)],
      omitted: 0,
      resources: NO_RESOURCES,
    },
  },
  emptyConversation: {
    ...linkBase(WAITING_CARD.title),
    kind: "chatConversation",
    payload: {
      shape: "whole",
      card: { ...WAITING_CARD, messageCount: 0 },
      opening: null,
      items: [],
      omitted: 0,
      resources: NO_RESOURCES,
    },
  },
  outcome: {
    ...linkBase(CARD.title),
    kind: "chatConversation",
    payload: { shape: "outcome", card: CARD, resources: NO_RESOURCES },
  },
  outcomeDecided: {
    ...linkBase(DECIDED_CARD.title),
    kind: "chatConversation",
    payload: { shape: "outcome", card: DECIDED_CARD, resources: DECISION_RESOURCES },
  },
  outcomeWaiting: {
    ...linkBase(WAITING_CARD.title),
    kind: "chatConversation",
    payload: { shape: "outcome", card: WAITING_CARD, resources: NO_RESOURCES },
  },
} satisfies Record<string, PublicLinkEncoded>;
