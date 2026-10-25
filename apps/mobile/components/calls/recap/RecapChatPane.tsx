import type { LegendListRef } from "@legendapp/list/react-native";
import type { CallRecapChatMessageRow } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import type { ReactElement, Ref } from "react";
import type { ScrollView } from "react-native";
import type { CallPerson } from "@/components/calls/types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { ReactionKeyFromString } from "@reintersect/effect/schema";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { cn, EmojiText, Text } from "@reintersect/ui-react-native";
import { CALL_RECAP_CHAT_PAGE_SIZE, getCallRecapChatPageQuery } from "@reintersect/zero";
import { Array, Option, Record, Schema } from "effect";
import { useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import { CallFace } from "@/components/calls/CallFaces";
import { RecapEmptyLine } from "@/components/calls/recap/RecapEmptyLine";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { clockTime } from "@/lib/calendarTime";

const EMPTY_BODY: JSONContent = { type: "doc", content: [] };
const MESSAGE_ESTIMATE = 56;

const decodeBody = Schema.decodeUnknownOption(Schema.parseJson(JsonContentSchema));

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

const unicodeReactions = (reactions: CallRecapChatMessageRow["reactions"]) =>
  Array.filterMap(
    Record.toEntries(Array.groupBy(reactions, ({ emoji }) => emoji)),
    ([emoji, group]) =>
      Option.flatMap(decodeReactionKey(emoji), (key) =>
        key._tag === "unicode"
          ? Option.some({ emoji: key.emoji, count: group.length })
          : Option.none(),
      ),
  );

interface ChatRowProps {
  row: CallRecapChatMessageRow;
  person: CallPerson | undefined;
  highlighted: boolean;
}

const ChatRow = ({ row, person, highlighted }: ChatRowProps) => {
  const name = person?.name ?? m.calls_recap_someone();
  const reactions = unicodeReactions(row.reactions);

  return (
    <View
      testID="recapChatRow"
      className={cn(
        "flex-row gap-3 px-4 py-2",
        highlighted && "bg-brand-600/10 dark:bg-brand-300/15",
      )}
    >
      <CallFace person={person ?? { id: row.participantId, memberId: null, name }} size={32} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-baseline gap-2">
          <Text numberOfLines={1} className="shrink font-semibold text-subhead">
            {name}
          </Text>
          <Text className="text-caption1 text-muted-foreground tabular-nums">
            {clockTime(row.createdAt)}
          </Text>
        </View>
        <TiptapContent
          content={Option.getOrElse(decodeBody(row.body), () => EMPTY_BODY)}
          textClassName="text-body"
        />
        {reactions.length > 0 ? (
          <View className="flex-row flex-wrap gap-1.5 pt-1">
            {reactions.map(({ emoji, count }) => (
              <View
                key={emoji}
                accessible
                accessibilityLabel={`${emoji} ${count}`}
                className="h-7 flex-row items-center gap-1.5 rounded-full bg-muted px-2.5"
                style={{ borderCurve: "continuous" }}
              >
                <EmojiText size={15}>{emoji}</EmojiText>
                <Text className="font-semibold text-footnote text-muted-foreground tabular-nums">
                  {count}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
};

export interface RecapChatPaneProps {
  callId: string;
  teamId: string | null;
  people: ReadonlyMap<string, CallPerson>;
  header: ReactElement;
  focusMessageId: string | undefined;
  scrollRef: Ref<ScrollView>;
}

export const RecapChatPane = ({
  callId,
  teamId,
  people,
  header,
  focusMessageId,
  scrollRef,
}: RecapChatPaneProps) => {
  const listRef = useRef<LegendListRef>(null);
  const landed = useRef<string | undefined>(undefined);
  const { details, growing, requestMore, rows } = useGrowPagination({
    pageSize: CALL_RECAP_CHAT_PAGE_SIZE,
    query: (limit) =>
      getCallRecapChatPageQuery({ callId, teamId, dir: "forward", limit, start: null }),
  });
  const messages: readonly CallRecapChatMessageRow[] = rows ?? [];
  const focusIndex =
    focusMessageId === undefined ? -1 : messages.findIndex(({ id }) => id === focusMessageId);
  const rowContext = useMemo(() => ({ people, focusMessageId }), [people, focusMessageId]);

  useEffect(() => {
    if (focusIndex < 0 || landed.current === focusMessageId) return;
    landed.current = focusMessageId;
    const timer = setTimeout(() => {
      void listRef.current?.scrollToIndex({
        index: focusIndex,
        animated: false,
        viewPosition: 0.3,
      });
    }, 0);

    return () => clearTimeout(timer);
  }, [focusIndex, focusMessageId]);

  const empty = () => {
    if (details?.type === "error")
      return <RecapEmptyLine message={m.calls_recap_chat_load_failed()} />;
    if (details?.type !== "complete") return <ListFooterSpinner />;

    return <RecapEmptyLine message={m.calls_recap_chat_empty({ noun: "call" })} />;
  };

  return (
    <LegendList
      ref={listRef}
      refScrollView={scrollRef}
      testID="recapChatPane"
      data={messages}
      extraData={rowContext}
      recycleItems
      estimatedItemSize={MESSAGE_ESTIMATE}
      contentInsetAdjustmentBehavior="automatic"
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingBottom: 48 }}
      keyExtractor={(row) => row.id}
      ListHeaderComponent={header}
      ListEmptyComponent={empty()}
      ListFooterComponent={growing && messages.length > 0 ? <ListFooterSpinner /> : null}
      onEndReached={requestMore}
      onEndReachedThreshold={2}
      renderItem={({ item }) => (
        <ChatRow
          row={item}
          person={people.get(item.participantId)}
          highlighted={item.id === focusMessageId}
        />
      )}
    />
  );
};
