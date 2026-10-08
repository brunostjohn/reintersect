import type { ConnectionScope, ToolkitSummary } from "@reintersect/backend/schema";
import type { ToolkitConnectionState } from "@/components/settings/agents/connectionStatus";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Array, Effect, Match, Option } from "effect";
import { Stack } from "expo-router";
import { Check } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { ConnectorLogo, connectorName } from "@/components/settings/agents/ConnectorLogo";
import { NeedsReconnectionPill } from "@/components/settings/agents/connectionStatus";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsCard } from "@/components/settings/SettingsScaffold";
import { eq } from "@/lib/effect/client";
import { ConnectionsRPCClient } from "@/lib/effect/rpc";

const TOOLKIT_LOGO_COLUMN = 24;

interface AgentToolkitBrowserProps {
  catalog: ToolkitCatalog;
  pending: boolean;
  states: ReadonlyMap<string, ToolkitConnectionState>;
  heading?: string;
  onSearchChange: (search: string) => void;
  onConnect: (toolkit: { slug: string; name: string }) => void;
}

interface ToolkitPage {
  readonly items: readonly ToolkitSummary[];
  readonly nextCursor: string | null;
}

const readToolkits = Effect.fnUntraced(function* ({
  pageParam,
  search,
}: {
  pageParam?: string;
  search: string;
}) {
  const client = yield* ConnectionsRPCClient;
  return yield* client.ListAvailableToolkits({
    search: search || undefined,
    cursor: pageParam,
  });
});

const BLURB_LIMIT = 110;
const SENTENCE_END = /\.\s+(?=[A-Z])/g;
const DANGLING_WORD =
  /[\s,;:.]+(?:(?:and|or|with|of|the|a|an|to|for|in|on|by|from|as)\b[\s,;:.]*)?$/i;
const ABBREVIATED_END = /\b(?:Inc|Ltd|Corp|Co|Jr|Sr|St|vs|etc|e\.g|i\.e|U\.S)\.$/i;

const firstSentence = (text: string) =>
  Array.findFirst(
    Array.fromIterable(text.matchAll(SENTENCE_END)),
    (match) => !ABBREVIATED_END.test(text.slice(0, match.index + 1)),
  ).pipe(
    Option.match({
      onNone: () => text,
      onSome: (match) => text.slice(0, match.index + 1),
    }),
  );

const toolkitBlurb = (description: string | null | undefined) => {
  const sentence = firstSentence(description?.trim() ?? "");
  if (sentence.length <= BLURB_LIMIT) return sentence || undefined;
  const clipped = sentence.slice(0, sentence.lastIndexOf(" ", BLURB_LIMIT - 1));
  return `${clipped.replace(DANGLING_WORD, "")}\u2026`;
};

const ToolkitStateMark = ({ state }: { state: ToolkitConnectionState | undefined }) =>
  Match.value(state).pipe(
    Match.when("connected", () => (
      <View className="shrink-0 flex-row items-center gap-1">
        <Icon icon={Check} size={14} tone="secondary" />
        <Text className="text-[13px] text-muted-foreground">{m.common_status_connected()}</Text>
      </View>
    )),
    Match.when("pending", () => (
      <Text className="text-[13px] text-muted-foreground">{m.common_status_connecting()}</Text>
    )),
    Match.when("needsReconnect", () => <NeedsReconnectionPill />),
    Match.orElse(() => null),
  );

export interface ToolkitCatalogOptions {
  scope: ConnectionScope;
  search: string;
  enabled: boolean;
}

export const useToolkitCatalog = ({ scope, search, enabled }: ToolkitCatalogOptions) => {
  const catalog = useInfiniteQuery(
    eq.infiniteQueryOptions({
      queryKey: ["agentToolkits", scope, search],
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (page) => (page as ToolkitPage).nextCursor ?? undefined,
      queryFn: ({ pageParam }) => readToolkits({ pageParam, search }),
      enabled,
    }),
  );
  const loadMore = () => {
    if (catalog.hasNextPage && !catalog.isFetchingNextPage && !catalog.isError) {
      void catalog.fetchNextPage();
    }
  };

  return { catalog, loadMore };
};

export type ToolkitCatalog = ReturnType<typeof useToolkitCatalog>["catalog"];

export const AgentToolkitBrowser = ({
  catalog,
  pending,
  states,
  heading,
  onSearchChange,
  onConnect,
}: AgentToolkitBrowserProps) => {
  const toolkits = catalog.data?.pages.flatMap((page) => (page as ToolkitPage).items) ?? [];

  return (
    <>
      <Stack.SearchBar
        hideNavigationBar={false}
        placeholder={m.settings_agents_connectors_search_apps_placeholder()}
        autoCapitalize="none"
        hideWhenScrolling={false}
        onChangeText={(event) => onSearchChange(event.nativeEvent.text)}
        onCancelButtonPress={() => onSearchChange("")}
      />
      {heading === undefined ? (
        <View className="h-6" />
      ) : (
        <Text className="mx-4 mt-6 mb-3 text-muted-foreground text-sm">{heading}</Text>
      )}
      <SettingsCard>
        {catalog.isError ? (
          <SettingsMessageRow
            tone="destructive"
            title={m.settings_agents_connectors_catalogue_load_failed()}
            actionLabel={m.common_actions_retry()}
            onAction={() => void catalog.refetch()}
          />
        ) : null}
        {toolkits.map((toolkit, index) => {
          const state = states.get(toolkit.slug);
          const locked = state === "connected" || state === "pending";
          return (
            <SettingsItem
              key={toolkit.slug}
              size="regular"
              title={connectorName(toolkit)}
              subtitle={toolkitBlurb(toolkit.description)}
              subtitleLines={3}
              leading={<ConnectorLogo toolkit={toolkit} />}
              leadingWidth={TOOLKIT_LOGO_COLUMN}
              titleAccessory={<ToolkitStateMark state={state} />}
              separator={index < toolkits.length - 1 || catalog.isFetchingNextPage}
              onPress={
                pending || locked
                  ? undefined
                  : () => onConnect({ slug: toolkit.slug, name: toolkit.name })
              }
            />
          );
        })}
        {toolkits.length === 0 && catalog.isSuccess ? (
          <SettingsMessageRow
            tone="secondary"
            title={m.settings_agents_connectors_no_apps_found()}
          />
        ) : null}
        {catalog.isFetchingNextPage ? (
          <View className="items-center py-4">
            <ActivityIndicator />
          </View>
        ) : null}
      </SettingsCard>
    </>
  );
};
