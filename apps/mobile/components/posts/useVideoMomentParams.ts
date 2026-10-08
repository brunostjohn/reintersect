import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
import type { VideoMomentReplySearchParams } from "@/components/video/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Option } from "effect";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { authorIdentity } from "@/components/posts/AuthorIdentity";
import { usePost } from "@/components/posts/postContext";
import { parseVideoMomentReply } from "@/components/video/videoMomentReply";

const CLEARED_MOMENT_PARAMS = {
  momentAssetId: undefined,
  momentTimeMs: undefined,
  momentLabel: undefined,
  momentThreadId: undefined,
};

export const useVideoMomentParams = () => {
  const router = useRouter();
  const { post, setThreadTarget } = usePost();
  const { momentAssetId, momentTimeMs, momentLabel, momentThreadId } =
    useLocalSearchParams<Partial<Record<keyof VideoMomentReplySearchParams, string>>>();
  const [moment, setMoment] = useState<VideoMomentAttrs | null>(null);
  const [threadRoot, threadRootDetails] = useQuery(
    momentThreadId !== undefined &&
      queries.events.conversationEventByReplyId({
        postId: post.id,
        teamId: post.teamId,
        replyId: momentThreadId,
      }),
  );
  const threadRootReply = threadRoot?.reply;
  const threadRootSettled =
    momentThreadId === undefined ||
    threadRootReply !== undefined ||
    threadRootDetails.type !== "unknown";

  useEffect(() => {
    if (momentAssetId === undefined || !threadRootSettled) return;

    const parsed = parseVideoMomentReply({ momentAssetId, momentTimeMs, momentLabel });

    if (Option.isSome(parsed)) {
      setMoment(parsed.value);
      setThreadTarget(
        threadRootReply
          ? {
              authorFirstName: Option.match(authorIdentity(threadRootReply.author), {
                onNone: () => "",
                onSome: (identity) => identity.firstName,
              }),
              commentId: threadRootReply.id,
            }
          : null,
      );
    }
    router.setParams(CLEARED_MOMENT_PARAMS);
  }, [
    momentAssetId,
    momentTimeMs,
    momentLabel,
    threadRootSettled,
    threadRootReply,
    router,
    setThreadTarget,
  ]);

  return {
    clearMoment: () => setMoment(null),
    moment,
    restoreMoment: (restored: VideoMomentAttrs | null) =>
      setMoment((current) => current ?? restored),
  };
};
