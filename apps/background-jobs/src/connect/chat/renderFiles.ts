import type { Prisma, UploadLocation } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type { ChatFileResource, ChatScopeContext } from "#connect/chat/types";
import type { Outgoing } from "#connect/slack/render";
import { PrismaService } from "@reintersect/database";
import { downloadWidth } from "@reintersect/effect/imageVariants";
import { videoMomentSearch } from "@reintersect/effect/schema";
import {
  backendUrl,
  viewAssetDownloadPath,
  viewAssetPath,
  viewAssetVariantPath,
} from "@reintersect/effect/utils";
import {
  Array,
  Effect,
  HashMap,
  HashSet,
  Match,
  Option,
  Predicate,
  pipe,
  Record,
  String,
} from "effect";
import { documentNodes } from "#connect/chat/renderReferences";
import { withUrlSearch } from "#connect/messages/links";
import { loadViewerSharedIds } from "#connect/messages/viewable";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const MEDIA_NODE_TYPES: ReadonlyArray<unknown> = ["image", "file", "video"];

const INLINE_IMAGE_MIME_TYPES: ReadonlyArray<string> = ["image/png", "image/jpeg", "image/gif"];

const FILE_SELECT = {
  id: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
  width: true,
  imageAnimated: true,
  transformStatus: true,
  uploadLocation: true,
  locationId: true,
  videoAsset: { select: { durationMs: true } },
} satisfies Prisma.FileUploadSelect;

type ChatFileRow = Prisma.FileUploadGetPayload<{ select: typeof FILE_SELECT }>;

const stringAttr = (attrs: JSONContent["attrs"], name: string) =>
  Option.filter(Option.fromNullable(attrs?.[name]), Predicate.isString);

const UPLOAD_LOCATIONS = {
  post: "Post",
  reply: "Comment",
  message: "Comment",
} as const satisfies Record<Outgoing["kind"], UploadLocation>;

const referencedMediaIds = (documents: ReadonlyArray<JSONContent>) =>
  Array.dedupe(
    Array.filterMap(Array.flatMap(documents, documentNodes), ({ type, attrs }) =>
      Match.value(type).pipe(
        Match.when("videoMoment", () => stringAttr(attrs, "assetId")),
        Match.when(
          (nodeType) => Array.contains(MEDIA_NODE_TYPES, nodeType),
          () => stringAttr(attrs, "id"),
        ),
        Match.orElse(() => Option.none()),
      ),
    ),
  );

interface FileResourceOptions {
  readonly base: string;
  readonly origin: string;
  readonly row: ChatFileRow;
  readonly viewUrl: string;
  readonly cardUrl: (url: string) => string;
}

const jpegRung = ({ base, origin, row }: Pick<FileResourceOptions, "base" | "origin" | "row">) =>
  pipe(
    Option.fromNullable(row.width),
    Option.filter(() => row.transformStatus === "Completed" && row.imageAnimated !== true),
    Option.map((width) =>
      new URL(
        viewAssetVariantPath({ base, width: downloadWidth(width), format: "jpeg" }),
        origin,
      ).toString(),
    ),
  );

const fileResource = ({ base, origin, row, viewUrl, cardUrl }: FileResourceOptions) => {
  const absolute = (path: string) => new URL(path, origin).toString();
  const shared = {
    name: row.fileName,
    mimeType: row.mimeType,
    size: row.fileSize,
    viewerUrl: viewUrl,
  };

  return Match.value(row.mimeType).pipe(
    Match.withReturnType<Option.Option<ChatFileResource>>(),
    Match.when(String.startsWith("image/"), () =>
      Option.map(
        Option.orElse(jpegRung({ base, origin, row }), () =>
          Option.liftPredicate(absolute(base), () =>
            Array.contains(INLINE_IMAGE_MIME_TYPES, row.mimeType),
          ),
        ),
        (url): ChatFileResource => ({
          ...shared,
          kind: "image",
          url,
          posterUrl: null,
          durationMs: null,
        }),
      ),
    ),
    Match.when(String.startsWith("video/"), () =>
      Option.some<ChatFileResource>({
        ...shared,
        kind: "video",
        url: cardUrl(
          withUrlSearch(viewUrl, videoMomentSearch({ fileUploadId: row.id, timeMs: 0 })),
        ),
        posterUrl: Option.getOrNull(jpegRung({ base, origin, row })),
        durationMs: row.videoAsset?.durationMs ?? null,
      }),
    ),
    Match.orElse(() =>
      Option.some<ChatFileResource>({
        ...shared,
        kind: "file",
        url: absolute(viewAssetDownloadPath(base)),
        posterUrl: null,
        durationMs: null,
      }),
    ),
  );
};

const locationKey = (location: UploadLocation, id: string) => `${location}:${id}`;

const rowLocation = ({ uploadLocation, locationId }: ChatFileRow) =>
  Option.map(
    Option.all({
      location: Option.fromNullable(uploadLocation),
      id: Option.fromNullable(locationId),
    }),
    ({ location, id }) => locationKey(location, id),
  );

interface SharedLocationsOptions {
  readonly context: ChatScopeContext;
  readonly rows: ReadonlyArray<ChatFileRow>;
}

const sharedLocationMedia = Effect.fn("connect.chat.sharedFileLocations")(function* ({
  context,
  rows,
}: SharedLocationsOptions) {
  const db = yield* PrismaService;

  const shared = yield* loadViewerSharedIds({
    context,
    ids: Array.dedupe(Array.filterMap(rows, ({ locationId }) => Option.fromNullable(locationId))),
  });
  const ids = HashSet.toValues(shared);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, ReadonlyArray<string>>();

  const [posts, replies] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findMany({
        where: { id: { in: [...ids] } },
        select: { id: true, content: true },
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { id: { in: [...ids] }, ...PUBLISHED_COMMENT },
        select: { id: true, content: true },
      }),
    ],
    { concurrency: 2 },
  );

  return HashMap.fromIterable([
    ...Array.map(
      posts,
      ({ id, content }) => [locationKey("Post", id), referencedMediaIds([content])] as const,
    ),
    ...Array.map(
      replies,
      ({ id, content }) => [locationKey("Comment", id), referencedMediaIds([content])] as const,
    ),
  ]);
});

export interface FileResourcesOptions {
  readonly context: ChatScopeContext;
  readonly outgoing: Pick<Outgoing, "kind" | "originRowId">;
  readonly documents: ReadonlyArray<JSONContent>;
  readonly viewUrl: string;
  readonly cardUrl: (url: string) => string;
}

export const loadFileResources = Effect.fn("connect.chat.fileResources")(function* ({
  context,
  outgoing,
  documents,
  viewUrl,
  cardUrl,
}: FileResourcesOptions) {
  const db = yield* PrismaService;

  const { connection, sourcePeer } = context;
  const ids = referencedMediaIds(documents);
  const orgId = sourcePeer.organizationId;

  if (
    sourcePeer.id !== connection.hostPeerId ||
    orgId === null ||
    !Array.isNonEmptyReadonlyArray(ids)
  ) {
    return Record.empty<string, ChatFileResource>();
  }

  const rows = yield* db.fileUpload.findMany({
    where: {
      id: { in: [...ids] },
      status: "Uploaded",
      member: { organizationId: orgId },
      uploadLocation: { in: ["Post", "Comment"] },
    },
    select: FILE_SELECT,
  });
  const ownLocation = locationKey(UPLOAD_LOCATIONS[outgoing.kind], outgoing.originRowId);
  const [elsewhere, own] = Array.partition(rows, (row) =>
    Option.contains(rowLocation(row), ownLocation),
  );
  const sharedMedia = yield* sharedLocationMedia({ context, rows: elsewhere });
  const visible = [
    ...own,
    ...Array.filter(elsewhere, (row) =>
      pipe(
        rowLocation(row),
        Option.flatMap((key) => HashMap.get(sharedMedia, key)),
        Option.exists(Array.contains(row.id)),
      ),
    ),
  ];

  return Record.fromEntries(
    Array.filterMap(visible, (row) =>
      Option.map(
        fileResource({
          base: viewAssetPath({
            connectionId: connection.id,
            linkNonce: connection.linkNonce,
            fileId: row.id,
          }),
          origin: backendUrl,
          row,
          viewUrl,
          cardUrl,
        }),
        (resource) => [row.id, resource] as const,
      ),
    ),
  );
});
