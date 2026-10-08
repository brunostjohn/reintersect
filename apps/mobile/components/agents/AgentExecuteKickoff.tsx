import type { ExecuteKickoff, ExecuteKickoffModel } from "@/lib/agents/executeKickoff";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { AgentKickoffModelChips } from "@/components/agents/AgentKickoffModelChips";
import { formatElapsed } from "@/components/calls/stage/stageText";
import { useCompactTimeAgo } from "@/components/posts/compactTime";
import { withoutOrphan } from "@/lib/agents/activityLabels";
import { kickoffReplyLabel, kickoffRequesterLabel } from "@/lib/agents/executeKickoff";

interface KickoffRequester {
  id: string;
  user?: { name?: string | null; firstName?: string | null; lastName?: string | null } | null;
}

interface AgentExecuteKickoffProps {
  kickoff: ExecuteKickoff;
  requester: KickoffRequester | null;
  startedWith: ExecuteKickoffModel | null;
  viewerId: string | undefined;
}

export const AgentExecuteKickoff = ({
  kickoff,
  requester,
  startedWith,
  viewerId,
}: AgentExecuteKickoffProps) => {
  const router = useRouter();
  const { source, postId } = kickoff;
  const time = useCompactTimeAgo(kickoff.startedAt);
  const [reply] = useQuery(
    source.kind === "reply" ? queries.replies.byline({ id: source.replyId }) : undefined,
  );
  const requesterName = kickoffRequesterLabel({ requester, viewerId });
  const sourceLabel =
    source.kind === "call"
      ? m.agents_execute_kickoff_call_link({
          from: formatElapsed(source.fromMs),
          to: formatElapsed(source.toMs),
        })
      : kickoffReplyLabel({ author: reply?.author?.member, requester, viewerId });
  const openSource = () => {
    if (source.kind === "call") {
      router.push({
        pathname: "/call/[callId]/summary",
        params: { callId: source.callId, pane: "transcript" },
      });
      return;
    }
    if (source.kind !== "reply") return;
    router.push({
      pathname: "/conversation/[id]",
      params: {
        id: postId,
        replyId: source.replyId,
        ...(reply?.repliesToId ? { parentReplyId: reply.repliesToId } : {}),
      },
    });
  };

  return (
    <View
      testID="agentExecuteKickoff"
      className="rounded-xl border border-border/70 bg-muted/30 px-4 py-3"
    >
      <Text className="text-footnote text-muted-foreground">
        <Text
          className="font-medium text-footnote text-foreground"
          onPress={requester ? () => router.push(`/person/${requester.id}`) : undefined}
        >
          {requesterName}
        </Text>
        {source.kind === "conversation"
          ? ` ${m.agents_execute_kickoff_conversation_suffix()}`
          : ` ${m.agents_execute_kickoff_source_prefix()} `}
        {source.kind === "conversation" ? null : (
          <Text
            accessibilityRole="link"
            className="text-footnote text-foreground"
            onPress={openSource}
          >
            {sourceLabel}
          </Text>
        )}
        {` · ${withoutOrphan(time)}`}
      </Text>
      {startedWith ? <AgentKickoffModelChips model={startedWith} /> : null}
      {kickoff.note ? (
        <View className="mt-3">
          <TiptapContent content={kickoff.note} textClassName="text-subhead text-foreground" />
        </View>
      ) : null}
    </View>
  );
};
