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
import {
  EXECUTE_BRIEF_MAX_CHARS,
  EXECUTE_BRIEF_MAX_REPLIES,
  EXECUTE_BRIEF_NOTE_MAX_CHARS,
  EXECUTE_BRIEF_POST_BODY_MAX_CHARS,
  firstOmittedReply,
  fitReplies,
  truncateAtParagraph,
} from "./budget";

const SECTION_SEPARATOR = "\n\n";
const UNNAMED_PERSON = "Teammate";
const EMPTY_BODY = "(no written content)";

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
  readonly circle: { readonly id: string; readonly name: string; readonly slug: string };
}

export interface BriefReply {
  readonly id: string;
  readonly parentId: string | null;
  readonly author: string;
  readonly createdAt: Date;
  readonly body: string;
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
  readonly replies: { readonly rows: ReadonlyArray<BriefReply>; readonly total: number };
  readonly focus: Option.Option<BriefReply>;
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
    ? `${SECTION_SEPARATOR}[… body truncated; read it in full with GetConversation]`
    : "";

  return `## Conversation${SECTION_SEPARATOR}${post.title}${SECTION_SEPARATOR}${bodyOrPlaceholder(body.text)}${marker}`;
};

export const replySection = (reply: BriefReply) => {
  const parent = reply.parentId === null ? "" : ` (replying to ${reply.parentId})`;

  return `### Reply ${reply.id} by ${reply.author} at ${reply.createdAt.toISOString()}${parent}\n${bodyOrPlaceholder(reply.body)}`;
};

interface RepliesSectionOptions {
  readonly postId: string;
  readonly shown: ReadonlyArray<BriefReply>;
  readonly total: number;
  readonly firstOmittedId: Option.Option<string>;
}

const repliesSection = ({ postId, shown, total, firstOmittedId }: RepliesSectionOptions) => {
  if (total === 0) return `## Replies${SECTION_SEPARATOR}No replies as of the request.`;

  const heading = `## Replies (${shown.length} of ${total} as of the request)`;
  const omitted = Option.match(firstOmittedId, {
    onNone: () => [],
    onSome: (cursor) => [
      `[${total - shown.length} more replies not shown; continue with GetConversation conversationId="${postId}" replyCursor="${cursor}". Replies posted after the request may also appear there.]`,
    ],
  });

  return [heading, ...Array.map(shown, replySection), ...omitted].join(SECTION_SEPARATOR);
};

const decisionSection = (decision: BriefDecision) =>
  `## Decision (recorded ${decision.recordedAt.toISOString()}; context only)${SECTION_SEPARATOR}${decision.title}${SECTION_SEPARATOR}${decision.summary}`;

const noteSection = (requester: string, note: string) => {
  const body = truncateAtParagraph(note, EXECUTE_BRIEF_NOTE_MAX_CHARS);

  return `## Note from ${requester}${SECTION_SEPARATOR}${bodyOrPlaceholder(body.text)}${body.truncated ? `${SECTION_SEPARATOR}[… note truncated]` : ""}`;
};

const continueSection = (postId: string) =>
  `## Continue${SECTION_SEPARATOR}GetConversation conversationId="${postId}" returns the full thread with reply cursors.`;

export const composeBrief = (options: ComposeBriefOptions) => {
  const head = [
    headerSection(options),
    conversationSection(options.post),
    ...Option.match(options.focus, {
      onNone: () => [],
      onSome: (reply) => [focusSection(options.requester, reply)],
    }),
  ];
  const tail = [
    ...Option.match(options.decision, { onNone: () => [], onSome: (d) => [decisionSection(d)] }),
    ...Option.match(options.note, {
      onNone: () => [],
      onSome: (note) => [noteSection(options.requester, note)],
    }),
    continueSection(options.post.id),
  ];
  const fixedLength = [...head, ...tail].join(SECTION_SEPARATOR).length;
  const measure = (reply: BriefReply) => replySection(reply).length + SECTION_SEPARATOR.length;
  const focusId = Option.getOrUndefined(Option.map(options.focus, (reply) => reply.id));
  const focusLength = Option.match(options.focus, { onNone: () => 0, onSome: measure });
  const candidates = pipe(
    Array.take(options.replies.rows, EXECUTE_BRIEF_MAX_REPLIES),
    Array.filter((reply) => reply.id !== focusId),
  );
  const fit = fitReplies({
    replies: candidates,
    budget: EXECUTE_BRIEF_MAX_CHARS - fixedLength - focusLength,
    measure,
  });
  const firstOmittedId = Option.map(
    firstOmittedReply(fit.firstOmitted, Array.get(options.replies.rows, EXECUTE_BRIEF_MAX_REPLIES)),
    (reply) => reply.id,
  );
  const shown = Option.match(options.focus, {
    onNone: () => fit.shown,
    onSome: (reply) => Array.sort(Array.append(fit.shown, reply), byPostedAt),
  });
  const replies = repliesSection({
    postId: options.post.id,
    shown,
    total: options.replies.total,
    firstOmittedId,
  });

  return [...head, replies, ...tail].join(SECTION_SEPARATOR);
};
