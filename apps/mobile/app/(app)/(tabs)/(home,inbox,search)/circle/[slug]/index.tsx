import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { CircleChatShell } from "@/components/circleChat/CircleChatShell";
import { useCircleRouteSurface } from "@/components/circleChat/useCircleRouteSurface";
import { CircleFeed } from "@/components/circles/CircleFeed";

const useFiledChatLink = (messageId: string | undefined) => {
  const router = useRouter();
  const [reply, details] = useQuery(
    messageId !== undefined && queries.replies.location({ id: messageId }),
  );
  const linked = messageId !== undefined && reply?.id === messageId ? reply : undefined;
  const postId = linked?.postId ?? undefined;
  const replyId = linked?.id;
  const parentReplyId = linked?.repliesToId ?? undefined;

  useEffect(() => {
    if (postId === undefined || replyId === undefined) return;

    router.setParams({ message: undefined });
    router.push({
      pathname: "/conversation/[id]",
      params: { id: postId, replyId, ...(parentReplyId === undefined ? {} : { parentReplyId }) },
    });
  }, [router, postId, replyId, parentReplyId]);

  if (messageId === undefined) return false;

  return postId !== undefined || !(details.type === "complete" || details.type === "error");
};

export default function CircleScreen() {
  const { slug, message } = useLocalSearchParams<{ slug: string; message?: string }>();
  const { circle, unresolved, state, membership } = useCircleRouteSurface(slug);
  const findingFiledMessage = useFiledChatLink(state === "legacy" ? message : undefined);

  if (findingFiledMessage) return <Stack.Screen options={{ title: "" }} />;
  if (unresolved || state === "legacy") return <CircleFeed slug={slug} />;
  if (state === "pending" || circle === undefined || membership === undefined) {
    return <Stack.Screen options={{ title: "" }} />;
  }

  return (
    <CircleChatShell
      key={circle.id}
      entry="chat"
      slug={slug}
      circle={circle}
      membership={membership}
    />
  );
}
