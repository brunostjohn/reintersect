import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type { CircleRowContext } from "./CircleListRow";
import type { CircleMuteTarget } from "./CircleMuteSheet";
import type { CirclesAllSignal } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { useMe } from "@/hooks/useMe";
import { animateListChange } from "@/lib/animateListChange";
import { haptics } from "@/lib/haptics";
import { AllListError } from "./AllListError";
import { CircleMuteSheet } from "./CircleMuteSheet";
import { CirclesAllList } from "./CirclesAllList";
import { CirclesAllToolbar } from "./CirclesAllToolbar";
import { CirclesBulkBar } from "./CirclesBulkBar";
import { useCircleListExpanded } from "./circleListsPreference";
import { circlesAllSections } from "./circleRanking";
import { circlesAllItems } from "./circlesAllItems";
import { searchSignals } from "./circlesAllRows";
import { useCircleDiscoverList } from "./useCircleDiscoverList";
import { useCirclePins } from "./useCirclePins";
import { useCircleSignals } from "./useCircleSignals";
import { useCircleStreams } from "./useCircleStreams";

const EXTERNAL_PARAM_VALUES: ReadonlyArray<string> = ["true", "1"];

const emptyCopy = (external: boolean) =>
  external ? m.circles_all_external_empty() : m.circles_all_empty();

const toggled = (ids: ReadonlySet<string>, id: string) => {
  const next = new Set(ids);

  if (next.has(id)) next.delete(id);
  else next.add(id);

  return next;
};

export const CirclesAllScreen = () => {
  const router = useRouter();
  const params = useLocalSearchParams<{ external?: string }>();
  const external = Array.contains(EXTERNAL_PARAM_VALUES, params.external ?? "");
  const reduceMotion = useReducedMotion();
  const circles = useCircleSignals();
  const pins = useCirclePins(circles.signals);
  const favourites = useFavouriteActions();
  const streamsOf = useCircleStreams();
  const { isAdminOrOwner } = useMe();
  const [connected] = useQuery(queries.connect.mine());
  const [query, setQuery] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [muteTarget, setMuteTarget] = useState<CircleMuteTarget | null>(null);
  const quiet = useCircleListExpanded("quiet");
  const discover = useCircleDiscoverList({ circles, query, enabled: !external });

  const sections = circlesAllSections({
    signals: searchSignals(circles.signals, query),
    now: circles.now,
    externalOnly: external,
  });
  const counts = {
    all: circles.signals.length,
    external: Array.filter(circles.signals, ({ team }) => team.external).length,
  };
  const hasCircles = (external ? counts.external : counts.all) > 0;
  const signalById = new Map<string, CirclesAllSignal>(
    Array.map(
      [...Array.map(discover.entries, ({ signal }) => signal), ...circles.signals],
      (signal) => [signal.teamId, signal] as const,
    ),
  );
  const selected = Array.filterMap([...selectedIds], (teamId) =>
    Option.fromNullable(signalById.get(teamId)),
  );
  const connectPeers = new Map<string, OwnConnectPeer>(
    Array.flatMap(connected, ({ id, connectPeer }) =>
      connectPeer ? [[id, connectPeer] as const] : [],
    ),
  );
  const listed = !(circles.loading || circles.failed);
  const items = listed
    ? circlesAllItems({ sections, quietExpanded: quiet.expanded, discover })
    : [];

  const finishSelecting = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };

  const context: CircleRowContext = {
    now: circles.now,
    selecting,
    chatEnabled: circles.chatEnabled,
    favourites,
    pins,
    connectPeers,
    streamsOf,
    onToggleSelect: (teamId) => {
      haptics.select();
      setSelectedIds((ids) => toggled(ids, teamId));
    },
    onCustomMute: (teamSlug) => setMuteTarget({ teamSlugs: [teamSlug] }),
  };

  const toggleQuiet = () => {
    animateListChange(reduceMotion);
    quiet.setExpanded(!quiet.expanded);
  };

  const emptyState = () => {
    if (circles.failed) {
      return <AllListError message={m.circles_all_load_failed()} onRetry={circles.retry} />;
    }
    if (circles.loading || discover.pending) return null;

    return (
      <Text className="text-muted-foreground text-sm">
        {hasCircles ? m.circles_all_no_results({ query }) : emptyCopy(external)}
      </Text>
    );
  };

  return (
    <View className="flex-1">
      <Stack.Screen options={{ headerLargeTitle: true, title: m.common_labels_circles() }} />
      <CirclesAllToolbar
        external={external}
        counts={counts}
        selecting={selecting}
        showSelect={hasCircles}
        showCreate={isAdminOrOwner}
        onFilterChange={(next) => router.setParams({ external: next ? "true" : undefined })}
        onToggleSelecting={() => (selecting ? finishSelecting() : setSelecting(true))}
        onCreate={() => router.push("/circle/new")}
      />
      <Stack.SearchBar
        placeholder={m.circles_all_search_label()}
        autoCapitalize="none"
        hideWhenScrolling
        onChangeText={(event) => setQuery(event.nativeEvent.text)}
        onCancelButtonPress={() => setQuery("")}
      />
      <CirclesAllList
        items={items}
        context={context}
        selectedIds={selectedIds}
        growing={discover.growing}
        empty={emptyState()}
        onToggleQuiet={toggleQuiet}
        onEndReached={discover.requestMore}
        onRetryDiscover={discover.retry}
        onShowMoreDiscover={discover.expand}
      />
      {selecting ? (
        <CirclesBulkBar
          signals={selected}
          chatEnabled={circles.chatEnabled}
          onCustomMute={setMuteTarget}
          onDone={finishSelecting}
        />
      ) : null}
      <CircleMuteSheet target={muteTarget} onClose={() => setMuteTarget(null)} />
    </View>
  );
};
