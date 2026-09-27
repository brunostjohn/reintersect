import { PrismaService } from "@reintersect/database";
import { CurrentUser, hasAccessToFile } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";

export const ASSET_ID_DESCRIPTION =
  "Exact asset ID from an asset:ID marker in a message or from an attachments list.";

export class AssetNotFoundError extends Schema.TaggedError<AssetNotFoundError>()(
  "AssetNotFoundError",
  { assetId: Schema.String, guidance: Schema.String, message: Schema.String },
) {}

export const loadAccessibleAsset = Effect.fn("ai.loadAccessibleAsset")(function* (assetId: string) {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const notFound = () => {
    const guidance = `Asset ${assetId} was not found or is not accessible. Use an asset ID from a message marker or an attachments list.`;

    return new AssetNotFoundError({ assetId, guidance, message: guidance });
  };

  yield* hasAccessToFile({ fileId: assetId, memberId: currentUser.memberId }).pipe(
    Effect.catchTags({
      NotFoundError: () => Effect.fail(notFound()),
      NotAllowedError: () => Effect.fail(notFound()),
      GenericError: (error) => withSafeToolFailure(Effect.fail(error)),
    }),
  );

  return yield* withSafeToolFailure(
    db.fileUpload.findUnique({
      where: { id: assetId, status: "Uploaded" },
      select: {
        id: true,
        fileName: true,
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
});

export type AccessibleAsset = Effect.Effect.Success<ReturnType<typeof loadAccessibleAsset>>;
