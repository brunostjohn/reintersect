import type { Zero } from "@reintersect/database/zero";
import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import { videoMomentPath } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Option } from "effect";
import { resolveCachedOrComplete } from "$lib/mentions/mentionLinks";

type MomentZero = Pick<Zero, "run">;

interface MomentTarget {
  postId: string;
  replyId: string | null;
  parentReplyId: string | null;
}

interface ResolveMomentHrefOptions {
  zero: MomentZero;
  moment: Pick<VideoMomentAttrs, "assetId" | "timeMs">;
}

const locateUpload = (zero: MomentZero, fileUploadId: string) =>
  resolveCachedOrComplete({
    read: (options) => zero.run(queries.videoAssets.byFileUploadId({ fileUploadId }), options),
    resolve: (asset) => asset?.fileUpload ?? undefined,
  });

const locateReply = (zero: MomentZero, id: string) =>
  resolveCachedOrComplete({
    read: (options) => zero.run(queries.replies.location({ id }), options),
    resolve: (reply): MomentTarget | undefined =>
      reply && { postId: reply.postId, replyId: reply.id, parentReplyId: reply.repliesToId },
  });

const locateTarget = async (zero: MomentZero, fileUploadId: string) => {
  const upload = await locateUpload(zero, fileUploadId);
  const locationId = upload?.locationId;
  if (!locationId) return;

  if (upload.uploadLocation === "Post") {
    return { postId: locationId, replyId: null, parentReplyId: null };
  }

  if (upload.uploadLocation === "Comment") return locateReply(zero, locationId);
};

const teamSlugOf = (zero: MomentZero, postId: string) =>
  resolveCachedOrComplete({
    read: (options) => zero.run(queries.posts.reference({ postId }), options),
    resolve: (post) => post?.team?.slug,
  });

export const resolveMomentHref = async ({ zero, moment }: ResolveMomentHrefOptions) => {
  const target = await locateTarget(zero, moment.assetId);
  if (!target) return Option.none();

  const teamSlug = await teamSlugOf(zero, target.postId);
  if (!teamSlug) return Option.none();

  return Option.some(
    videoMomentPath({ ...target, teamSlug, fileUploadId: moment.assetId, timeMs: moment.timeMs }),
  );
};
