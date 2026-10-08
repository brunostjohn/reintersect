import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { CircleMemoryProfileGroup } from "@/components/circles/settings/CircleMemoryProfileGroup";
import { useAgentMemoryFlag } from "@/components/circles/settings/useAgentMemoryFlag";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { ListError } from "@/components/ListError";
import { NotFoundState } from "@/components/NotFoundState";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { captureMobileEvent } from "@/lib/analytics";

interface MemoryPageViewOptions {
  circleId: string | undefined;
  complete: boolean;
  summary: string | null | undefined;
  summaryKind: string | null | undefined;
}

const useMemoryPageViewed = ({
  circleId,
  complete,
  summary,
  summaryKind,
}: MemoryPageViewOptions) => {
  const captured = useRef<string | null>(null);

  useEffect(() => {
    if (circleId === undefined || !complete || captured.current === circleId) return;
    captured.current = circleId;
    captureMobileEvent("agent_memory_page_viewed", {
      scope: "circle",
      target_circle_id: circleId,
      has_profile: Boolean(summary?.trim()),
      summary_kind: summaryKind === "model" || summaryKind === "fallback" ? summaryKind : undefined,
    });
  }, [circleId, complete, summary, summaryKind]);
};

const CircleMemoryContent = ({ onRetry }: { onRetry: () => void }) => {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { circle, notFound } = useCircleSettings(slug);
  const { enabled, resolved } = useAgentMemoryFlag();
  const [profile, details] = useQuery(
    enabled && circle && queries.memories.profile({ scopeKind: "circle", teamId: circle.id }),
  );
  const nounPlural = useAgentNoun().lowerPlural;
  const showProfile = details.type === "complete" || profile !== undefined;
  const ready = enabled && Boolean(circle);

  useMemoryPageViewed({
    circleId: enabled ? circle?.id : undefined,
    complete: details.type === "complete",
    summary: profile?.summary,
    summaryKind: profile?.summaryKind,
  });

  return (
    <SettingsScaffold testID="circleMemorySettingsScreen" title={m.common_labels_memory()}>
      {resolved && (!enabled || notFound) ? (
        <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} />
      ) : null}
      {ready && details.type === "error" ? (
        <ListError
          message={m.mobile_circle_memory_load_failed()}
          action={{ label: m.common_actions_try_again(), onPress: onRetry }}
        />
      ) : null}
      {ready && showProfile ? (
        <CircleMemoryProfileGroup
          summary={profile?.summary}
          fallback={profile?.summaryKind === "fallback"}
          nounPlural={nounPlural}
          showRetry={details.type === "error" && profile !== undefined}
          onRetry={onRetry}
        />
      ) : null}
    </SettingsScaffold>
  );
};

export default function CircleMemorySettingsScreen() {
  const [retry, setRetry] = useState(0);
  return <CircleMemoryContent key={retry} onRetry={() => setRetry((current) => current + 1)} />;
}
