import type { ActorIdentityRow } from "@reintersect/database";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { ViewVisibility } from "./viewVisibility";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Predicate, pipe } from "effect";
import { DbError } from "#errors/index";
import { collectDocumentNodes, isRecord } from "#public/documentTraversal";
import { opensInChat, VIEW_CHAT_PLACE_SELECT } from "./viewChat";
import { visibleCommentWhere, visiblePostsWhere } from "./viewVisibility";

const FILE_NODE_TYPES: ReadonlyArray<unknown> = ["image", "file", "video"];

export const referencedFileIds = (document: unknown) =>
  Array.dedupe(
    Array.filterMap(collectDocumentNodes(document), ({ node }) =>
      Option.liftPredicate(node.attrs, isRecord).pipe(
        Option.filter(() => Array.contains(FILE_NODE_TYPES, node.type)),
        Option.map((attrs) => attrs.id),
        Option.filter(Predicate.isString),
      ),
    ),
  );

export const VIEW_FILE_INCLUDE = {
  member: { select: { organizationId: true } },
  videoAsset: {
    select: {
      status: true,
      playbackId: true,
      staticRenditionStatus: true,
      durationMs: true,
      aspectRatio: true,
    },
  },
} satisfies Prisma.FileUploadInclude;

export type ViewFileRow = Prisma.FileUploadGetPayload<{ include: typeof VIEW_FILE_INCLUDE }>;

export interface ViewFileLocation {
  readonly postId: string | null;
  readonly replyId: string | null;
  readonly streamed?: boolean;
  readonly author: ActorIdentityRow;
}

export interface VisibleViewFile {
  readonly file: ViewFileRow;
  readonly location: ViewFileLocation;
}

const filesFailure = () => new DbError({ message: "Failed to load the shared files" });

const locationKey = (location: string, id: string) => `${location}:${id}`;

export interface LoadVisibleFilesOptions {
  readonly visibility: ViewVisibility;
  readonly orgId: string;
  readonly fileIds: ReadonlyArray<string>;
}

interface LocatedContent {
  readonly location: ViewFileLocation;
  readonly referenced: ReadonlyArray<string>;
}

export const loadVisibleFiles = Effect.fn("connect.view.visibleFiles")(function* ({
  visibility,
  orgId,
  fileIds,
}: LoadVisibleFilesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(fileIds)) return HashMap.empty<string, VisibleViewFile>();

  const files = yield* db.fileUpload
    .findMany({
      where: {
        id: { in: Array.dedupe(fileIds) },
        status: "Uploaded",
        member: { organizationId: orgId },
        uploadLocation: { in: ["Post", "Comment"] },
      },
      include: VIEW_FILE_INCLUDE,
    })
    .pipe(Effect.mapError(filesFailure));
  const locationIds = (location: "Post" | "Comment") =>
    Array.dedupe(
      Array.filterMap(files, (file) =>
        Option.filter(Option.fromNullable(file.locationId), () => file.uploadLocation === location),
      ),
    );

  const [posts, replies] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findMany({
        where: { id: { in: locationIds("Post") }, ...visiblePostsWhere(visibility) },
        select: { id: true, content: true, author: { select: ACTOR_IDENTITY_SELECT } },
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { id: { in: locationIds("Comment") }, ...visibleCommentWhere(visibility) },
        select: {
          id: true,
          postId: true,
          content: true,
          author: { select: ACTOR_IDENTITY_SELECT },
          ...VIEW_CHAT_PLACE_SELECT,
        },
      }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(filesFailure));
  const locations = HashMap.fromIterable<string, LocatedContent>([
    ...Array.map(
      posts,
      ({ id, content, author }) =>
        [
          locationKey("Post", id),
          {
            location: { postId: id, replyId: null, author },
            referenced: referencedFileIds(content),
          },
        ] as const,
    ),
    ...Array.map(
      replies,
      ({ id, postId, content, author, ...place }) =>
        [
          locationKey("Comment", id),
          {
            location: { postId, replyId: id, streamed: opensInChat(place), author },
            referenced: referencedFileIds(content),
          },
        ] as const,
    ),
  ]);

  return HashMap.fromIterable<string, VisibleViewFile>(
    Array.filterMap(files, (file) =>
      pipe(
        Option.all({
          location: Option.fromNullable(file.uploadLocation),
          id: Option.fromNullable(file.locationId),
        }),
        Option.flatMap(({ location, id }) => HashMap.get(locations, locationKey(location, id))),
        Option.filter(({ referenced }) => Array.contains(referenced, file.id)),
        Option.map(({ location }) => [file.id, { file, location }] as const),
      ),
    ),
  );
});
