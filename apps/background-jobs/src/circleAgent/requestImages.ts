import type { JSONContent } from "@tiptap/core";
import type { CircleAgentRequestImage } from "./contextTypes";
import type { CircleAudience } from "./toolkitTypes";
import { isRasterImageMimeType } from "@reintersect/effect/imageVariants";
import { CurrentUser } from "@reintersect/effect/services";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { ToolAudience } from "#ai/tools/audience";
import { loadAccessibleAsset } from "#assets/accessibleAsset";
import { readModelInputImage } from "#assets/modelInputImage";

export const CIRCLE_AGENT_REQUEST_IMAGE_LIMIT = 4;

export const requestImageIds = (content: JSONContent) =>
  pipe(
    getMatchingNodes(content, "image"),
    Array.filterMap((node) =>
      Schema.decodeUnknownOption(Schema.NonEmptyTrimmedString)(node.attrs?.id),
    ),
    Array.dedupe,
    Array.take(CIRCLE_AGENT_REQUEST_IMAGE_LIMIT),
  );

interface RequestImageMember {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

interface LoadRequestImagesOptions {
  readonly content: JSONContent;
  readonly audience: CircleAudience;
  readonly member: RequestImageMember;
  readonly acceptsImages: boolean;
}

const loadRequestImage = Effect.fn("circleAgent.requestImage")(function* (assetId: string) {
  const asset = yield* loadAccessibleAsset(assetId);

  if (!isRasterImageMimeType(asset.mimeType)) return Option.none<CircleAgentRequestImage>();

  const { bytes, mediaType } = yield* readModelInputImage({
    orgId: asset.member.organizationId,
    file: asset,
  });

  return Option.some<CircleAgentRequestImage>({ assetId, image: bytes, mediaType });
});

export const loadRequestImages = Effect.fn("circleAgent.requestImages")(function* ({
  content,
  audience,
  member,
  acceptsImages,
}: LoadRequestImagesOptions) {
  const assetIds = acceptsImages ? requestImageIds(content) : [];
  const images = yield* Effect.forEach(
    assetIds,
    (assetId) => {
      const leftOut = (cause: unknown) =>
        Effect.logWarning("Left a request image out of the circle agent turn", {
          cause,
          assetId,
        }).pipe(Effect.as(Option.none<CircleAgentRequestImage>()));

      return loadRequestImage(assetId).pipe(
        Effect.catchTags({
          AssetNotFoundError: leftOut,
          ToolExecutionFailedError: leftOut,
          S3Error: leftOut,
        }),
        Effect.provideService(ToolAudience, audience),
        Effect.provideService(CurrentUser, member),
      );
    },
    { concurrency: "unbounded" },
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.request_images": assetIds.length,
    "circle_agent.request_images_loaded": Array.getSomes(images).length,
  });

  return Array.getSomes(images);
});
