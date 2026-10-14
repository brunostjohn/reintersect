import type { Zero } from "@reintersect/database/zero";
import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import {
  agentConversationPath,
  videoMomentPath,
  videoMomentSearch,
} from "@reintersect/effect/schema";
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
      reply?.postId
        ? { postId: reply.postId, replyId: reply.id, parentReplyId: reply.repliesToId }
        : undefined,
  });

const locateAgentConversation = (zero: MomentZero, id: string) =>
  resolveCachedOrComplete({
    read: (options) => zero.run(queries.files.byId({ id }), options),
    resolve: (file) =>
      file?.agentConversationId ??
      file?.agentConversationAttachment?.userMessage?.conversationId ??
      file?.agentConversationAttachment?.assistantMessage?.conversationId ??
      undefined,
  });

const teamSlugOf = (zero: MomentZero, postId: string) =>
  resolveCachedOrComplete({
    read: (options) => zero.run(queries.posts.reference({ postId }), options),
    resolve: (post) => post?.team?.slug,
  });

const postMomentHref = async ({ zero, moment }: ResolveMomentHrefOptions, target: MomentTarget) => {
  const teamSlug = await teamSlugOf(zero, target.postId);
  if (!teamSlug) return Option.none();

  return Option.some(
    videoMomentPath({ ...target, teamSlug, fileUploadId: moment.assetId, timeMs: moment.timeMs }),
  );
};

const agentMomentHref = async (
  { zero, moment }: ResolveMomentHrefOptions,
  knownConversationId: string | null | undefined,
) => {
  const conversationId =
    knownConversationId ?? (await locateAgentConversation(zero, moment.assetId));
  if (!conversationId) return Option.none();

  return Option.some(
    `${agentConversationPath({ conversationId })}${videoMomentSearch({ fileUploadId: moment.assetId, timeMs: moment.timeMs })}`,
  );
};

export const resolveMomentHref = async (options: ResolveMomentHrefOptions) => {
  const upload = await locateUpload(options.zero, options.moment.assetId);
  const locationId = upload?.locationId;

  if (upload?.uploadLocation === "Post" && locationId) {
    return postMomentHref(options, { postId: locationId, replyId: null, parentReplyId: null });
  }

  if (upload?.uploadLocation === "Comment" && locationId) {
    const reply = await locateReply(options.zero, locationId);

    return reply ? postMomentHref(options, reply) : Option.none();
  }

  if (upload?.uploadLocation) return Option.none();

  return agentMomentHref(options, upload?.agentConversationId);
};
