import type {
  ChatAuthor,
  ChatMessageRow,
  ConversationCard,
  ConversationKind,
  ConversationLabel,
  FilingState,
  LoopStripCounts,
} from "$lib/components/circleChat/types";
import {
  ADA,
  HEXCLAVE_SSO,
  KAI,
  LABELS,
  LONG_STATUS_LABEL,
  MIRA,
  minutesAgo,
  PERSON_TITLE,
  SMART_LINES,
  THEO,
} from "./primitiveStoryFixtures";

interface MessageOptions {
  readonly id: string;
  readonly author: ChatAuthor;
  readonly minutes: number;
  readonly text: string;
  readonly conversation?: ConversationLabel;
  readonly filing?: FilingState;
}

const defaultFiling = (conversation: ConversationLabel | undefined): FilingState =>
  conversation === undefined
    ? { kind: "smallTalk" }
    : { kind: "filed", conversationId: conversation.conversationId, provisional: false };

export const chatMessage = (options: MessageOptions): ChatMessageRow => ({
  kind: "message",
  entryId: `entry-${options.id}`,
  messageId: options.id,
  createdAt: minutesAgo(options.minutes),
  updatedAt: minutesAgo(options.minutes),
  editedAt: null,
  author: options.author,
  content: null,
  sourceContent: { type: "doc", content: [] },
  isGif: false,
  plainText: options.text,
  replyTo: null,
  attachments: [],
  reactions: [],
  filing: options.filing ?? defaultFiling(options.conversation),
  conversation: options.conversation ?? null,
  proactive: null,
  hint: null,
  run: null,
});

const TYPING = LABELS.waiting;
const PRICING = LABELS.agreed;
const STATUS_PAGE = LABELS.discussing;

export const SHEET_STREAM: ReadonlyArray<ChatMessageRow> = [
  chatMessage({
    id: "m1",
    author: MIRA,
    minutes: 64,
    conversation: TYPING,
    text: "typing indicator is stuck again. 'Ada is typing…' for ten minutes and Ada was literally in a meeting",
  }),
  chatMessage({
    id: "m2",
    author: MIRA,
    minutes: 63,
    conversation: TYPING,
    text: "only after my laptop wakes from sleep fwiw",
  }),
  chatMessage({
    id: "m3",
    author: ADA,
    minutes: 61,
    conversation: PRICING,
    text: "pricing page: can we kill the annual toggle? nobody clicks it and it makes the table twice as tall",
  }),
  chatMessage({
    id: "m4",
    author: MIRA,
    minutes: 60,
    conversation: TYPING,
    text: "@Kai can you check if the socket reconnect drops the typing events?",
  }),
  chatMessage({
    id: "m5",
    author: THEO,
    minutes: 59,
    conversation: PRICING,
    text: "+1 on killing it. annual only ever comes up on sales calls",
  }),
  chatMessage({
    id: "m6",
    author: KAI,
    minutes: 57,
    conversation: TYPING,
    text: "looking. pretty sure we never resubscribe the presence channel after a reconnect",
  }),
  chatMessage({
    id: "m7",
    author: ADA,
    minutes: 56,
    conversation: PRICING,
    text: "ok fine, kill the toggle. annual stays a sales call thing",
  }),
  chatMessage({ id: "m8", author: THEO, minutes: 55, text: "who put a 🦆 in the standup notes" }),
  chatMessage({ id: "m9", author: KAI, minutes: 55, text: "me. it's load bearing" }),
  chatMessage({
    id: "m10",
    author: THEO,
    minutes: 52,
    conversation: STATUS_PAGE,
    text: "anyone used instatus? betteruptime wants $$$ for a custom domain",
  }),
  chatMessage({
    id: "m11",
    author: KAI,
    minutes: 51,
    conversation: TYPING,
    filing: { kind: "filed", conversationId: TYPING.conversationId, provisional: true },
    text: "repro'd it. reconnect fires, presence never rejoins. fix is small, PR in an hour",
  }),
  chatMessage({
    id: "m12",
    author: MIRA,
    minutes: 50,
    conversation: STATUS_PAGE,
    text: "we used instatus at my last job. fine, but the email templates are ugly",
  }),
];

interface CardOptions {
  readonly label: ConversationLabel;
  readonly kind: ConversationKind;
  readonly whereStands: string | null;
  readonly participants: ReadonlyArray<ChatAuthor>;
  readonly minutes: number;
  readonly messageCount: number;
  readonly unread?: boolean;
}

const card = (options: CardOptions): ConversationCard => ({
  postId: options.label.conversationId,
  kind: options.kind,
  title: options.label.title,
  titleSource: options.label.titleSource,
  whereStands: options.whereStands,
  whereStandsWhy: options.label.status.why,
  linePending: false,
  status: options.label.status,
  startedBy: options.participants[0] ?? THEO,
  participants: options.participants,
  externalWaits: [],
  linked: [],
  messageCount: options.messageCount,
  lastMessageAt: minutesAgo(options.minutes),
  unread: options.unread ?? false,
  href: options.label.href,
});

export const SHEET_CARDS: ReadonlyArray<ConversationCard> = [
  card({
    label: HEXCLAVE_SSO,
    kind: "writeUp",
    whereStands: "Hexclave asked twice for the SSO doc; Ada handed it to Theo for Thursday.",
    participants: [ADA, THEO],
    minutes: 8,
    messageCount: 5,
    unread: true,
  }),
  card({
    label: TYPING,
    kind: "message",
    whereStands: SMART_LINES.waiting,
    participants: [MIRA, KAI, ADA],
    minutes: 51,
    messageCount: 7,
    unread: true,
  }),
  card({
    label: PRICING,
    kind: "message",
    whereStands: SMART_LINES.agreed,
    participants: [ADA, THEO],
    minutes: 56,
    messageCount: 4,
  }),
  card({
    label: PERSON_TITLE,
    kind: "pullRequest",
    whereStands: "Mira's SAML callback PR is in review; Hexclave kickoff is Thursday.",
    participants: [MIRA, THEO],
    minutes: 22,
    messageCount: 12,
  }),
  card({
    label: LABELS.doing,
    kind: "agentRun",
    whereStands: SMART_LINES.doing,
    participants: [KAI],
    minutes: 180,
    messageCount: 9,
  }),
  card({
    label: LONG_STATUS_LABEL,
    kind: "call",
    whereStands: SMART_LINES.long,
    participants: [ADA, THEO, KAI],
    minutes: 60 * 3,
    messageCount: 23,
  }),
  card({
    label: LABELS.decided,
    kind: "decision",
    whereStands: "One senior product designer in Q4, contractor until the offer is signed.",
    participants: [ADA, MIRA],
    minutes: 60 * 26,
    messageCount: 31,
  }),
  card({
    label: LABELS.done,
    kind: "message",
    whereStands: "Kai fixed the double webhook retry and deployed it.",
    participants: [KAI, MIRA],
    minutes: 60 * 5,
    messageCount: 6,
  }),
  card({
    label: STATUS_PAGE,
    kind: "message",
    whereStands: "Theo's pricing out instatus against betteruptime's custom domain tier.",
    participants: [THEO, MIRA],
    minutes: 50,
    messageCount: 2,
  }),
];

export const SHEET_LOOP: LoopStripCounts = {
  since: minutesAgo(60 * 18),
  counts: { waitingOnYou: 1, agreed: 2, new: 4, done: 1 },
  conversationIds: {
    waitingOnYou: [HEXCLAVE_SSO.conversationId],
    agreed: [PRICING.conversationId, "designer"],
    new: [TYPING.conversationId, STATUS_PAGE.conversationId, "onboarding", "northwind"],
    done: ["welcome-email"],
  },
};
