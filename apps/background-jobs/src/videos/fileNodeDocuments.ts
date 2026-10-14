import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { VideoFileUpload } from "./fileNodeRewrite";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option } from "effect";

export const CONVERTIBLE_LOCATIONS = ["Post", "PostDraft", "Comment", "Message"] as const;

export type ConvertibleLocation = (typeof CONVERTIBLE_LOCATIONS)[number];

export interface LocatedUpload extends VideoFileUpload {
  readonly location: ConvertibleLocation;
  readonly locationId: string;
}

export interface LocatedDocument {
  readonly content: JSONContent;
  readonly contentType: TiptapContentType;
  readonly postId: Option.Option<string>;
  readonly updatedAt: Date;
}

interface DocumentRow {
  readonly content: JSONContent;
  readonly updatedAt: Date;
  readonly postId?: string | null;
}

const locatedAs = (contentType: TiptapContentType) => (row: DocumentRow | null) =>
  Option.map(
    Option.fromNullable(row),
    ({ content, updatedAt, postId }): LocatedDocument => ({
      content,
      contentType,
      postId: Option.fromNullable(postId),
      updatedAt,
    }),
  );

export const loadLocatedDocument = Effect.fn("videos.fileNodes.loadDocument")(function* ({
  location,
  locationId,
}: LocatedUpload) {
  const db = yield* PrismaService;

  const where = { id: locationId };
  const select = { content: true, updatedAt: true } as const;

  return yield* Match.value(location).pipe(
    Match.when("Post", () =>
      db.teamMessageBoardPost
        .findUnique({ where, select: { ...select, id: true } })
        .pipe(
          Effect.map((row) => locatedAs("posts")(row === null ? null : { ...row, postId: row.id })),
        ),
    ),
    Match.when("Comment", () =>
      db.teamMessageBoardPostComment
        .findUnique({ where, select: { ...select, postId: true } })
        .pipe(Effect.map(locatedAs("comments"))),
    ),
    Match.when("PostDraft", () =>
      db.postDraft.findUnique({ where, select }).pipe(Effect.map(locatedAs("posts"))),
    ),
    Match.when("Message", () =>
      db.memberChatMessage.findUnique({ where, select }).pipe(Effect.map(locatedAs("messages"))),
    ),
    Match.exhaustive,
  );
});

export interface SaveLocatedDocumentOptions {
  readonly document: LocatedDocument;
  readonly upload: LocatedUpload;
}

export const saveLocatedDocument = Effect.fn("videos.fileNodes.saveDocument")(function* ({
  document: { content, updatedAt },
  upload: { location, locationId },
}: SaveLocatedDocumentOptions) {
  const db = yield* PrismaService;

  const update = { where: { id: locationId }, data: { content, updatedAt }, select: { id: true } };

  yield* Match.value(location).pipe(
    Match.when("Post", () => db.teamMessageBoardPost.update(update)),
    Match.when("Comment", () => db.teamMessageBoardPostComment.update(update)),
    Match.when("PostDraft", () => db.postDraft.update(update)),
    Match.when("Message", () => db.memberChatMessage.update(update)),
    Match.exhaustive,
  );
});
