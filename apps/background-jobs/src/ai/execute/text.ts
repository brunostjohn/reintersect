import { getCirclePermalink, getConversationPermalink } from "@reintersect/effect/schema";
import {
  type ActorIdentitySource,
  actorIdentity,
  appUrl,
  profileName,
  SYSTEM_METADATA_SENTINEL,
  UNKNOWN_MEMBER_NAME,
} from "@reintersect/effect/utils";
import { serializeAgentMention } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Order, pipe, String } from "effect";
import { promptContextValue } from "#ai/prompts/index";
import { surfacedLines } from "#ai/tools/surfacedNotes";
import {
  type BriefCard,
  type BriefStreamMessage,
  cardSection,
  streamWindowSection,
} from "./briefSections";
import {
  EXECUTE_BRIEF_MAX_CHARS,
  EXECUTE_BRIEF_MAX_REPLIES,
  EXECUTE_BRIEF_NOTE_MAX_CHARS,
  EXECUTE_BRIEF_OPENING_MAX_CHARS,
  EXECUTE_BRIEF_POST_BODY_MAX_CHARS,
  fitNewestReplies,
  truncateAtParagraph,
} from "./budget";

const SECTION_SEPARATOR = "\n\n";
const UNNAMED_PERSON = "Teammate";
const EMPTY_BODY = "(no written content)";
const FROM_CHAT_BODY =
  "(Reintersect gathered this conversation from the circle chat, so it has no opening post; its first message is under ## Replies.)";

export interface BriefUser {
  readonly firstName: string | null;
  readonly lastName: string | null;
}

export interface BriefPost {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly author: string;
  readonly createdAt: Date;
  readonly fromChat: boolean;
  readonly circle: { readonly id: string; readonly name: string; readonly slug: string };
}

export interface BriefReply {
  readonly id: string;
  readonly parentId: string | null;
  readonly author: string;
  readonly createdAt: Date;
  readonly body: string;
  readonly surfaced?: ReadonlyArray<string>;
}

export interface BriefDecision {
  readonly title: string;
  readonly summary: string;
  readonly recordedAt: Date;
}

export interface ComposeBriefOptions {
  readonly requester: string;
  readonly asOf: Date;
  readonly post: BriefPost;
  readonly card: Option.Option<BriefCard>;
  readonly opening: Option.Option<BriefReply>;
  readonly replies: { readonly rows: ReadonlyArray<BriefReply>; readonly total: number };
  readonly focus: Option.Option<BriefReply>;
  readonly streamWindow: ReadonlyArray<BriefStreamMessage>;
  readonly decision: Option.Option<BriefDecision>;
  readonly note: Option.Option<string>;
}

export const briefText = (value: string) => value.replaceAll(SYSTEM_METADATA_SENTINEL, "");

export const personLabel = (user: BriefUser | null | undefined) =>
  promptContextValue(profileName(user)) || UNNAMED_PERSON;

export const actorLabel = (actor: ActorIdentitySource) =>
  pipe(
    actorIdentity(actor).name,
    Option.liftPredicate((name) => name !== UNKNOWN_MEMBER_NAME),
    Option.map(promptContextValue),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => UNNAMED_PERSON),
  );

const mention = (itemType: "circle" | "post", id: string, label: string) =>
  serializeAgentMention({ itemType, id, label }) ?? label;

const bodyOrPlaceholder = (body: string) => (body.length === 0 ? EMPTY_BODY : body);

const headerSection = ({ requester, asOf, post }: ComposeBriefOptions) =>
  [
    `Execute requested by ${requester} at ${asOf.toISOString()}.`,
    `Conversation ${mention("post", post.id, post.title)} (id ${post.id}, ${getConversationPermalink({ origin: appUrl, postId: post.id, teamSlug: post.circle.slug })}) in Circle ${mention("circle", post.circle.id, post.circle.name)} (id ${post.circle.id}, ${getCirclePermalink({ origin: appUrl, teamSlug: post.circle.slug })}), posted by ${post.author} on ${post.createdAt.toISOString()}.`,
    "Replies and the Decision are as of the request time; edits made later are not tracked.",
  ].join("\n");

const byPostedAt = Order.combine(
  Order.mapInput(Order.Date, (reply: BriefReply) => reply.createdAt),
  Order.mapInput(Order.string, (reply: BriefReply) => reply.id),
);

const focusSection = (requester: string, reply: BriefReply) =>
  `## Focus${SECTION_SEPARATOR}${requester} pointed you at reply ${reply.id} by ${reply.author} at ${reply.createdAt.toISOString()}. Act on that reply; the rest of the Conversation is context. Its full text is under ## Replies.`;

const conversationSection = (post: BriefPost) => {
  const body = truncateAtParagraph(post.body, EXECUTE_BRIEF_POST_BODY_MAX_CHARS);
  const marker = body.truncated
    ? `${SECTION_SEPARATOR}[… body truncated; read it in full with ReadConversation]`
    : "";
  const empty = post.fromChat ? FROM_CHAT_BODY : EMPTY_BODY;

  return `## Conversation${SECTION_SEPARATOR}${post.title}${SECTION_SEPARATOR}${body.text.length === 0 ? empty : body.text}${marker}`;
};

export const replySection = (reply: BriefReply) => {
  const parent = reply.parentId === null ? "" : ` (replying to ${reply.parentId})`;

  return [
    `### Reply ${reply.id} by ${reply.author} at ${reply.createdAt.toISOString()}${parent}`,
    bodyOrPlaceholder(reply.body),
    ...surfacedLines(reply.surfaced),
  ].join("\n");
};

interface RepliesSectionOptions {
  readonly before: Option.Option<BriefReply>;
  readonly postId: string;
  readonly opening: Option.Option<BriefReply>;
  readonly shown: ReadonlyArray<BriefReply>;
  readonly total: number;
}

const earlierMarker = (postId: string, omitted: number, before: Option.Option<BriefReply>) =>
  `[${omitted} earlier replies not shown; read them with ReadConversation conversationId="${postId}" position=${Option.match(
    before,
    {
      onNone: () => '{ kind: "start" }',
      onSome: ({ id }) => `{ kind: "before", messageId: "${id}" }`,
    },
  )}.]`;

const repliesSection = ({ before, postId, opening, shown, total }: RepliesSectionOptions) => {
  if (total === 0) return `## Replies${SECTION_SEPARATOR}No replies as of the request.`;

  const count = shown.length + (Option.isSome(opening) ? 1 : 0);
  const omitted = total - count;
  const heading = `## Replies (${count} of ${total} as of the request)`;
  const marker = omitted > 0 ? [earlierMarker(postId, omitted, before)] : [];

  return [
    heading,
    ...Option.toArray(Option.map(opening, replySection)),
    ...marker,
    ...Array.map(shown, replySection),
  ].join(SECTION_SEPARATOR);
};

const decisionSection = (decision: BriefDecision) =>
  `## Decision (recorded ${decision.recordedAt.toISOString()}; context only)${SECTION_SEPARATOR}${decision.title}${SECTION_SEPARATOR}${decision.summary}`;

const noteSection = (requester: string, note: string) => {
  const body = truncateAtParagraph(note, EXECUTE_BRIEF_NOTE_MAX_CHARS);

  return `## Note from ${requester}${SECTION_SEPARATOR}${bodyOrPlaceholder(body.text)}${body.truncated ? `${SECTION_SEPARATOR}[… note truncated]` : ""}`;
};

const continueSection = (postId: string) =>
  `## Continue${SECTION_SEPARATOR}ReadConversation conversationId="${postId}" requires a position: start with { kind: "start" } or { kind: "latest" }, then pass its previous or next position to continue. The default window is 20 messages; limit accepts up to 50.`;

const openingReply = (reply: BriefReply) => ({
  ...reply,
  body: truncateAtParagraph(reply.body, EXECUTE_BRIEF_OPENING_MAX_CHARS).text,
});

export const composeBrief = (options: ComposeBriefOptions) => {
  const head = [
    headerSection(options),
    conversationSection(options.post),
    ...Option.toArray(Option.map(options.card, cardSection)),
    ...Option.match(options.focus, {
      onNone: () => [],
      onSome: (reply) => [focusSection(options.requester, reply)],
    }),
    ...Option.toArray(streamWindowSection(options.streamWindow)),
  ];
  const tail = [
    ...Option.match(options.decision, { onNone: () => [], onSome: (d) => [decisionSection(d)] }),
    ...Option.match(options.note, {
      onNone: () => [],
      onSome: (note) => [noteSection(options.requester, note)],
    }),
    continueSection(options.post.id),
  ];
  const measure = (reply: BriefReply) => replySection(reply).length + SECTION_SEPARATOR.length;
  const focusId = Option.getOrUndefined(Option.map(options.focus, (reply) => reply.id));
  const window = Array.takeRight(options.replies.rows, EXECUTE_BRIEF_MAX_REPLIES);
  const opening = pipe(
    options.opening,
    Option.filter(({ id }) => id !== focusId && !Array.some(window, (reply) => reply.id === id)),
    Option.map(openingReply),
  );
  const fixedLength =
    [...head, ...tail].join(SECTION_SEPARATOR).length +
    Option.match(opening, { onNone: () => 0, onSome: measure }) +
    Option.match(options.focus, { onNone: () => 0, onSome: measure });
  const fitted = fitNewestReplies({
    replies: Array.filter(window, (reply) => reply.id !== focusId),
    budget: EXECUTE_BRIEF_MAX_CHARS - fixedLength,
    measure,
  });
  const shown = Option.match(options.focus, {
    onNone: () => fitted,
    onSome: (reply) => Array.sort(Array.append(fitted, reply), byPostedAt),
  });
  const replies = repliesSection({
    before: Array.head(fitted),
    postId: options.post.id,
    opening,
    shown,
    total: options.replies.total,
  });

  return [...head, replies, ...tail].join(SECTION_SEPARATOR);
};
