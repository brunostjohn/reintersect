import type {
  AttachmentKind,
  AuthorKind,
  ChatMessage,
  MessageSource,
} from "@reintersect/chat-structuring/contract";
import type { ReactionEvidence } from "@reintersect/chat-structuring/status";
import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { StructuringMessage } from "#circleChat/types";
import type { MessageDescriptions } from "./types.ts";
import { Array, Match, Option, pipe, Record } from "effect";
import { VOICE_MEMO_TEXT_SELECT } from "#ai/voiceMemoTexts";
import { contentFacts } from "./content.ts";

export const STRUCTURING_MESSAGE_SELECT = {
  id: true,
  teamId: true,
  postId: true,
  filing: true,
  content: true,
  createdAt: true,
  saidAt: true,
  editedAt: true,
  replyToMessageId: true,
  repliesToId: true,
  author: {
    select: {
      id: true,
      kind: true,
      displayName: true,
      member: {
        select: {
          id: true,
          userId: true,
          user: { select: { name: true, firstName: true, lastName: true } },
        },
      },
    },
  },
  reactions: {
    select: {
      emoji: true,
      createdAt: true,
      actorId: true,
      actor: { select: { memberId: true } },
      createdByTeamMember: { select: { memberId: true } },
    },
  },
  attachments: { select: { id: true, fileName: true, mimeType: true } },
  voiceMemos: { select: VOICE_MEMO_TEXT_SELECT },
  connectReplica: { select: { object: { select: { originPeer: { select: { kind: true } } } } } },
  chatArchiveMessage: { select: { provider: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

export type StructuringMessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof STRUCTURING_MESSAGE_SELECT;
}>;

export type DescribableMessageRow = StructuringMessageRow & {
  readonly described?: MessageDescriptions;
};

type AuthorRow = StructuringMessageRow["author"];

const authorKindOf = ({ kind }: AuthorRow): AuthorKind =>
  Match.value(kind).pipe(
    Match.when("member", () => "member" as const),
    Match.when("agent", () => "agent" as const),
    Match.when("app", () => "app" as const),
    Match.orElse(() => "external" as const),
  );

const authorIdOf = (author: AuthorRow) =>
  Option.getOrElse(
    Option.map(Option.fromNullable(author.member), ({ id }) => id),
    () => author.id,
  );

export interface UserNameRow {
  readonly name: string | null;
  readonly firstName: string | null;
  readonly lastName: string | null;
}

const UNKNOWN_AUTHOR = "Someone";

export const userDisplayName = ({ name, firstName, lastName }: UserNameRow) =>
  Option.orElse(
    Option.filter(Option.fromNullable(name), (value) => value !== ""),
    () =>
      Option.liftPredicate(
        Array.join(Array.filterMap([firstName, lastName], Option.fromNullable), " "),
        (joined) => joined !== "",
      ),
  );

const authorNameOf = (author: AuthorRow) =>
  pipe(
    Option.fromNullable(author.member?.user),
    Option.flatMap(userDisplayName),
    Option.orElse(() => Option.fromNullable(author.displayName)),
    Option.getOrElse(() => UNKNOWN_AUTHOR),
  );

export const attachmentKindOf = (mimeType: string): AttachmentKind =>
  Match.value(mimeType).pipe(
    Match.when("image/gif", () => "gif" as const),
    Match.when(
      (type) => type.startsWith("image/"),
      () => "image" as const,
    ),
    Match.when(
      (type) => type.startsWith("video/"),
      () => "video" as const,
    ),
    Match.when(
      (type) => type.startsWith("text/"),
      () => "doc" as const,
    ),
    Match.orElse(() => "file" as const),
  );

const reactionActorOf = (reaction: StructuringMessageRow["reactions"][number]) =>
  reaction.actor?.memberId ??
  reaction.createdByTeamMember?.memberId ??
  reaction.actorId ??
  "unknown";

export const reactionEvidenceOf = ({ reactions }: StructuringMessageRow) =>
  Array.map(
    reactions,
    (reaction): ReactionEvidence => ({
      _tag: "Reaction",
      atMs: reaction.createdAt.getTime(),
      actorId: reactionActorOf(reaction),
    }),
  );

const sourceOf = (row: StructuringMessageRow): MessageSource =>
  pipe(
    Option.fromNullable(row.chatArchiveMessage?.provider),
    Option.orElse(() => Option.fromNullable(row.connectReplica?.object.originPeer.kind)),
    Option.flatMap((provider) =>
      provider === "slack" || provider === "discord" ? Option.some(provider) : Option.none(),
    ),
    Option.getOrElse((): MessageSource => "native"),
  );

const blocksOf = (described: Option.Option<MessageDescriptions>) =>
  Option.match(
    Option.filter(
      Option.map(described, ({ blocks }) => blocks),
      Array.isNonEmptyReadonlyArray,
    ),
    { onNone: () => ({}), onSome: (blocks) => ({ blocks }) },
  );

const toChatMessage = (row: DescribableMessageRow): ChatMessage => {
  const facts = contentFacts(row.content as JSONContent, row.voiceMemos);
  const described = Option.fromNullable(row.described);

  return {
    id: row.id,
    authorId: authorIdOf(row.author),
    authorKind: authorKindOf(row.author),
    createdAt: (row.saidAt ?? row.createdAt).toISOString(),
    ...(row.editedAt === null ? {} : { editedAt: row.editedAt.toISOString() }),
    text: facts.text,
    ...(row.replyToMessageId === null ? {} : { replyToId: row.replyToMessageId }),
    ...(row.repliesToId === null ? {} : { threadRootId: row.repliesToId }),
    mentions: facts.mentions,
    references: facts.references,
    attachments: Option.match(described, {
      onNone: () =>
        Array.map(row.attachments, ({ fileName, mimeType }) => ({
          kind: attachmentKindOf(mimeType),
          name: fileName,
        })),
      onSome: ({ attachments }) => attachments,
    }),
    ...blocksOf(described),
    reactions: pipe(
      Array.groupBy(row.reactions, ({ emoji }) => emoji),
      Record.toEntries,
      Array.map(([emoji, reactions]) => ({
        emoji,
        actorIds: Array.dedupe(Array.map(reactions, reactionActorOf)),
      })),
    ),
    source: sourceOf(row),
  };
};

export const toStructuringMessage = (row: DescribableMessageRow): StructuringMessage => ({
  message: toChatMessage(row),
  filing: row.filing,
  postId: row.postId,
  authorName: authorNameOf(row.author),
  member: Option.map(Option.fromNullable(row.author.member), ({ id, userId }) => ({
    memberId: id,
    userId,
  })),
});
