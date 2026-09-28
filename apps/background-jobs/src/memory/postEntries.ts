import type { Prisma } from "@reintersect/database";
import type { MemoryAttachment } from "#memory/sourceAttachments";
import type { MemoryLinkedRecord, MemoryLinkedRecordText } from "#memory/sourceLinks";
import { scrubSecretShapes } from "@reintersect/agent-memory";
import {
  type ActorIdentityKind,
  neutralizeSystemMetadataSentinel,
  redactSecrets,
} from "@reintersect/effect/utils";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option, pipe } from "effect";
import { attributeQuotes } from "#memory/quoteAttribution";
import { withAttachmentBlock } from "#memory/sourceAttachments";
import { renderLinkBlock, withLinkBlock } from "#memory/sourceLinks";

export const POST_ROOT_SORT_PATH = "";

type EntryPost = Prisma.TeamMessageBoardPostGetPayload<{
  select: {
    id: true;
    authorId: true;
    content: true;
    createdAt: true;
    title: true;
    author: { select: { kind: true; displayName: true } };
  };
}>;

export const REPLY_EVENT_SELECT = {
  id: true,
  sortPath: true,
  reply: {
    select: {
      id: true,
      authorId: true,
      content: true,
      createdAt: true,
      author: { select: { kind: true, displayName: true } },
    },
  },
} satisfies Prisma.TeamMessageBoardPostEventSelect;

export type PostReplyEvent = Prisma.TeamMessageBoardPostEventGetPayload<{
  select: typeof REPLY_EVENT_SELECT;
}>;

type PostEntryIdentity =
  | {
      readonly kind: "post";
      readonly postId: string;
      readonly authorMemberId: string | null;
      readonly linkedRecords?: ReadonlyArray<MemoryLinkedRecordText>;
    }
  | {
      readonly kind: "reply";
      readonly postId: string;
      readonly replyId: string;
      readonly authorMemberId: string | null;
      readonly linkedRecords?: ReadonlyArray<MemoryLinkedRecordText>;
    };

interface PostMemoryEntry {
  readonly authorMemberId: string | null;
  readonly role: "person" | "system";
  readonly eventId: string;
  readonly identity: PostEntryIdentity;
  readonly observedOn: string;
  readonly sortPath: string;
  readonly text: string;
}

interface EntryActor {
  readonly kind: ActorIdentityKind;
  readonly displayName?: string | null;
}

export const entryAuthor = (author: EntryActor, authorId: string) =>
  Match.value(author.kind).pipe(
    Match.when("member", () => ({ authorMemberId: authorId, role: "person" as const })),
    Match.when("app", () => ({ authorMemberId: null, role: "system" as const })),
    Match.when("imported", () => ({ authorMemberId: null, role: "person" as const })),
    Match.when("agent", () => ({ authorMemberId: null, role: "system" as const })),
    Match.exhaustive,
  );

const attributedBody = (author: EntryActor, body: string) =>
  author.kind === "imported" && author.displayName ? `${author.displayName.trim()}: ${body}` : body;

const safeText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, []))).trim();

interface SharedContextOptions {
  readonly attachments: ReadonlyArray<MemoryAttachment>;
  readonly body: string;
  readonly links: ReadonlyArray<MemoryLinkedRecord>;
}

const withSharedContext = ({ attachments, body, links }: SharedContextOptions) => {
  const rendered = renderLinkBlock(links);

  return {
    text: safeText(withLinkBlock(withAttachmentBlock(body, attachments), rendered)),
    linkedRecords: Array.isNonEmptyReadonlyArray(rendered.linked)
      ? {
          linkedRecords: Array.map(rendered.linked, (record) => ({
            ...record,
            text: safeText(record.text),
          })),
        }
      : {},
  };
};

interface PostEntryOptions {
  readonly attachments: ReadonlyArray<MemoryAttachment>;
  readonly links: ReadonlyArray<MemoryLinkedRecord>;
  readonly post: EntryPost;
}

interface ReplyEntryOptions {
  readonly attachments: ReadonlyArray<MemoryAttachment>;
  readonly event: PostReplyEvent;
  readonly links: ReadonlyArray<MemoryLinkedRecord>;
  readonly postId: string;
}

export const postEntry = Effect.fn("memory.postSource.postEntry")(function* ({
  attachments,
  links,
  post,
}: PostEntryOptions) {
  const title = yield* convertToMarkdown("title", post.title);
  const content = yield* attributeQuotes({ content: post.content, postId: post.id });
  const body = yield* convertToMarkdown("posts", content);
  const { linkedRecords, text } = withSharedContext({
    attachments,
    body: attributedBody(post.author, `${title}\n\n${body}`),
    links,
  });
  const author = entryAuthor(post.author, post.authorId);

  return pipe(
    text,
    Option.liftPredicate((value) => value.length > 0),
    Option.map(
      (value): PostMemoryEntry => ({
        ...author,
        eventId: post.id,
        identity: {
          kind: "post",
          postId: post.id,
          authorMemberId: author.authorMemberId,
          ...linkedRecords,
        },
        observedOn: post.createdAt.toISOString(),
        sortPath: POST_ROOT_SORT_PATH,
        text: value,
      }),
    ),
  );
});

export const replyEntry = Effect.fn("memory.postSource.replyEntry")(function* (
  options: ReplyEntryOptions,
) {
  const { reply } = options.event;

  if (reply === null || reply.author.kind === "agent") return Option.none<PostMemoryEntry>();

  const content = yield* attributeQuotes({ content: reply.content, postId: options.postId });
  const body = yield* convertToMarkdown("comments", content);
  const author = entryAuthor(reply.author, reply.authorId);
  const { linkedRecords, text } = withSharedContext({
    attachments: options.attachments,
    body: attributedBody(reply.author, body),
    links: options.links,
  });

  return pipe(
    text,
    Option.liftPredicate((value) => value.length > 0),
    Option.map(
      (value): PostMemoryEntry => ({
        ...author,
        eventId: options.event.id,
        identity: {
          kind: "reply",
          postId: options.postId,
          replyId: reply.id,
          authorMemberId: author.authorMemberId,
          ...linkedRecords,
        },
        observedOn: reply.createdAt.toISOString(),
        sortPath: options.event.sortPath,
        text: value,
      }),
    ),
  );
});
