import { PrismaService } from "@reintersect/database";
import {
  assertFileLocationAccess,
  CurrentUser,
  type FileLocationAccessPolicy,
} from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, Schema } from "effect";
import {
  Audience,
  type ChatReaderSet,
  ChatReaders,
  type PairAudience,
  pairMessageWhere,
  ToolAudience,
} from "#ai/tools/audience";
import { agentChatsEveryReaderReads } from "#ai/tools/chatReaders";
import { withSafeToolFailure } from "#ai/tools/lib";

export const ASSET_ID_DESCRIPTION =
  "Exact asset ID from a tag's assetId or attachmentId, an asset:ID marker, or an attachments list.";

export class AssetNotFoundError extends Schema.TaggedError<AssetNotFoundError>()(
  "AssetNotFoundError",
  { assetId: Schema.String, guidance: Schema.String, message: Schema.String },
) {}

interface PairMessageFileOptions {
  readonly file: { readonly uploadLocation: string | null; readonly locationId: string | null };
  readonly pair: PairAudience;
}

const sentBetweenPair = Effect.fn("ai.loadAccessibleAsset.sentBetweenPair")(function* ({
  file,
  pair,
}: PairMessageFileOptions) {
  const db = yield* PrismaService;

  if (file.uploadLocation !== "Message" || file.locationId === null) return false;

  const message = yield* withSafeToolFailure(
    db.memberChatMessage.findFirst({
      where: { id: file.locationId, ...pairMessageWhere(pair) },
      select: { id: true },
    }),
  );

  return message !== null;
});

interface ChatAttachmentOptions {
  readonly chat: ChatReaderSet;
  readonly file: { readonly id: string; readonly uploadLocation: string | null };
}

const attachedInEveryReaderChat = Effect.fn("ai.loadAccessibleAsset.attachedInEveryReaderChat")(
  function* ({ chat, file }: ChatAttachmentOptions) {
    const db = yield* PrismaService;

    if (file.uploadLocation !== null) return false;

    const attachment = yield* withSafeToolFailure(
      db.memberAgentConversationAttachment.findUnique({
        where: { fileUploadId: file.id },
        select: {
          userMessage: { select: { conversationId: true } },
          assistantMessage: { select: { conversationId: true } },
        },
      }),
    );
    const conversationIds = Array.getSomes([
      Option.fromNullable(attachment?.userMessage?.conversationId),
      Option.fromNullable(attachment?.assistantMessage?.conversationId),
    ]);
    const covered = yield* withSafeToolFailure(
      agentChatsEveryReaderReads({ chat, conversationIds }),
    );

    return HashSet.size(covered) > 0;
  },
);

export const loadAccessibleAsset = Effect.fn("ai.loadAccessibleAsset")(function* (assetId: string) {
  const audience = yield* ToolAudience;
  const readers = yield* ChatReaders;
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const notFound = () => {
    const guidance = `Asset ${assetId} was not found or is not accessible. Use an asset ID from a message marker or an attachments list.`;

    return new AssetNotFoundError({ assetId, guidance, message: guidance });
  };

  const policy = Audience.$match(audience, {
    Caller: () =>
      Option.match(readers, {
        onNone: (): FileLocationAccessPolicy => ({
          kind: "member",
          memberId: currentUser.memberId,
        }),
        onSome: ({ circleIds }): FileLocationAccessPolicy => ({ kind: "circles", circleIds }),
      }),
    Circle: ({ allowedCircleIds }): FileLocationAccessPolicy => ({
      kind: "circles",
      circleIds: allowedCircleIds,
    }),
    Pair: ({ allowedCircleIds }): FileLocationAccessPolicy => ({
      kind: "circles",
      circleIds: allowedCircleIds,
    }),
  });

  const asset = yield* withSafeToolFailure(
    db.fileUpload.findUnique({
      where: { id: assetId, status: "Uploaded" },
      select: {
        id: true,
        fileName: true,
        memberId: true,
        mimeType: true,
        fileSize: true,
        width: true,
        transformStatus: true,
        transformRevision: true,
        bucket: true,
        objectUrl: true,
        uploadLocation: true,
        locationId: true,
        agentConversationId: true,
        agentConversationAttachment: { select: { id: true } },
        member: { select: { organizationId: true } },
        videoAsset: {
          select: {
            status: true,
            playbackId: true,
            durationMs: true,
            transcriptStatus: true,
            staticRenditionStatus: true,
          },
        },
      },
    }),
  ).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () => Effect.fail(notFound())),
  );

  yield* Effect.annotateCurrentSpan({
    "file.id": asset.id,
    "file.upload_location": asset.uploadLocation ?? "unassociated",
  });

  const sharedWithAudience = yield* Audience.$match(audience, {
    Caller: () =>
      Option.match(readers, {
        onNone: () => Effect.succeed(false),
        onSome: (chat) => attachedInEveryReaderChat({ chat, file: asset }),
      }),
    Circle: () => Effect.succeed(false),
    Pair: (pair) => sentBetweenPair({ file: asset, pair }),
  });

  if (sharedWithAudience) return asset;

  yield* assertFileLocationAccess({ file: asset, policy }).pipe(
    Effect.catchTags({
      NotFoundError: () => Effect.fail(notFound()),
      NotAllowedError: () => Effect.fail(notFound()),
      GenericError: (error) => withSafeToolFailure(Effect.fail(error)),
    }),
  );

  return asset;
});

export type AccessibleAsset = Effect.Effect.Success<ReturnType<typeof loadAccessibleAsset>>;
