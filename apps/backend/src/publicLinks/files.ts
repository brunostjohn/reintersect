import type { FileUpload } from "@reintersect/database";
import type { ContentDispositionType } from "@reintersect/effect/services";
import type { VariantSelector } from "#utils/assetVariants";
import type { LiveLink } from "./liveness";
import { HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { StoredStoryPayloadSchema } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { NotFoundError, PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { inlineResponseContentType, S3Service } from "@reintersect/effect/services";
import { type PublicLinkMedia, PublicLinkMediaSchema } from "@reintersect/effect/types";
import { Array, Duration, Effect, HashMap, Match, Option, Record, Schema } from "effect";
import { viewAssetQuery } from "#connect/viewAsset";
import { loadVisibleFiles } from "#connect/viewFiles";
import { DbError } from "#errors/index";
import { uploadIds } from "#publicLinks/snapshot/chatBody";
import { VISIBLE_MESSAGE_WHERE } from "#publicLinks/snapshot/chatRows";
import { publicViewVisibility } from "#publicLinks/snapshot/viewContext";
import { honourStoryDeletes } from "#publicLinks/storyLiveRefs";
import { imageRouteSource, missingRenderedImage } from "#routes/assetFile";
import { requestedVariantSelector, resolveAttachmentVariant } from "#utils/assetVariants";
import { requireCurrentSnapshot, resolveLiveLink } from "./liveness";
import { fileOwnerWhere, storyFileOwners } from "./storyFileOwners";
import { cachedStoryFileOwners } from "./storyFilesCache";

const PUBLIC_LINK_FILE_URL_EXPIRY = Duration.hours(1);

const PUBLIC_LINK_FILE_CACHE_CONTROL = `private, max-age=${Duration.toSeconds(
  Duration.subtract(PUBLIC_LINK_FILE_URL_EXPIRY, Duration.minutes(10)),
)}`;

const PENDING_FILE_CACHE_CONTROL = "private, no-store";

const fileNotFound = () => new NotFoundError({ message: "Asset not found" });

interface RedirectOptions {
  readonly url: string;
  readonly pending: boolean;
}

const redirectTo = ({ url, pending }: RedirectOptions) =>
  HttpServerResponse.redirect(url, {
    status: 302,
    headers: {
      "Cache-Control": pending ? PENDING_FILE_CACHE_CONTROL : PUBLIC_LINK_FILE_CACHE_CONTROL,
    },
  });

interface PresignPublicObjectOptions {
  readonly key: string;
  readonly bucket: string;
  readonly fileName?: string;
  readonly disposition?: ContentDispositionType;
  readonly responseContentType?: string;
}

const presignPublicObject = Effect.fn("publicLinks.presignObject")(function* ({
  key,
  bucket,
  ...response
}: PresignPublicObjectOptions) {
  const { agentAttachmentsBucket, getAgentAttachment, getFile } = yield* S3Service;

  const expiresIn = Duration.toSeconds(PUBLIC_LINK_FILE_URL_EXPIRY);

  yield* Effect.annotateCurrentSpan("asset.bucket", bucket);

  return yield* Match.value(bucket).pipe(
    Match.whenOr("apollo", "aphrodite", (cdn) =>
      getFile({
        key,
        cdn,
        expireIn: expiresIn,
        cacheControl: PUBLIC_LINK_FILE_CACHE_CONTROL,
        ...response,
      }),
    ),
    Match.when(agentAttachmentsBucket, () => getAgentAttachment(key, { expiresIn, ...response })),
    Match.orElse(() => Effect.fail(fileNotFound())),
  );
});

const inlineOriginal = (file: FileUpload) => ({
  fileName: file.fileName,
  disposition: "inline" as const,
  responseContentType: inlineResponseContentType(file.mimeType),
});

interface VariantResponseOptions {
  readonly file: FileUpload;
  readonly orgId: string;
  readonly selector: VariantSelector;
}

const variantResponse = Effect.fn("publicLinks.fileVariant")(function* ({
  file,
  orgId,
  selector,
}: VariantResponseOptions) {
  const source = imageRouteSource(file);

  if (source === "unsupported") return yield* fileNotFound();

  const resolved = yield* resolveAttachmentVariant({
    fileUpload: file,
    orgId,
    selector: Option.some(selector),
  });

  if (source === "rendered" && resolved.original) return yield* missingRenderedImage;

  const url = yield* presignPublicObject({
    key: resolved.key,
    bucket: resolved.bucket,
    ...(resolved.original ? inlineOriginal(file) : {}),
  });

  return redirectTo({ url, pending: resolved.pending });
});

interface LiveFileOptions {
  readonly link: LiveLink;
  readonly fileId: string;
  readonly entry: PublicLinkMedia;
}

const fileFailure = () => new DbError({ message: "Failed to load the shared file" });

const loadChatFile = Effect.fn("publicLinks.chatFile")(function* ({
  link,
  fileId,
}: LiveFileOptions) {
  const db = yield* PrismaService;

  const conversationId = yield* Option.fromNullable(link.agentConversation?.id);
  const file = yield* db.fileUpload
    .findFirst({
      where: {
        id: fileId,
        status: "Uploaded",
        member: { organizationId: link.organizationId },
        agentConversationAttachment: {
          OR: [{ userMessage: { conversationId } }, { assistantMessage: { conversationId } }],
        },
      },
    })
    .pipe(Effect.mapError(fileFailure));

  return yield* Option.fromNullable(file);
});

const loadPostFile = Effect.fn("publicLinks.postFile")(function* ({
  link,
  fileId,
}: LiveFileOptions) {
  const post = yield* Option.fromNullable(link.post);
  const visible = yield* loadVisibleFiles({
    visibility: publicViewVisibility({ teamId: post.teamId, postId: post.id }),
    orgId: link.organizationId,
    fileIds: [fileId],
  });

  return yield* Option.map(HashMap.get(visible, fileId), ({ file }) => file);
});

const loadMessageFile = Effect.fn("publicLinks.messageFile")(function* ({
  link,
  fileId,
  entry,
}: LiveFileOptions) {
  const db = yield* PrismaService;

  const messageId = yield* Option.fromNullable(entry.messageId);
  const teamId = yield* Option.fromNullable(link.teamId);

  const filedIn = link.kind === "chatConversation" ? { postId: link.post?.id ?? "" } : {};

  const file = yield* db.fileUpload
    .findFirst({
      where: {
        id: fileId,
        status: "Uploaded",
        member: { organizationId: link.organizationId },
        commentId: messageId,
        comment: { teamId, ...filedIn, ...VISIBLE_MESSAGE_WHERE },
      },
      include: { comment: { select: { content: true } } },
    })
    .pipe(Effect.mapError(fileFailure));

  return yield* Option.fromNullable(file).pipe(
    Option.filter(({ comment }) =>
      Option.exists(Option.fromNullable(comment), ({ content }) =>
        Array.contains(uploadIds(content), fileId),
      ),
    ),
  );
});

const loadOpeningFile = Effect.fn("publicLinks.openingFile")(function* ({
  link,
  fileId,
}: LiveFileOptions) {
  const db = yield* PrismaService;

  const post = yield* Option.fromNullable(link.post);

  const [file, opening] = yield* Effect.all(
    [
      db.fileUpload.findFirst({
        where: {
          id: fileId,
          status: "Uploaded",
          member: { organizationId: link.organizationId },
          uploadLocation: "Post",
          locationId: post.id,
        },
      }),
      db.teamMessageBoardPost.findUnique({ where: { id: post.id }, select: { content: true } }),
    ],
    { concurrency: 2 },
  ).pipe(Effect.mapError(fileFailure));

  return yield* Option.fromNullable(file).pipe(
    Option.filter(() =>
      Option.exists(Option.fromNullable(opening), ({ content }) =>
        Array.contains(uploadIds(content), fileId),
      ),
    ),
  );
});

const storyFileOwnersOf = Effect.fn("publicLinks.storyFileOwners")(function* (link: LiveLink) {
  const db = yield* PrismaService;

  const snapshot = yield* db.publicLinkSnapshot
    .findUnique({ where: { publicLinkId: link.id }, select: { payload: true } })
    .pipe(Effect.mapError(fileFailure));
  const stored = yield* Schema.decodeUnknown(StoredStoryPayloadSchema)(snapshot?.payload).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(fileNotFound())),
  );
  const shown = yield* honourStoryDeletes({
    payload: stored,
    organizationId: link.organizationId,
    story: link.story,
  });

  return storyFileOwners(shown);
});

const loadStoryFile = Effect.fn("publicLinks.storyFile")(function* ({
  link,
  fileId,
}: LiveFileOptions) {
  const db = yield* PrismaService;

  const owners = yield* cachedStoryFileOwners({
    publicLinkId: link.id,
    token: link.token,
    compute: storyFileOwnersOf(link),
  });
  const fileOwners = yield* Record.get(owners, fileId);
  const file = yield* db.fileUpload
    .findFirst({
      where: {
        id: fileId,
        status: "Uploaded",
        member: { organizationId: link.organizationId },
        OR: Array.map(fileOwners, fileOwnerWhere),
      },
    })
    .pipe(Effect.mapError(fileFailure));

  return yield* Option.fromNullable(file);
});

const loadConversationFile = (options: LiveFileOptions) =>
  options.entry.messageId === undefined ? loadOpeningFile(options) : loadMessageFile(options);

const loadLiveFile = Effect.fn("publicLinks.liveFile")(
  (options: LiveFileOptions) =>
    Match.value(options.link.kind).pipe(
      Match.when("agentChat", () => loadChatFile(options)),
      Match.whenOr("post", "decision", () => loadPostFile(options)),
      Match.when("passport", () => Effect.fail(fileNotFound())),
      Match.when("story", () => loadStoryFile(options)),
      Match.when("chatMessage", () => loadMessageFile(options)),
      Match.when("chatConversation", () => loadConversationFile(options)),
      Match.exhaustive,
    ),
  Effect.catchTag("NoSuchElementException", () => Effect.fail(fileNotFound())),
);

export interface ServePublicLinkFileOptions {
  readonly token: string;
  readonly fileId: string;
}

export const servePublicLinkFile = Effect.fn("publicLinks.file")(function* ({
  token,
  fileId,
}: ServePublicLinkFileOptions) {
  const db = yield* PrismaService;
  const request = yield* HttpServerRequest.HttpServerRequest;

  yield* Effect.annotateCurrentSpan("asset.id", fileId);

  const link = yield* resolveLiveLink(token);
  const snapshot = yield* db.publicLinkSnapshot
    .findUnique({ where: { publicLinkId: link.id }, select: { token: true, media: true } })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the public link snapshot" })),
      Effect.flatMap((row) => requireCurrentSnapshot({ token, snapshot: row })),
    );
  const media = yield* Schema.decodeUnknown(Schema.Array(PublicLinkMediaSchema))(
    snapshot.media,
  ).pipe(Effect.catchTag("ParseError", () => Effect.fail(new PublicLinkUnavailableError())));
  const entry = yield* Array.findFirst(media, (item) => item.fileId === fileId).pipe(
    Effect.orElseFail(fileNotFound),
  );
  const file = yield* loadLiveFile({ link, fileId, entry });
  const query = viewAssetQuery(request.url);
  const selector = yield* requestedVariantSelector(query);
  const poster = entry.kind === "videoPoster";

  if (!poster && new URLSearchParams(query).get("download") === "1") {
    const url = yield* presignPublicObject({
      key: file.objectUrl,
      bucket: file.bucket,
      fileName: file.fileName,
      disposition: "attachment",
    });

    return redirectTo({ url, pending: false });
  }

  return yield* Option.match(selector, {
    onSome: (requested) =>
      variantResponse({ file, orgId: link.organizationId, selector: requested }),
    onNone: () =>
      Effect.if(poster, {
        onTrue: () => Effect.fail(fileNotFound()),
        onFalse: () =>
          Effect.map(
            presignPublicObject({
              key: file.objectUrl,
              bucket: file.bucket,
              ...inlineOriginal(file),
            }),
            (url) => redirectTo({ url, pending: false }),
          ),
      }),
  });
});
