import type { LegendListRef } from "@legendapp/list/react-native";
import type { CallRecapSegmentRow } from "@reintersect/zero";
import type { ReactElement, Ref } from "react";
import type { ScrollView } from "react-native";
import type { CallPerson } from "@/components/calls/types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { cn, Text } from "@reintersect/ui-react-native";
import {
  CALL_RECAP_TRANSCRIPT_PAGE_SIZE,
  getCallRecapTranscriptPageQuery,
} from "@reintersect/zero";
import { Stack } from "expo-router";
import { useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import { CallFace } from "@/components/calls/CallFaces";
import { RecapEmptyLine } from "@/components/calls/recap/RecapEmptyLine";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { useGrowPagination } from "@/hooks/useGrowPagination";

const TURN_GAP_MS = 3000;
const SEARCH_LIMIT = 5000;
const SEGMENT_ESTIMATE = 40;
const FALLBACK_PERSON: CallPerson = { id: "", memberId: null, name: "" };

const startsTurn = (segment: CallRecapSegmentRow, previous: CallRecapSegmentRow | undefined) =>
  previous === undefined ||
  previous.participantId !== segment.participantId ||
  segment.startMs - previous.endMs >= TURN_GAP_MS;

interface TranscriptRowProps {
  segment: CallRecapSegmentRow;
  previous: CallRecapSegmentRow | undefined;
  person: CallPerson | undefined;
  highlighted: boolean;
}

const TranscriptRow = ({ segment, previous, person, highlighted }: TranscriptRowProps) => {
  const turnStart = startsTurn(segment, previous);
  const name = person?.name ?? m.calls_recap_someone();

  return (
    <View
      testID="recapTranscriptRow"
      className={cn(
        "flex-row gap-3 px-4 pb-0.5",
        turnStart ? "pt-3" : "pt-0.5",
        highlighted && "bg-brand-600/10 dark:bg-brand-300/15",
      )}
    >
      <View className="w-8">
        {turnStart ? (
          <CallFace
            person={person ?? { ...FALLBACK_PERSON, id: segment.participantId, name }}
            size={32}
          />
        ) : null}
      </View>
      <View className="min-w-0 flex-1">
        {turnStart ? (
          <View className="flex-row items-baseline gap-2">
            <Text numberOfLines={1} className="shrink font-semibold text-subhead">
              {name}
            </Text>
            <Text className="text-caption1 text-muted-foreground tabular-nums">
              {formatVideoTimestamp(segment.startMs)}
            </Text>
          </View>
        ) : null}
        <Text selectable className="text-body">
          {segment.text}
        </Text>
      </View>
    </View>
  );
};

export interface RecapTranscriptPaneProps {
  callId: string;
  teamId: string | null;
  transcriptVersion: number;
  transcribing: boolean;
  people: ReadonlyMap<string, CallPerson>;
  header: ReactElement;
  search: string;
  onSearchChange: (search: string) => void;
  focusSeq: number | undefined;
  scrollRef: Ref<ScrollView>;
}

export const RecapTranscriptPane = ({
  callId,
  teamId,
  transcriptVersion,
  transcribing,
  people,
  header,
  search,
  onSearchChange,
  focusSeq,
  scrollRef,
}: RecapTranscriptPaneProps) => {
  const listRef = useRef<LegendListRef>(null);
  const landed = useRef<number | undefined>(undefined);
  const term = search.trim().toLowerCase();
  const { details, growing, requestMore, rows } = useGrowPagination({
    basePageSize: Math.max(
      CALL_RECAP_TRANSCRIPT_PAGE_SIZE,
      (focusSeq ?? 0) + CALL_RECAP_TRANSCRIPT_PAGE_SIZE,
    ),
    pageSize: CALL_RECAP_TRANSCRIPT_PAGE_SIZE,
    query: (limit) =>
      getCallRecapTranscriptPageQuery({
        callId,
        teamId,
        transcriptVersion,
        dir: "forward",
        limit: term === "" ? limit : Math.max(limit, SEARCH_LIMIT),
        start: null,
      }),
  });
  const segments: readonly CallRecapSegmentRow[] = rows ?? [];
  const visible =
    term === ""
      ? segments
      : segments.filter(
          (segment) =>
            segment.text.toLowerCase().includes(term) ||
            (people.get(segment.participantId)?.name.toLowerCase().includes(term) ?? false),
        );
  const focusIndex =
    focusSeq === undefined || term !== "" ? -1 : visible.findIndex(({ seq }) => seq === focusSeq);
  const rowContext = useMemo(
    () => ({ visible, people, focusSeq, term }),
    [visible, people, focusSeq, term],
  );

  useEffect(() => {
    if (focusIndex < 0 || landed.current === focusSeq) return;
    landed.current = focusSeq;
    const timer = setTimeout(() => {
      void listRef.current?.scrollToIndex({
        index: focusIndex,
        animated: false,
        viewPosition: 0.3,
      });
    }, 0);

    return () => clearTimeout(timer);
  }, [focusIndex, focusSeq]);

  const empty = () => {
    if (details?.type !== "complete" && details?.type !== "error") return <ListFooterSpinner />;

    return <RecapEmptyLine message={emptyMessage()} />;
  };

  const emptyMessage = () => {
    if (details?.type === "error") return m.calls_recap_transcript_load_failed();
    if (term !== "") return m.mobile_calls_transcript_no_matches();
    if (transcribing) return m.calls_recap_transcript_waiting();

    return m.calls_recap_transcript_empty();
  };

  return (
    <>
      <Stack.SearchBar
        hideNavigationBar={false}
        placeholder={m.mobile_calls_transcript_search_placeholder()}
        autoCapitalize="none"
        hideWhenScrolling={false}
        onChangeText={(event) => onSearchChange(event.nativeEvent.text)}
        onCancelButtonPress={() => onSearchChange("")}
      />
      <LegendList
        ref={listRef}
        refScrollView={scrollRef}
        testID="recapTranscriptPane"
        data={visible}
        extraData={rowContext}
        recycleItems
        estimatedItemSize={SEGMENT_ESTIMATE}
        contentInsetAdjustmentBehavior="automatic"
        scrollEventThrottle={16}
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 48 }}
        keyExtractor={(segment) => segment.id}
        ListHeaderComponent={header}
        ListEmptyComponent={empty()}
        ListFooterComponent={growing && visible.length > 0 ? <ListFooterSpinner /> : null}
        onEndReached={term === "" ? requestMore : undefined}
        onEndReachedThreshold={2}
        renderItem={({ item, index }) => (
          <TranscriptRow
            segment={item}
            previous={visible[index - 1]}
            person={people.get(item.participantId)}
            highlighted={item.seq === focusSeq && term === ""}
          />
        )}
      />
    </>
  );
};
