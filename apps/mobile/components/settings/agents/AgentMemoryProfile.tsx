import type { RefObject } from "react";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import {
  SettingsCard,
  SettingsFooter,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";
import { useTimestamp } from "@/hooks/useTimestamp";
import { captureMobileEvent } from "@/lib/analytics";

interface AgentMemoryProfileProps {
  scope: "member" | "workspace";
  nounPlural: string;
}

interface ProfileContentProps extends AgentMemoryProfileProps {
  seen: RefObject<boolean>;
  onRetry: () => void;
}

const ProfileContent = ({ scope, nounPlural, seen, onRetry }: ProfileContentProps) => {
  const [profile, details] = useQuery(queries.memories.profile({ scopeKind: scope }));
  const summary = profile?.summary?.trim() ?? "";
  const updated = useTimestamp(profile?.summarizedAt ?? Date.now());

  useEffect(() => {
    if (seen.current || details.type !== "complete") return;
    seen.current = true;
    captureMobileEvent("agent_memory_page_viewed", {
      scope: scope === "member" ? "personal" : "workspace",
      has_profile: summary.length > 0,
      summary_kind:
        profile?.summaryKind === "model" || profile?.summaryKind === "fallback"
          ? profile.summaryKind
          : undefined,
    });
  }, [details.type, profile?.summaryKind, scope, seen, summary]);

  const renderProfileState = () => {
    if (details.type === "error" && summary.length === 0) {
      return (
        <SettingsMessageRow
          tone="destructive"
          title={m.settings_agents_memory_load_failed()}
          description={m.common_feedback_check_connection_then_try_again()}
          actionLabel={m.common_actions_try_again()}
          onAction={onRetry}
        />
      );
    }
    if (details.type === "unknown" && summary.length === 0) {
      return (
        <View
          accessibilityLabel={m.settings_agents_memory_loading()}
          className="items-center px-4 py-6"
        >
          <ActivityIndicator />
        </View>
      );
    }
    if (summary.length === 0) {
      return (
        <SettingsMessageRow
          tone="secondary"
          title={m.settings_agents_memory_empty_title()}
          description={
            scope === "member"
              ? m.settings_agents_memory_empty_description({ nounPlural })
              : m.settings_agents_workspace_summary_empty({ nounPlural })
          }
        />
      );
    }
    return (
      <View className="gap-3 px-4 py-4">
        <Text selectable className="text-sm leading-6">
          {profile?.summary}
        </Text>
        {profile?.summaryKind === "fallback" ? (
          <Text className="text-[13px] text-muted-foreground leading-[18px]">
            {m.settings_agents_memory_fallback_notice({ nounPlural })}
          </Text>
        ) : null}
        {profile?.summarizedAt ? (
          <Text className="text-[13px] text-muted-foreground leading-[18px]">
            {m.common_status_updated_at({ time: updated })}
          </Text>
        ) : null}
      </View>
    );
  };

  return (
    <>
      <SettingsSectionLabel>
        {scope === "member"
          ? m.settings_agents_memory_personal_heading({ nounPlural })
          : m.settings_agents_memory_workspace_heading({ nounPlural })}
      </SettingsSectionLabel>
      <SettingsCard>{renderProfileState()}</SettingsCard>
      <SettingsFooter>
        {scope === "member"
          ? m.settings_agents_memory_personal_blurb()
          : m.settings_agents_memory_workspace_blurb()}
      </SettingsFooter>
    </>
  );
};

export const AgentMemoryProfile = ({ scope, nounPlural }: AgentMemoryProfileProps) => {
  const [retry, setRetry] = useState(0);
  const seen = useRef(false);
  return (
    <ProfileContent
      key={`${scope}:${retry}`}
      scope={scope}
      nounPlural={nounPlural}
      seen={seen}
      onRetry={() => setRetry((current) => current + 1)}
    />
  );
};
