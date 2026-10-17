import type { AppConversation, AppStream } from "@/components/circles/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { EXCLUDED_APP_STREAMS_MAX, getAppConversationPageQuery, mutators } from "@reintersect/zero";
import { appActivityAt } from "@reintersect/zero/helpers";
import { APP_STREAM_MARK_SEEN_MAX_STREAMS } from "@reintersect/zero/mutations";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import {
  type ComponentType,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AppState,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BLOCK_ROW_TYPE, holdsIntegrationBlock } from "@/components/blocks/host/rowHost";
import { AppConversationCard } from "@/components/circles/AppConversationCard";
import { AppStreamFilters } from "@/components/circles/AppStreamFilters";
import { streamsReadyToMarkSeen } from "@/components/circles/appStreamVisit";
import { EmptyState } from "@/components/EmptyState";
import { ListError } from "@/components/ListError";
import { ZeroList } from "@/components/zero";
import { captureMobileEvent } from "@/lib/analytics";
import { runMutation } from "@/lib/runMutation";

const APP_CONVERSATION_ESTIMATE = 96;

const SEEN_VIEWABILITY = { viewAreaCoveragePercentThreshold: 0, minimumViewTime: 250 };

const CONVERSATION_ROW_TYPE = "conversation";

const conversationRowType = (conversation: AppConversation) =>
  holdsIntegrationBlock(conversation.content) ? BLOCK_ROW_TYPE : CONVERSATION_ROW_TYPE;

interface CountState {
  count: number;
  complete: boolean;
}

interface AppStreamsReaderProps {
  teamId: string;
  slug: string;
  streams: ReadonlyArray<AppStream>;
  membershipCreatedAt: number;
  canManage: boolean;
  hero: () => ReactNode;
  ScrollComponent: ComponentType<ScrollViewProps>;
  scrollFrame: (children: ReactNode) => ReactElement;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

export const AppStreamsReader = ({
  teamId,
  slug,
  streams,
  membershipCreatedAt,
  canManage,
  hero,
  ScrollComponent,
  scrollFrame,
  onScroll,
}: AppStreamsReaderProps) => {
  const z = useZero();
  const isFocused = useIsFocused();
  const [isActive, setIsActive] = useState(AppState.currentState === "active");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { stream: requestedStream, scope } = useLocalSearchParams<{
    stream?: string;
    scope?: string;
  }>();
  const selected = streams.find((stream) => stream.id === requestedStream);
  const selectedId = selected?.id ?? null;
  const showAll = scope === "all";
  const excludedStreamIds = useMemo(
    () =>
      selectedId === null && !showAll
        ? streams
            .filter((stream) => stream.subscriptions?.subscribed === false)
            .slice(0, EXCLUDED_APP_STREAMS_MAX)
            .map((stream) => stream.id)
        : [],
    [streams, selectedId, showAll],
  );
  const targets = streams.filter(
    (stream) =>
      stream.revokedAt === null &&
      (stream.subscriptions?.subscribed !== false || stream.id === selectedId),
  );
  const [counts, setCounts] = useState<Record<string, CountState>>({});
  const [throughActivityAt, setThroughActivityAt] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const openedTeamId = useRef<string | null>(null);
  const markedKey = useRef<string | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setIsActive(state === "active"),
    );
    return () => subscription.remove();
  }, []);

  const onCount = useCallback((id: string, count: number, complete: boolean) => {
    setCounts((current) => {
      if (current[id]?.count === count && current[id]?.complete === complete) return current;
      return { ...current, [id]: { count, complete } };
    });
  }, []);

  const countsComplete = targets.every((stream) => counts[stream.id]?.complete === true);
  useEffect(() => {
    if (!countsComplete || openedTeamId.current === teamId) return;
    openedTeamId.current = teamId;
    captureMobileEvent("app_streams_opened", {
      target_circle_id: teamId,
      stream_count: streams.length,
      subscribed_count: streams.filter(
        (stream) => stream.revokedAt === null && stream.subscriptions?.subscribed !== false,
      ).length,
      unseen_count: targets.reduce((total, stream) => total + (counts[stream.id]?.count ?? 0), 0),
    });
  }, [counts, countsComplete, streams, targets, teamId]);

  useEffect(() => {
    if (!(isFocused && isActive)) {
      markedKey.current = null;
      return;
    }
    const pending = streamsReadyToMarkSeen({
      ids: targets.map((stream) => stream.id),
      counts,
      selectedId,
      throughActivityAt,
      maxStreams: APP_STREAM_MARK_SEEN_MAX_STREAMS,
    });
    if (pending.length === 0 || throughActivityAt === null) return;
    const key = `${teamId}:${selectedId ?? "all"}:${throughActivityAt}:${pending.join(",")}`;
    if (markedKey.current === key) return;
    markedKey.current = key;
    runMutation(
      z.mutate(
        mutators.appStream.markSeen({
          teamId,
          streams: pending.map((appStreamId) => ({ appStreamId, id: createId() })),
          throughActivityAt: Math.floor(throughActivityAt),
        }),
      ),
      { silent: true },
    );
  }, [counts, isActive, isFocused, selectedId, targets, teamId, throughActivityAt, z]);

  const select = (id: string | null) => {
    setThroughActivityAt(null);
    router.setParams({ stream: id ?? undefined });
  };

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: Array<{ item: AppConversation | null }> }) => {
      const latest = viewableItems.reduce(
        (current, token) =>
          Math.max(current, token.item === null ? 0 : (appActivityAt(token.item) ?? 0)),
        0,
      );
      if (latest > 0) setThroughActivityAt((current) => Math.max(current ?? 0, latest));
    },
    [],
  );

  const header = () => (
    <AppStreamFilters
      streams={streams}
      slug={slug}
      teamId={teamId}
      membershipCreatedAt={membershipCreatedAt}
      canManage={canManage}
      selectedId={selectedId}
      showAll={showAll}
      onSelect={select}
      onCount={onCount}
      onToggleScope={() => {
        setThroughActivityAt(null);
        router.setParams({ stream: undefined, scope: showAll ? undefined : "all" });
      }}
    />
  );

  return (
    <ZeroList<AppConversation, AppConversation>
      key={`${teamId}:${selectedId}:${showAll}:${retry}`}
      testID="circleAppStreamsList"
      contentInsetAdjustmentBehavior="never"
      renderScrollComponent={(props) => <ScrollComponent {...props} />}
      onScroll={onScroll}
      estimatedItemSize={APP_CONVERSATION_ESTIMATE}
      onViewableItemsChanged={onViewableItemsChanged}
      viewabilityConfig={SEEN_VIEWABILITY}
      getPageQuery={(limit, start, dir) =>
        getAppConversationPageQuery({
          teamId,
          appStreamId: selectedId ?? undefined,
          excludedStreamIds,
          limit,
          start: start
            ? { id: start.id, lastAppActivityAt: start.lastAppActivityAt ?? undefined }
            : null,
          dir,
        })
      }
      getRowKey={(conversation) => conversation.id}
      getItemType={conversationRowType}
      renderItem={({ item }) => <AppConversationCard conversation={item} slug={slug} />}
      beforeItems={() => (
        <>
          {hero()}
          {header()}
        </>
      )}
      contentContainerStyle={{ paddingBottom: insets.bottom }}
      skeleton={() => scrollFrame(header())}
      empty={() =>
        scrollFrame(
          <>
            {header()}
            <EmptyState
              testID="appStreamsListEmptyState"
              message={
                selected
                  ? m.circles_apps_list_empty_stream({ streamName: selected.name })
                  : m.circles_apps_list_empty_all()
              }
            />
          </>,
        )
      }
      error={() =>
        scrollFrame(
          <>
            {header()}
            <ListError
              message={m.circles_apps_list_load_failed()}
              action={{
                label: m.common_actions_try_again(),
                onPress: () => setRetry((current) => current + 1),
              }}
            />
          </>,
        )
      }
    />
  );
};
