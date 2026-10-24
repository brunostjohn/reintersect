import type { JSONContent } from "@tiptap/core";
import type { AgreedNudge } from "@/components/chat/model/cardTypes";
import type {
  ChatAuthor,
  ChatMessageRow,
  ConversationLabel,
  ConversationPhase,
  ProactiveMessage,
  RelatedConversation,
} from "@/components/chat/model/types";

export const ADA: ChatAuthor = {
  actorId: "actor-ada",
  name: "Ada Okafor",
  shortName: "Ada",
  identity: {
    kind: "member",
    id: "member-ada",
    name: "Ada Okafor",
    subtitle: null,
    avatarId: "member-ada",
    user: null,
    href: "/people/member-ada",
  },
  isViewer: false,
};

export const labelOf = (conversationId: string, phase: ConversationPhase): ConversationLabel => ({
  conversationId,
  title: conversationId,
  titleSource: "machine",
  status: {
    phase,
    engaged: true,
    circleStatusId: null,
    label: null,
    icon: null,
    waitingOn: [],
    waitingOnRoom: false,
    setBy: { kind: "machine", cause: null },
    why: null,
    changedAt: 0,
  },
  href: `/circles/launch/conversation/${conversationId}`,
});

export const AGREED = labelOf("post-agreed", "agreed");
export const WAITING = labelOf("post-waiting", "waiting");

export const PROACTIVE: ProactiveMessage = {
  id: "proactive-1",
  case: "reopens",
  citationMessageIds: ["message-b", "message-a", "message-b"],
  decision: { id: "decision-1", kind: "decision", title: "Annual toggle", href: null },
  related: null,
  dismissed: false,
  feedback: null,
};

export const TRIAGE: ProactiveMessage = {
  ...PROACTIVE,
  id: "proactive-triage",
  case: "triage",
  citationMessageIds: ["message-alert"],
  decision: null,
};

export const WHO_KNOWS: ProactiveMessage = {
  ...PROACTIVE,
  id: "proactive-who-knows",
  case: "who_knows",
  citationMessageIds: [],
  decision: null,
};

export const CALL_RECALL: ProactiveMessage = {
  ...WHO_KNOWS,
  id: "proactive-call-recall",
  case: "call_recall",
};

export const FOLLOW_UP: ProactiveMessage = {
  ...WHO_KNOWS,
  id: "proactive-follow-up",
  case: "follow_up",
};

export const SHARED_CONVERSATION: RelatedConversation = {
  postId: "post-shared",
  title: "Billing retries",
  circleName: "Platform",
  circleEmoji: null,
  href: "/circles/platform/conversation/post-shared",
};

export const OVERLAP_POINTER: ProactiveMessage = {
  ...WHO_KNOWS,
  id: "proactive-overlap",
  case: "overlap",
  related: SHARED_CONVERSATION,
};

export const RICH_NOTE: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Checkout errors jumped after " },
        { type: "text", text: "the 14:02 deploy", marks: [{ type: "bold" }] },
        { type: "text", text: "." },
      ],
    },
    {
      type: "integrationBlock",
      attrs: {
        blockId: "block-triage",
        appId: "app-reintersect",
        blockType: "agent",
        title: "Checkout errors",
        summary: "412 errors since 14:02 on checkout-api.",
      },
    },
  ],
};

export const PLAIN_NOTE: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "This might reopen an earlier decision." }],
    },
  ],
};

interface FixtureMessageOptions {
  readonly id: string;
  readonly conversation?: ConversationLabel | null;
  readonly proactive?: ProactiveMessage | null;
  readonly hinted?: boolean;
  readonly content?: JSONContent | null;
}

export const fixtureMessage = ({
  id,
  conversation = null,
  proactive = null,
  hinted = false,
  content = null,
}: FixtureMessageOptions): ChatMessageRow => ({
  kind: "message",
  entryId: `entry-${id}`,
  messageId: id,
  createdAt: 0,
  updatedAt: 0,
  editedAt: null,
  author: ADA,
  content,
  sourceContent: content ?? { type: "doc" },
  plainText: id,
  isGif: false,
  replyTo: null,
  attachments: [],
  reactions: [],
  filing:
    conversation === null
      ? { kind: "pending" }
      : { kind: "explicit", conversationId: conversation.conversationId },
  conversation,
  proactive,
  hint: hinted ? { id: `hint-${id}`, answer: "Ship it Friday.", citations: [] } : null,
  run: null,
});

export const fixtureNudge = (postId: string, agreedAt = 0): AgreedNudge => ({
  postId,
  title: postId,
  statement: null,
  why: { messageId: `why-${postId}`, author: ADA, snippet: "ship it", at: 0 },
  anchorMessageId: `anchor-${postId}`,
  agreedAt,
});
