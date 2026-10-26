import type { JSONContent } from "@tiptap/core";
import type { SourceLoad } from "./ActivitySourceSection";
import type { ActivityDetailBodyProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { Blocks } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { appLogEvent } from "@/components/circleChat/apps/appLogEvent";
import { Icon } from "@/components/native/Icon";
import { clockTime } from "@/lib/calendarTime";
import { ActivityDetailFact, ActivityDetailFrame, detailStatus } from "./ActivityDetailFrame";
import { ActivitySourceLines } from "./ActivitySourceLines";
import { ActivitySourceSection, sourceNoteOf } from "./ActivitySourceSection";
import { appStreamEventsQuery, appStreamLatestQuery } from "./activityDetailQueries";

interface ThreadTitleSource {
  readonly title?: unknown;
  readonly aiGeneratedTitle?: string | null;
}

const threadTitle = ({ title, aiGeneratedTitle }: ThreadTitleSource) =>
  Option.getOrElse(
    conversationTitleText({
      written: plainTextFromContent(title as JSONContent | undefined),
      machine: aiGeneratedTitle,
    }),
    () => m.activity_untitled(),
  );

type AppEvent = NonNullable<ReturnType<typeof appLogEvent>>;

interface EventSourceProps {
  readonly events: ReadonlyArray<AppEvent>;
  readonly highlightId: string | null;
  readonly loaded: SourceLoad;
}

const EventSource = ({ events, highlightId, loaded }: EventSourceProps) => {
  const newest = events.at(-1);

  return (
    <ActivitySourceSection
      label={m.activity_source_app_events({ count: Math.max(events.length, 1) })}
      note={newest === undefined ? sourceNoteOf(loaded, m.activity_app_stream_no_events) : null}
    >
      {newest === undefined ? (
        <ActivityIndicator testID="activitySourceLoading" />
      ) : (
        <View className="gap-2">
          <ActivitySourceLines
            lines={events.map((event) => ({
              id: event.key,
              identity: event.identity,
              name: event.name,
              at: event.createdAt,
              text: event.text,
            }))}
            highlightId={highlightId}
          />
          <Text className="text-[13px] text-muted-foreground leading-5">
            {m.activity_app_stream_posted_in({ title: newest.thread.title })}
          </Text>
        </View>
      )}
    </ActivitySourceSection>
  );
};

interface LatestThread extends ThreadTitleSource {
  readonly id: string;
  readonly lastAppActivityAt?: number | null;
}

const LatestThreads = ({ threads }: { threads: ReadonlyArray<LatestThread> }) => (
  <ActivitySourceSection label={m.activity_app_stream_latest()} note={null}>
    <View testID="activityAppLatest">
      {threads.map((thread) => (
        <View key={thread.id} className="min-h-9 flex-row items-center gap-2">
          <Icon icon={Blocks} size={14} />
          <Text numberOfLines={1} className="min-w-0 flex-1 text-[15px] text-foreground">
            {threadTitle(thread)}
          </Text>
          {thread.lastAppActivityAt ? (
            <Text className="text-[11px] text-muted-foreground tabular-nums">
              {clockTime(thread.lastAppActivityAt)}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  </ActivitySourceSection>
);

export const ActivityAppStreamBody = ({ entry }: ActivityDetailBodyProps) => {
  const teamId = entry.circle?.id ?? "";
  const [item] = useQuery(queries.activity.row({ id: entry.id }));
  const streamKey = item?.id === entry.id ? (item.lastStreamKey ?? null) : null;
  const [streams, details] = useQuery(teamId !== "" && queries.appStreams.forCircle({ teamId }));
  const [conversations] = useQuery(teamId !== "" && appStreamLatestQuery(teamId, entry.subjectId));
  const [eventRows, eventDetails] = useQuery(
    teamId !== "" && appStreamEventsQuery(teamId, entry.subjectId),
  );
  const rows = [...(eventRows ?? [])].reverse();
  const slug = entry.circle?.slug;
  const events =
    slug === undefined
      ? []
      : Array.filterMap(rows, (row) =>
          Option.fromNullable(appLogEvent({ row, teamSlug: slug, card: undefined })),
        );
  const highlightId =
    rows.find(({ id, commentId }) => id === streamKey || commentId === streamKey)?.id ?? null;
  const threads = new Set(events.map(({ thread }) => thread.id));
  const stream = streams?.find(({ id }) => id === entry.subjectId);
  const latest = (conversations ?? []).filter(({ id }) => !threads.has(id));
  const status = teamId === "" ? "missing" : detailStatus(stream !== undefined, details);

  return (
    <ActivityDetailFrame
      kind="appStream"
      status={status}
      missing={m.activity_app_stream_missing()}
      onRetry={details.type === "error" ? details.retry : undefined}
      handled={stream?.revokedAt ? m.activity_app_stream_revoked() : null}
      facts={
        entry.circle === null ? undefined : (
          <ActivityDetailFact lead={<Text className="text-[13px]">{entry.circle.emoji}</Text>}>
            {entry.circle.name}
          </ActivityDetailFact>
        )
      }
    >
      <EventSource events={events} highlightId={highlightId} loaded={eventDetails.type} />
      {latest.length === 0 ? null : <LatestThreads threads={latest} />}
    </ActivityDetailFrame>
  );
};
