import type { PrefetchJob } from "@/lib/prefetch/types";
import type { HomeLine } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Button, Skeleton, Text } from "@reintersect/ui-react-native";
import { homeBriefSourceRowsOf, queries } from "@reintersect/zero";
import { Array } from "effect";
import { View } from "react-native";
import { useListChangeAnimation } from "@/lib/animateListChange";
import { useMyMemberId } from "@/lib/member";
import { PREFETCH_TTL } from "@/lib/prefetch/types";
import { HomeSourceRow } from "./HomeSourceRow";
import { homeSourceViewOf } from "./homeSources";

type SourcesLine = Pick<HomeLine, "id" | "subjectKind" | "messageIds">;

const SOURCES_PRELOAD = { ttl: PREFETCH_TTL.intent };

export const homeLineSourcesPrefetchJob = (line: SourcesLine): PrefetchJob => ({
  key: `home-line-sources:${line.id}`,
  priority: "intent",
  run: (zero) => {
    const messageIds = [...line.messageIds];

    return [
      line.subjectKind === "agentChat"
        ? zero.preload(queries.home.briefAgentMessages({ messageIds }), SOURCES_PRELOAD)
        : zero.preload(queries.home.briefMessages({ messageIds }), SOURCES_PRELOAD),
    ];
  },
});

export interface HomeLineSourcesProps {
  line: Pick<HomeLine, "id" | "subjectKind" | "messageIds" | "circle">;
}

export const HomeLineSources = ({ line }: HomeLineSourcesProps) => {
  const viewerId = useMyMemberId();
  const fromAgentChat = line.subjectKind === "agentChat";
  const messageIds = [...line.messageIds];
  const [messages, messageDetails] = useQuery(
    !fromAgentChat && queries.home.briefMessages({ messageIds }),
  );
  const [agentMessages, agentDetails] = useQuery(
    fromAgentChat && queries.home.briefAgentMessages({ messageIds }),
  );
  const details = fromAgentChat ? agentDetails : messageDetails;
  const sources = Array.map(
    homeBriefSourceRowsOf({ messages: messages ?? [], agentMessages: agentMessages ?? [] }),
    (row) => homeSourceViewOf(row, { viewerId, circle: line.circle }),
  );
  const failed = details.type === "error";
  const loading = sources.length === 0 && details.type === "unknown";

  useListChangeAnimation(String(loading), true);

  const retry = () => {
    if (details.type === "error") details.retry();
  };

  return (
    <View
      testID="homeLineSources"
      className="mt-1 rounded-lg border border-border/60 bg-muted/20 px-2.5 py-1"
    >
      {failed ? (
        <View accessibilityRole="alert" className="flex-row items-center gap-2 py-1">
          <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-5">
            {m.home_brief_sources_failed()}
          </Text>
          <Button variant="ghost" size="sm" onPress={retry}>
            <Text>{m.common_actions_try_again()}</Text>
          </Button>
        </View>
      ) : null}
      {!failed && loading ? (
        <View className="gap-2 py-2" importantForAccessibility="no-hide-descendants">
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3.5 w-3/5" />
        </View>
      ) : null}
      {!(failed || loading) && sources.length === 0 ? (
        <Text className="py-1.5 text-[13px] text-muted-foreground leading-5">
          {m.home_brief_sources_empty()}
        </Text>
      ) : null}
      {failed ? null : sources.map((source) => <HomeSourceRow key={source.id} source={source} />)}
    </View>
  );
};
