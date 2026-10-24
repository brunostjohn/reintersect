import type { ConversationPhase, MessageFiling } from "@reintersect/effect/schema";
import type { PostCountsSource } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { TeamReactionActorSource } from "@/components/reactions/reactionActors";
import type { ActorSource } from "./actorIdentityTypes";
import type {
  CardDetailSource,
  CardMemberSource,
  CitedSource,
  MemberSource,
  MessageSource,
  NudgeSource,
  StatusChangeSource,
  StreamCardSource,
  StreamSource,
} from "./rowSources";

export interface FixturePerson {
  readonly id: string;
  readonly name: string;
  readonly kind: "member" | "agent" | "app" | "external";
}

export type FakeStreamRow = StreamSource & {
  readonly teamId: string;
  readonly messageId: string | null;
  readonly postId: string | null;
  readonly callId: string | null;
};

export const PLAYGROUND_TEAM_ID = "team-playground";

export const memberIdOf = (personId: string) => `member-${personId}`;

export const actorIdOf = (person: FixturePerson) =>
  person.kind === "member" ? memberIdOf(person.id) : `actor-${person.id}`;

export const POST_ID_PREFIX = "post-";

export const LOCAL_CONVERSATION_PREFIX = "local:";

export const postIdOf = (conversation: string) =>
  conversation.startsWith(LOCAL_CONVERSATION_PREFIX)
    ? conversation.slice(LOCAL_CONVERSATION_PREFIX.length)
    : `${POST_ID_PREFIX}${conversation}`;

const scriptContent = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: text === "" ? [] : [{ type: "text", text }] }],
});

const userRow = (person: FixturePerson) => ({
  id: `user-${person.id}`,
  name: person.name,
  firstName: person.name.split(" ")[0] ?? person.name,
  lastName: null,
  image: null,
  imageTransformedAt: null,
});

export const memberRow = (person: FixturePerson): MemberSource => ({
  id: memberIdOf(person.id),
  userId: `user-${person.id}`,
  user: userRow(person),
});

export const actorRow = (person: FixturePerson): ActorSource => {
  if (person.kind === "member") {
    return { id: memberIdOf(person.id), kind: "member", member: memberRow(person) };
  }
  if (person.kind === "agent") return { id: actorIdOf(person), kind: "agent", displayName: null };

  return {
    id: actorIdOf(person),
    kind: "external",
    displayName: person.name,
    externalWorkspaceName: "Hexclave",
    sourcePeer: { kind: "discord", displayName: "Hexclave" },
  };
};

export interface ReactionOptions {
  readonly id: string;
  readonly emoji: string;
  readonly person: FixturePerson;
}

export const reactionRow = (options: ReactionOptions): TeamReactionActorSource => ({
  id: options.id,
  emoji: options.emoji,
  anchor: null,
  actorId: actorIdOf(options.person),
  actor: actorRow(options.person),
  createdByTeamMember: {
    member: { id: memberIdOf(options.person.id), user: userRow(options.person) },
  },
});

export interface CitedOptions {
  readonly id: string;
  readonly person: FixturePerson;
  readonly text: string;
  readonly createdAt: number;
}

export const citedRow = ({ id, person, text, createdAt }: CitedOptions): CitedSource => ({
  id,
  content: scriptContent(text),
  createdAt,
  authorId: actorIdOf(person),
  author: actorRow(person),
});

export interface MessageOptions extends CitedOptions {
  readonly postId: string | null;
  readonly filing: MessageFiling;
  readonly editedAt?: number | null;
  readonly replyTo?: (CitedSource & { readonly streamEntry?: { readonly id: string } }) | undefined;
  readonly reactions?: ReadonlyArray<TeamReactionActorSource>;
}

export const messageSource = (options: MessageOptions): MessageSource => ({
  ...citedRow(options),
  postId: options.postId,
  replyToMessageId: options.replyTo?.id ?? null,
  filing: options.filing,
  editedAt: options.editedAt ?? null,
  reactions: options.reactions ?? [],
  attachments: [],
  replyToMessage: options.replyTo,
  proactive: undefined,
});

export const cardLookup =
  (cards: ReadonlyArray<StreamCardSource>) =>
  (postId: string): StreamCardSource | undefined =>
    cards.find(({ id }) => id === postId);

export const postCountsOf = (postId: string, commentCount: number): PostCountsSource => ({
  legacyCommentCount: 0,
  legacyEventCount: 0,
  legacyAppEventCount: 0,
  lastAppActivityAt: null,
  counts: {
    id: postId,
    commentCount,
    eventCount: commentCount,
    appEventCount: 0,
    lastAppEventAt: null,
    updatedAt: 0,
  },
});

export const messageEntry = (entryId: string, message: MessageSource): FakeStreamRow => ({
  id: entryId,
  teamId: PLAYGROUND_TEAM_ID,
  kind: "message",
  messageId: message.id,
  postId: null,
  callId: null,
  createdAt: message.createdAt,
  message,
  post: undefined,
  call: undefined,
});

export interface AgreedFixture {
  readonly statement: string;
  readonly messageId: string;
  readonly at: number;
}

export interface CardOptions {
  readonly conversation: string;
  readonly title: string;
  readonly titleSource: "machine" | "person";
  readonly phase: ConversationPhase;
  readonly engaged?: boolean;
  readonly phaseSource: "machine" | "person";
  readonly phaseChangedAt: number;
  readonly createdAt: number;
  readonly lastMessageAt: number;
  readonly whereStands: string | null;
  readonly lineShown?: boolean;
  readonly starter: FixturePerson;
  readonly members: ReadonlyArray<CardMemberSource>;
  readonly statusChanges: ReadonlyArray<StatusChangeSource>;
  readonly commentCount: number;
  readonly agreed: AgreedFixture | null;
  readonly decided: boolean;
}

export interface CardFixture extends CardDetailSource {
  readonly post: NonNullable<CardDetailSource["post"]>;
}

export const cardRow = (options: CardOptions): CardFixture => ({
  id: postIdOf(options.conversation),
  titleText: options.title,
  titleSource: options.titleSource,
  phase: options.phase,
  engaged: options.engaged ?? true,
  circleStatusId: null,
  phaseSource: options.phaseSource,
  phaseChangedAt: options.phaseChangedAt,
  whereStands: options.whereStands,
  lineShown: options.lineShown ?? true,
  lastMessageAt: options.lastMessageAt,
  createdAt: options.createdAt,
  agreedStatement: options.agreed?.statement ?? null,
  agreedMessageId: options.agreed?.messageId ?? null,
  agreedAt: options.agreed?.at ?? null,
  circleStatus: undefined,
  members: options.members,
  statusChanges: options.statusChanges,
  post: {
    id: postIdOf(options.conversation),
    authorId: actorIdOf(options.starter),
    ...postCountsOf(postIdOf(options.conversation), options.commentCount),
    currentDecisionId: options.decided ? `decision-${options.conversation}` : null,
    liveCallId: null,
    author: actorRow(options.starter),
  },
});

export interface NudgeOptions {
  readonly agreedMessage: CitedSource;
  readonly dismissed: boolean;
}

export const nudgeRow = (
  card: CardDetailSource,
  { agreedMessage, dismissed }: NudgeOptions,
): NudgeSource => ({
  ...card,
  agreedMessage,
  post: { nudgeDismissals: dismissed ? [{ id: `dismissal-${card.id}`, nudge: "agreed" }] : [] },
});
