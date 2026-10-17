import type { Circle } from "@/components/circles/circleContext";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ViewMessage } from "@/components/circleChat/views/shared/ViewMessage";
import { ViewSearchBar } from "@/components/circleChat/views/shared/ViewSearchBar";
import { useCircleViewPreloads } from "@/components/circleChat/views/useCircleViewPreloads";
import { isStreamSubscribed } from "@/components/circles/appStreamUnseen";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { EmptyState } from "@/components/EmptyState";
import { useAfterFirstFrame } from "@/hooks/useAfterFirstFrame";
import { captureMobileEvent } from "@/lib/analytics";
import { useSetViewingCircle } from "@/lib/presence/viewingCircle";
import { AppLogList } from "./AppLogList";
import { AppLogStreamFilterSheet } from "./AppLogStreamFilterSheet";
import { AppLogToolbar } from "./AppLogToolbar";
import { appLogFilterKey } from "./appLogFilters";
import { streamWatermarks } from "./appLogVisit";
import { useAppLogActions } from "./useAppLogActions";
import { useAppLogFilters } from "./useAppLogFilters";
import { useAppLogVisit } from "./useAppLogVisit";
import { isStreamRevoked, useAppStreamSubscriptions } from "./useAppStreamSubscriptions";

export interface AppLogMembership {
  readonly role: string;
  readonly createdAt: number;
}

export interface AppLogPaneProps {
  slug: string;
  circle: Circle;
  membership: AppLogMembership;
}

interface Newest {
  readonly key: string;
  readonly createdAt: number | null;
}

export const AppLogPane = ({ slug, circle, membership }: AppLogPaneProps) => {
  const router = useRouter();
  const writable = useCircleWritable();
  const teamId = circle.id;
  const [now] = useState(Date.now);
  const [filterOpen, setFilterOpen] = useState(false);
  const [newest, setNewest] = useState<Newest | null>(null);
  const [watermarks, setWatermarks] = useState<ReadonlyMap<string, number> | null>(null);
  const opened = useRef(false);
  const painted = useAfterFirstFrame();
  const [streamRows, streamsDetails] = useQuery(queries.appStreams.forCircle({ teamId }));
  const streams = streamRows ?? [];
  const settled = streamsDetails.type === "complete";
  const isAdmin = membership.role === "owner" || membership.role === "admin";
  const filters = useAppLogFilters(Array.map(streams, ({ id }) => id));
  const { args } = filters;
  const filterKey = appLogFilterKey(args);
  const onlyStreamId = args.streamIds?.length === 1 ? (args.streamIds[0] ?? null) : null;
  const onlyStreamName =
    args.search === undefined
      ? (streams.find(({ id }) => id === onlyStreamId)?.name ?? null)
      : null;
  const subscriptions = useAppStreamSubscriptions(streams);
  const actions = useAppLogActions({ teamId, teamSlug: slug });
  const visit = useAppLogVisit({
    teamId,
    streams,
    membershipCreatedAt: membership.createdAt,
    chosen: args.streamIds ?? null,
    throughActivityAt:
      args.search === undefined && newest?.key === filterKey ? newest.createdAt : null,
  });

  useSetViewingCircle({ teamId, view: "apps" });
  useCircleViewPreloads({ teamId, armed: true });

  useEffect(() => {
    captureMobileEvent("circle_chat_view_opened", { target_circle_id: teamId, view: "apps" });
  }, [teamId]);

  useEffect(() => {
    if (watermarks !== null || !(settled || streams.length > 0)) return;

    setWatermarks(streamWatermarks({ streams, membershipCreatedAt: membership.createdAt }));
  }, [membership.createdAt, settled, streams, watermarks]);

  useEffect(() => {
    if (opened.current || !(settled && visit.complete)) return;

    opened.current = true;
    captureMobileEvent("app_streams_opened", {
      target_circle_id: teamId,
      stream_count: streams.length,
      subscribed_count: streams.filter(
        (stream) => isStreamSubscribed(stream) && !isStreamRevoked(stream),
      ).length,
      unseen_count: visit.total,
    });
  }, [settled, streams, teamId, visit.complete, visit.total]);

  const reportNewest = useCallback(
    (createdAt: number | null) => setNewest({ key: filterKey, createdAt }),
    [filterKey],
  );

  const addStream = () =>
    router.push({ pathname: "/circle/[slug]/settings/apps", params: { new: "1", slug } });

  const body = () => {
    if (streamsDetails.type === "error") {
      return (
        <ViewMessage
          testID="appLogStreamsError"
          body={m.circles_apps_load_failed()}
          action={{ label: m.common_actions_try_again(), onPress: streamsDetails.retry }}
        />
      );
    }
    if (!settled && streams.length === 0) return null;
    if (streams.length === 0) {
      return (
        <View
          testID="appStreamsEmptyState"
          className="mx-3 mt-6 rounded-xl border border-border/70"
          style={{ borderCurve: "continuous" }}
        >
          <EmptyState
            size="compact"
            message={m.circles_apps_empty()}
            action={isAdmin ? { label: m.circles_apps_empty_add(), onPress: addStream } : undefined}
          />
        </View>
      );
    }

    return (
      <>
        <ViewSearchBar
          searchRef={filters.searchRef}
          placeholder={m.circles_apps_search_placeholder()}
          onChangeText={filters.setQuery}
        />
        <AppLogList
          key={filterKey}
          teamId={teamId}
          teamSlug={slug}
          args={args}
          streamName={onlyStreamName}
          watermarks={watermarks}
          now={now}
          writable={writable}
          actions={actions}
          subscriptions={subscriptions}
          header={
            <AppLogToolbar
              streams={streams}
              selected={args.streamIds ?? []}
              subscriptions={subscriptions}
              canAdd={isAdmin}
              onFilter={() => setFilterOpen(true)}
              onAdd={addStream}
            />
          }
          onNewest={reportNewest}
          onClearFilters={filters.clear}
        />
        <AppLogStreamFilterSheet
          open={filterOpen}
          streams={streams}
          selected={args.streamIds ?? []}
          subscriptions={subscriptions}
          countFor={visit.countFor}
          onToggle={filters.toggleStream}
          onClear={filters.clearStreams}
          onClose={() => setFilterOpen(false)}
        />
      </>
    );
  };

  return (
    <>
      {painted ? visit.counters : null}
      {body()}
    </>
  );
};
