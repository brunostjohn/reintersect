import type { ActorIdentityRow } from "@reintersect/database";
import type { ConnectViewResources } from "@reintersect/effect/schema";
import type { PublicLinkMedia } from "@reintersect/effect/types";
import type { JSONContent } from "@tiptap/core";
import type { ViewContext } from "#connect/viewContext";
import type { PublicFileRow, PublicMessageRow } from "./chatRows";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe, String } from "effect";
import { loadViewVideoResources, viewFileResources } from "#connect/viewFileResources";
import { collectViewNodes } from "#connect/viewNodes";
import { DbError } from "#errors/index";
import { uploadIds } from "./chatBody";
import { PUBLIC_FILE_INCLUDE } from "./chatRows";
import { publicLinkMedia } from "./viewMedia";

export interface OwnedFile {
  readonly file: PublicFileRow;
  readonly messageId: string | null;
  readonly author: ActorIdentityRow;
}

export const messageFiles = (row: PublicMessageRow) =>
  Array.filterMap(uploadIds(row.content), (id) =>
    Option.map(
      Array.findFirst(row.attachments, (file) => file.id === id),
      (file): OwnedFile => ({ file, messageId: row.id, author: row.author }),
    ),
  );

export interface OpeningFilesOptions {
  readonly postId: string;
  readonly organizationId: string;
  readonly content: JSONContent;
  readonly author: ActorIdentityRow;
}

export const loadOpeningFiles = Effect.fn("publicLinks.snapshot.openingFiles")(function* ({
  postId,
  organizationId,
  content,
  author,
}: OpeningFilesOptions) {
  const db = yield* PrismaService;

  const referenced = uploadIds(content);

  if (!Array.isNonEmptyReadonlyArray(referenced)) return [];

  const files = yield* db.fileUpload
    .findMany({
      where: {
        id: { in: referenced },
        status: "Uploaded",
        member: { organizationId },
        uploadLocation: "Post",
        locationId: postId,
      },
      include: PUBLIC_FILE_INCLUDE,
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared files" })));

  return Array.filterMap(referenced, (id) =>
    Option.map(
      Array.findFirst(files, (file) => file.id === id),
      (file): OwnedFile => ({ file, messageId: null, author }),
    ),
  );
});

const isVideo = ({ file }: OwnedFile) => String.startsWith("video/")(file.mimeType);

export const videoFileIds = (owned: ReadonlyArray<OwnedFile>) =>
  Array.map(Array.filter(owned, isVideo), ({ file }) => file.id);

export interface ChatFileResourcesOptions {
  readonly context: ViewContext;
  readonly owned: ReadonlyArray<OwnedFile>;
  readonly documents: ReadonlyArray<JSONContent>;
  readonly postId: Option.Option<string>;
}

export const loadChatFileResources = Effect.fn("publicLinks.snapshot.chatFileResources")(
  function* ({ context, owned, documents, postId }: ChatFileResourcesOptions) {
    const videos = yield* loadViewVideoResources({
      context,
      videos: Array.map(Array.filter(owned, isVideo), ({ file, messageId, author }) => ({
        file,
        location: { postId: Option.getOrNull(postId), replyId: messageId, author },
      })),
    });

    return {
      files: viewFileResources({
        context,
        files: Array.map(owned, ({ file }) => file),
        previews: collectViewNodes(documents).filePreviews,
      }),
      videos,
    } satisfies Pick<ConnectViewResources, "files" | "videos">;
  },
);

export const chatLinkMedia = (resources: ConnectViewResources, owned: ReadonlyArray<OwnedFile>) => {
  const messageIds = HashMap.fromIterable(
    Array.filterMap(owned, ({ file, messageId }) =>
      Option.map(Option.fromNullable(messageId), (id) => [file.id, id] as const),
    ),
  );

  return Array.map(
    publicLinkMedia([resources]),
    (entry): PublicLinkMedia =>
      pipe(
        HashMap.get(messageIds, entry.fileId),
        Option.match({
          onNone: () => entry,
          onSome: (messageId) => ({ ...entry, messageId }),
        }),
      ),
  );
};
