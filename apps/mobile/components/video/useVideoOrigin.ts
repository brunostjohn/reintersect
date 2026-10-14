import type { VideoMomentReplyTarget } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";

export const useVideoOrigin = (fileUploadId: string) => {
  const [asset] = useQuery(queries.videoAssets.byFileUploadId({ fileUploadId }));
  const upload = asset?.fileUpload;
  const locationId = upload?.locationId ?? null;
  const replyId = upload?.uploadLocation === "Comment" ? locationId : null;
  const [reply] = useQuery(replyId !== null && queries.replies.location({ id: replyId }));

  const postTarget: VideoMomentReplyTarget | null =
    upload?.uploadLocation === "Post" && locationId !== null
      ? { postId: locationId, threadRootId: null, replyId: null, parentReplyId: null }
      : null;
  const replyPostId = reply?.postId ?? null;
  const replyTarget: VideoMomentReplyTarget | null =
    reply && replyPostId !== null
      ? {
          postId: replyPostId,
          threadRootId: reply.repliesToId ?? reply.id,
          replyId: reply.id,
          parentReplyId: reply.repliesToId ?? null,
        }
      : null;

  return { upload, target: postTarget ?? replyTarget };
};
