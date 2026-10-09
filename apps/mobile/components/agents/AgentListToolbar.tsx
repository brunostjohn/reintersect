import type { AgentConversationFilter } from "@reintersect/zero";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import {
  AGENT_CONVERSATION_FILTER_COUNT_LIMIT,
  getAgentConversationsFilterCountQuery,
} from "@reintersect/zero";
import { Stack, useRouter } from "expo-router";
import { haptics } from "@/lib/haptics";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

interface FilterOption {
  key: string;
  value: AgentConversationFilter | null;
  label: () => string;
  icon: NativeIconName;
}

const FILTER_OPTIONS: readonly FilterOption[] = [
  { key: "all", value: null, label: m.common_labels_all, icon: "inbox" },
  { key: "running", value: "running", label: m.common_status_running, icon: "circle-play" },
  { key: "failed", value: "failed", label: m.common_status_failed, icon: "triangle-alert" },
  {
    key: "sharedWithMe",
    value: "sharedWithMe",
    label: m.agents_filters_shared_with_me,
    icon: "users",
  },
  {
    key: "sharedByMe",
    value: "sharedByMe",
    label: m.agents_filters_shared_by_me,
    icon: "share",
  },
  { key: "archived", value: "archived", label: m.agents_filters_archived, icon: "archive" },
];

const clampedCount = (length: number) => {
  if (length === 0) return undefined;
  if (length >= AGENT_CONVERSATION_FILTER_COUNT_LIMIT) {
    return `${AGENT_CONVERSATION_FILTER_COUNT_LIMIT - 1}+`;
  }

  return String(length);
};

const useFilterCounts = (): Record<AgentConversationFilter, string | undefined> => {
  const [running] = useQuery(getAgentConversationsFilterCountQuery("running"));
  const [failed] = useQuery(getAgentConversationsFilterCountQuery("failed"));
  const [sharedWithMe] = useQuery(getAgentConversationsFilterCountQuery("sharedWithMe"));
  const [sharedByMe] = useQuery(getAgentConversationsFilterCountQuery("sharedByMe"));

  return {
    running: clampedCount(running.length),
    failed: clampedCount(failed.length),
    sharedWithMe: clampedCount(sharedWithMe.length),
    sharedByMe: clampedCount(sharedByMe.length),
    archived: undefined,
  };
};

export interface AgentListToolbarProps {
  filter: AgentConversationFilter | null;
  onFilterChange: (filter: AgentConversationFilter | null) => void;
}

export const AgentListToolbar = ({ filter, onFilterChange }: AgentListToolbarProps) => {
  const router = useRouter();
  const counts = useFilterCounts();

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Menu
        icon={NATIVE_ICONS["list-filter"]}
        iconRenderingMode="template"
        variant={filter === null ? "plain" : "prominent"}
        accessibilityLabel={m.agents_filters_label()}
        title={m.agents_filters_label()}
      >
        {FILTER_OPTIONS.map((option) => (
          <Stack.Toolbar.MenuAction
            key={option.key}
            icon={NATIVE_ICONS[option.icon]}
            iconRenderingMode="template"
            isOn={filter === option.value}
            subtitle={option.value === null ? undefined : counts[option.value]}
            onPress={() => {
              haptics.select();
              onFilterChange(option.value);
            }}
          >
            {option.label()}
          </Stack.Toolbar.MenuAction>
        ))}
      </Stack.Toolbar.Menu>
      <Stack.Toolbar.Button
        icon={NATIVE_ICONS["square-pen"]}
        iconRenderingMode="template"
        accessibilityLabel={m.common_labels_new_conversation()}
        onPress={() => router.push("/agent")}
      />
    </Stack.Toolbar>
  );
};
