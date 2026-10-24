import { PrismaService } from "@reintersect/database";
import {
  assertFileLocationAccess,
  CurrentUser,
  type FileLocationAccessPolicy,
} from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { Audience, type PairAudience, pairMessageWhere, ToolAudience } from "#ai/tools/audience";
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

export const loadAccessibleAsset = Effect.fn("ai.loadAccessibleAsset")(function* (assetId: string) {
  const audience = yield* ToolAudience;
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const notFound = () => {
    const guidance = `Asset ${assetId} was not found or is not accessible. Use an asset ID from a message marker or an attachments list.`;

    return new AssetNotFoundError({ assetId, guidance, message: guidance });
  };

  const policy = Audience.$match(audience, {
    Caller: (): FileLocationAccessPolicy => ({ kind: "member", memberId: currentUser.memberId }),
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

  const inPairConversation = yield* Audience.$match(audience, {
    Caller: () => Effect.succeed(false),
    Circle: () => Effect.succeed(false),
    Pair: (pair) => sentBetweenPair({ file: asset, pair }),
  });

  if (inPairConversation) return asset;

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
