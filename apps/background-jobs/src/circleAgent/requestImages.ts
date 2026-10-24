import type { JSONContent } from "@tiptap/core";
import type { Audience } from "#ai/tools/audience";
import { CurrentUser } from "@reintersect/effect/services";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, pipe, Schema } from "effect";
import { ToolAudience } from "#ai/tools/audience";
import { loadModelImages } from "#assets/modelImages";
import { loadVideoKeyframeImages } from "#assets/videoFrameImages";

export const TURN_IMAGE_BUDGET = 6;

export const REQUEST_VIDEO_KEYFRAMES = 2;

const nodeAssetIds = (content: JSONContent, type: "image" | "video") =>
  pipe(
    getMatchingNodes(content, type),
    Array.filterMap((node) =>
      Schema.decodeUnknownOption(Schema.NonEmptyTrimmedString)(node.attrs?.id),
    ),
    Array.dedupe,
  );

export const imageAssetIds = (content: JSONContent) => nodeAssetIds(content, "image");

export const videoAssetIds = (content: JSONContent) => nodeAssetIds(content, "video");

interface LoadedImage {
  readonly assetId: string;
  readonly bytes: Uint8Array;
  readonly mediaType: string;
}

const turnImage = ({ assetId, bytes, mediaType }: LoadedImage) => ({
  assetId,
  image: bytes,
  mediaType,
});

interface RequestImageMember {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

interface LoadRequestImagesOptions {
  readonly content: JSONContent;
  readonly threadImageIds?: ReadonlyArray<string>;
  readonly windowImageIds?: ReadonlyArray<string>;
  readonly audience: Audience;
  readonly member: RequestImageMember;
  readonly acceptsImages: boolean;
}

export const loadRequestImages = Effect.fn("circleAgent.requestImages")(function* ({
  content,
  threadImageIds = [],
  windowImageIds = [],
  audience,
  member,
  acceptsImages,
}: LoadRequestImagesOptions) {
  const requestIds = acceptsImages ? imageAssetIds(content) : [];
  const videoIds = acceptsImages ? videoAssetIds(content) : [];
  const earlierIds = acceptsImages
    ? Array.difference(
        Array.dedupe([...Array.reverse(threadImageIds), ...Array.reverse(windowImageIds)]),
        requestIds,
      )
    : [];
  const asRequester = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(ToolAudience, audience),
      Effect.provideService(CurrentUser, member),
    );

  const [requestImages, keyframes] = yield* asRequester(
    Effect.all(
      [
        loadModelImages({ assetIds: requestIds, limit: TURN_IMAGE_BUDGET }),
        loadVideoKeyframeImages({
          assetIds: videoIds,
          perVideo: REQUEST_VIDEO_KEYFRAMES,
          limit: TURN_IMAGE_BUDGET,
        }),
      ],
      { concurrency: "unbounded" },
    ),
  );
  const fromRequest = Array.take(
    [...Array.map(requestImages, turnImage), ...Array.map(keyframes, turnImage)],
    TURN_IMAGE_BUDGET,
  );
  const earlier = yield* asRequester(
    loadModelImages({ assetIds: earlierIds, limit: TURN_IMAGE_BUDGET - fromRequest.length }),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_image_candidates": requestIds.length + earlierIds.length,
    "circle_agent.turn_video_candidates": videoIds.length,
    "circle_agent.turn_video_frames": keyframes.length,
    "circle_agent.turn_images": fromRequest.length + earlier.length,
  });

  return [...fromRequest, ...Array.map(earlier, turnImage)];
});
