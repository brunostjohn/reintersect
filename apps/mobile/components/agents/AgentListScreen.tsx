import type { AgentConversationFilter } from "@reintersect/zero";
import type { LucideIcon } from "lucide-react-native";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { FlashList } from "@shopify/flash-list";
import { Stack, useRouter } from "expo-router";
import { Archive, Bot, CirclePlay, Share, TriangleAlert, Users } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { AgentConversationRow } from "@/components/agents/AgentConversationRow";
import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentListToolbar } from "@/components/agents/AgentListToolbar";
import { AgentSearchResults } from "@/components/agents/AgentSearchResults";
import { buildAgentListEntries } from "@/components/agents/agentListEntries";
import { EmptyState } from "@/components/EmptyState";
import { ListError } from "@/components/ListError";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { useMe } from "@/hooks/useMe";

const AGENT_LIST_PAGE_SIZE = 40;
const SEARCH_DEBOUNCE_MS = 200;

interface FilterEmptyCopy {
  icon: LucideIcon;
  title: string;
  body: string;
}

const useFilterEmptyCopy = (): Record<AgentConversationFilter, FilterEmptyCopy> => {
  const noun = useAgentNoun();
  return {
    running: {
      icon: CirclePlay,
      title: m.agents_list_empty_running_title(),
      body: m.agents_list_empty_running_body({ nounTitlePlural: noun.titlePlural }),
    },
    failed: {
      icon: TriangleAlert,
      title: m.agents_list_empty_failed_title(),
      body: m.agents_list_empty_failed_body(),
    },
    sharedWithMe: {
      icon: Users,
      title: m.agents_list_empty_shared_with_me_title(),
      body: m.agents_list_empty_shared_with_me_body(),
    },
    sharedByMe: {
      icon: Share,
      title: m.agents_list_empty_shared_by_me_title(),
      body: m.agents_list_empty_shared_by_me_body(),
    },
    archived: {
      icon: Archive,
      title: m.agents_list_empty_archived_title(),
      body: m.agents_list_empty_archived_body(),
    },
  };
};

interface DayHeaderProps {
  label: string;
  first: boolean;
}

const DayHeader = ({ label, first }: DayHeaderProps) => (
  <View
    className={cn(
      "border-border border-b bg-muted px-4 py-2 dark:bg-muted/30",
      first ? null : "border-t",
    )}
  >
    <Text
      accessibilityRole="header"
      className="font-medium text-caption1 text-muted-foreground uppercase tracking-wider"
    >
      {label}
    </Text>
  </View>
);

interface AgentConversationListProps {
  filter: AgentConversationFilter | null;
  onRetry: () => void;
}

const AgentConversationList = ({ filter, onRetry }: AgentConversationListProps) => {
  const router = useRouter();
  const { me } = useMe();
  const favourites = useFavouriteActions();
  const emptyCopy = useFilterEmptyCopy();
  const [limit, setLimit] = useState(AGENT_LIST_PAGE_SIZE);
  const [conversations, details] = useQuery(
    queries.ai.conversations({ dir: "backward", limit, filter: filter ?? undefined }),
  );
  const entries = buildAgentListEntries(conversations, Date.now());
  const failed = details.type === "error" && conversations.length === 0;
  const loading = details.type !== "complete" && conversations.length === 0 && !failed;

  const renderEmpty = () => {
    if (failed)
      return (
        <ListError
          message={m.agents_list_error_title()}
          action={{ label: m.common_actions_retry(), onPress: onRetry }}
        />
      );
    if (loading)
      return (
        <View className="items-center py-20">
          <ActivityIndicator />
        </View>
      );
    if (filter === null)
      return (
        <EmptyState
          testID="agentConversationsEmptyState"
          icon={Bot}
          message={m.agents_list_empty_title()}
          detail={m.agents_list_empty_body()}
          action={{
            label: m.common_labels_new_conversation(),
            onPress: () => router.push("/agent"),
          }}
        />
      );
    return (
      <EmptyState
        icon={emptyCopy[filter].icon}
        message={emptyCopy[filter].title}
        detail={emptyCopy[filter].body}
      />
    );
  };

  return (
    <FlashList
      testID="agentConversationList"
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      data={entries}
      keyExtractor={(entry) => entry.key}
      getItemType={(entry) => entry.kind}
      contentContainerStyle={{ paddingBottom: 24 }}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (conversations.length >= limit) setLimit((current) => current + AGENT_LIST_PAGE_SIZE);
      }}
      ListEmptyComponent={renderEmpty()}
      renderItem={({ item }) =>
        item.kind === "day" ? (
          <DayHeader label={item.label} first={item.first} />
        ) : (
          <View className={item.divided ? "border-border border-t" : undefined}>
            <AgentConversationRow
              conversation={item.conversation}
              myMemberId={me?.id}
              favourites={favourites}
            />
          </View>
        )
      }
    />
  );
};

const AgentListBody = () => {
  const noun = useAgentNoun();
  const [filter, setFilter] = useState<AgentConversationFilter | null>(null);
  const [search, setSearch] = useState("");
  const [retry, setRetry] = useState(0);
  const typed = search.trim();
  const debounced = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  const term = typed.length === 0 ? "" : debounced;

  return (
    <>
      <AgentListToolbar filter={filter} onFilterChange={setFilter} />
      <Stack.SearchBar
        placeholder={m.agents_list_search_placeholder({ nounPlural: noun.lowerPlural })}
        autoCapitalize="none"
        hideWhenScrolling
        onChangeText={(event) => setSearch(event.nativeEvent.text)}
        onCancelButtonPress={() => setSearch("")}
      />
      {term.length > 0 ? (
        <AgentSearchResults
          key={retry}
          term={term}
          onRetry={() => setRetry((attempt) => attempt + 1)}
        />
      ) : (
        <AgentConversationList
          key={`${filter ?? "all"}-${retry}`}
          filter={filter}
          onRetry={() => setRetry((attempt) => attempt + 1)}
        />
      )}
    </>
  );
};

export const AgentListScreen = () => (
  <AgentFeatureGate>
    <AgentListBody />
  </AgentFeatureGate>
);
