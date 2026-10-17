import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { CallQuoteSource, NodeRendererProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { cn, Text, TextClassContext } from "@reintersect/ui-react-native";
import { Match, Option, Schema } from "effect";
import {
  ChevronRight,
  CornerUpRight,
  MessageSquare,
  NotebookText,
  Phone,
  Play,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import {
  QuoteAttrsSchema,
  type QuoteSource,
  type QuoteVideoSource,
} from "#isomorphic/quote/attrs.ts";
import { blockGapClass } from "./blockSpacing";
import { InlineChip } from "./chip";
import { usePressGuard, useTiptapContentOptions } from "./context";
import { ContentIcon } from "./symbol";

const QUOTE_BODY_CLASS = "text-[15px] leading-[22px] text-foreground/85";

export const QuoteSourceGlyph = ({ icon }: { icon: LucideIcon }) => (
  <View className="size-4 items-center justify-center">
    <ContentIcon icon={icon} size={14} tone="secondary" />
  </View>
);

export interface QuoteSourceRowProps {
  avatar?: ReactNode;
  author?: string;
  time?: string;
  note?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
}

const Dot = () => <Text className="text-muted-foreground/60 text-xs leading-4">•</Text>;

export const QuoteSourceRow = ({
  avatar,
  author,
  time,
  note,
  onPress,
  accessibilityLabel,
}: QuoteSourceRowProps) => {
  const guard = usePressGuard();

  return (
    <Pressable
      className="mt-1.5 h-5 max-w-full flex-row items-center gap-1.5 self-start active:opacity-60"
      onPress={onPress && guard(onPress)}
      disabled={!onPress}
      accessibilityRole={onPress ? "link" : undefined}
      accessibilityLabel={accessibilityLabel}
      hitSlop={{ top: 12, bottom: 12 }}
    >
      {avatar ?? <View className="size-4 rounded-full bg-muted opacity-0" />}
      {author ? (
        <Text className="shrink font-medium text-foreground/75 text-xs leading-4" numberOfLines={1}>
          {author}
        </Text>
      ) : null}
      {author && time ? <Dot /> : null}
      {time ? <Text className="text-muted-foreground text-xs leading-4">{time}</Text> : null}
      {author && note ? <Dot /> : null}
      {note ? (
        <Text className="shrink text-muted-foreground text-xs italic leading-4" numberOfLines={1}>
          {note}
        </Text>
      ) : null}
      {onPress ? <ContentIcon icon={ChevronRight} size={14} tone="secondary" /> : null}
    </Pressable>
  );
};

export const callQuoteSourceLine = (source: CallQuoteSource, title?: string) =>
  Match.value(source).pipe(
    Match.when({ kind: "call" }, ({ startMs }) => ({
      icon: Phone,
      label: m.editor_quote_call_source({ time: formatVideoTimestamp(startMs) }),
    })),
    Match.when({ kind: "callMessage" }, ({ authorName }) => ({
      icon: MessageSquare,
      label: m.editor_quote_call_message_source({ name: authorName }),
    })),
    Match.when({ kind: "callSummary" }, () => ({
      icon: NotebookText,
      label:
        title === undefined
          ? m.editor_quote_call_summary_source_untitled()
          : m.editor_quote_call_summary_source({ title }),
    })),
    Match.exhaustive,
  );

const CallSourceFallback = ({ source }: { source: CallQuoteSource }) => {
  const { icon, label } = callQuoteSourceLine(source);

  return <QuoteSourceRow avatar={<QuoteSourceGlyph icon={icon} />} author={label} />;
};

const VideoSourceFooter = ({ source }: { source: QuoteVideoSource }) => {
  const { onPressQuoteSource } = useTiptapContentOptions();
  const time = formatVideoTimestamp(source.timeMs);

  return (
    <View className="mt-1.5 flex-row items-center gap-1.5">
      <Text className="shrink text-muted-foreground text-xs leading-5" numberOfLines={1}>
        {m.editor_quote_video_caption()}
      </Text>
      <TextClassContext.Provider value="text-xs leading-5">
        <InlineChip
          label={source.label ? `${time} ${source.label}` : time}
          labelClassName="tabular-nums"
          leading={<ContentIcon icon={Play} size={11} tone="label" filled />}
          onPress={onPressQuoteSource ? () => onPressQuoteSource(source) : undefined}
        />
      </TextClassContext.Provider>
    </View>
  );
};

const QuoteSourceFooter = ({ source }: { source: QuoteSource | undefined }) => {
  const { onPressQuoteSource, renderCallQuoteSource, renderConversationQuoteSource } =
    useTiptapContentOptions();

  if (!source) return <QuoteSourceRow note={m.editor_quote_source_unavailable()} />;

  return Match.value(source).pipe(
    Match.whenOr({ kind: "post" }, { kind: "reply" }, (conversation) =>
      renderConversationQuoteSource ? (
        renderConversationQuoteSource(conversation)
      ) : (
        <QuoteSourceRow
          author={
            conversation.kind === "post"
              ? m.editor_provenance_open_post()
              : m.editor_provenance_open_reply()
          }
          onPress={onPressQuoteSource ? () => onPressQuoteSource(conversation) : undefined}
        />
      ),
    ),
    Match.when({ kind: "video" }, (video) => <VideoSourceFooter source={video} />),
    Match.whenOr({ kind: "call" }, { kind: "callMessage" }, { kind: "callSummary" }, (call) =>
      renderCallQuoteSource ? renderCallQuoteSource(call) : <CallSourceFallback source={call} />,
    ),
    Match.exhaustive,
  );
};

export const QuoteNode = ({ node, parent, children }: NodeRendererProps) => {
  const attrs = Option.getOrUndefined(Schema.decodeUnknownOption(QuoteAttrsSchema)(node.attrs));

  return (
    <View className={cn("flex-row gap-2.5", blockGapClass(parent, node))}>
      <View className="w-0.5 rounded-full bg-muted-foreground/35" />
      <View className="min-w-0 flex-1">
        <View className="h-4 flex-row items-center gap-1.5">
          <ContentIcon icon={CornerUpRight} size={14} tone="secondary" />
          <Text className="text-muted-foreground text-xs italic leading-4">
            {m.editor_quote_fallback_label()}
          </Text>
        </View>
        <View className="mt-1">
          <TextClassContext.Provider value={QUOTE_BODY_CLASS}>{children}</TextClassContext.Provider>
        </View>
        <QuoteSourceFooter source={attrs?.source} />
      </View>
    </View>
  );
};
