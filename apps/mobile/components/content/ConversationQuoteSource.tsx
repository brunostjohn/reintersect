import type { QuoteConversationSource } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { actorDisplayName } from "@reintersect/effect/clientUtils";
import { QuoteSourceRow, useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { queries } from "@reintersect/zero";
import { View } from "react-native";
import { AuthorAvatar } from "@/components/posts/AuthorIdentity";
import { clockTime, isSameCalendarDay } from "@/lib/calendarTime";

const SHORT_DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const AVATAR_SCALE = { transform: [{ scale: 2 / 3 }] } as const;

const quoteTime = (createdAt: number) =>
  isSameCalendarDay(new Date(createdAt), new Date())
    ? clockTime(createdAt)
    : SHORT_DATE.format(createdAt);

export interface ConversationQuoteSourceProps {
  source: QuoteConversationSource;
}

export const ConversationQuoteSource = ({ source }: ConversationQuoteSourceProps) => {
  const { onPressQuoteSource } = useTiptapContentOptions();
  const [post, details] = useQuery(
    queries.citations.citedSource({ kind: source.kind, ref: source.id }),
  );
  const quoted = source.kind === "reply" ? post?.comments : post;

  if (!quoted) {
    return details.type === "complete" ? (
      <QuoteSourceRow note={m.editor_quote_source_unavailable()} />
    ) : (
      <QuoteSourceRow />
    );
  }

  return (
    <QuoteSourceRow
      avatar={
        <View className="size-4 items-center justify-center overflow-hidden rounded-full">
          <View style={AVATAR_SCALE}>
            <AuthorAvatar author={quoted.author} size="sm" />
          </View>
        </View>
      }
      author={actorDisplayName(quoted.author, "") || m.editor_provenance_unknown_author()}
      time={quoteTime(quoted.createdAt)}
      onPress={onPressQuoteSource ? () => onPressQuoteSource(source) : undefined}
    />
  );
};

export const renderConversationQuoteSource = (source: QuoteConversationSource) => (
  <ConversationQuoteSource source={source} />
);
