import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import type { HostedBlock, HostedMirror } from "@/components/blocks/host/types";
import MaskedView from "@react-native-masked-view/masked-view";
import { m } from "@reintersect/copy/messages";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import {
  TiptapContent,
  TiptapContentProvider,
  useTiptapContentOptions,
} from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Option, Schema } from "effect";
import { LinearGradient } from "expo-linear-gradient";
import { Gavel } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { renderIntegrationBlockPreview } from "@/components/blocks/host/IntegrationBlockView";
import { BlockRow } from "@/components/blocks/host/rowHost";
import { Icon } from "@/components/native/Icon";
import { MACHINE_TITLE_TONE } from "@/components/posts/conversationText";
import { Timestamp } from "@/components/Timestamp";

const PREVIEW_MAX_HEIGHT = 150;
const PREVIEW_FADE_HEIGHT = 100;
const FADE_LOCATIONS = [0, 1 - PREVIEW_FADE_HEIGHT / PREVIEW_MAX_HEIGHT, 1] as const;
const CLAMP_STYLE = { maxHeight: PREVIEW_MAX_HEIGHT, overflow: "hidden" } as const;
const OPAQUE = "#000";
const CLEAR = "transparent";
const PREVIEW_BODY_INSET_PX = 32;

export interface FeedRowHeaderProps {
  avatar: ReactNode;
  name: string;
  chip?: ReactNode;
  subtitle?: string | null;
  timestamp: number;
  trailing?: ReactNode;
}

export const FeedRowHeader = ({
  avatar,
  name,
  chip,
  subtitle,
  timestamp,
  trailing,
}: FeedRowHeaderProps) => (
  <View className="flex-row items-center gap-3">
    {avatar}
    <View className="min-w-0 flex-1">
      <View className="flex-row items-baseline">
        <Text className="shrink font-medium text-sm" numberOfLines={1}>
          {name}
        </Text>
        {chip ? <View className="ml-1.5 self-center">{chip}</View> : null}
        <Text className="text-muted-foreground text-sm"> · </Text>
        <Timestamp timestamp={timestamp} variant="compact" className="text-sm tabular-nums" />
      </View>
      {subtitle ? (
        <Text className="text-muted-foreground text-xs" numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
    {trailing}
  </View>
);

export interface FeedRowTitleProps {
  title: string;
  unread?: boolean;
  byMachine?: boolean;
}

export const FeedRowTitle = ({ title, unread = false, byMachine = false }: FeedRowTitleProps) =>
  title === "" ? null : (
    <View className="mt-2.5">
      {unread ? (
        <View
          testID="feedRowUnreadDot"
          className="absolute top-[10px] -left-3 size-2 rounded-full bg-brand-500"
        />
      ) : null}
      <Text
        className={cn("font-semibold text-xl tracking-tight", byMachine && MACHINE_TITLE_TONE)}
        numberOfLines={2}
      >
        {title}
      </Text>
    </View>
  );

export interface FeedDecision {
  titleText: string;
  document: unknown;
}

const decisionSummary = (document: unknown) =>
  Option.match(Schema.decodeUnknownOption(JsonContentSchema)(document), {
    onNone: () => undefined,
    onSome: (doc): JSONContent | undefined => {
      const first = doc.content?.[0] as JSONContent | undefined;
      return first?.type === "paragraph" ? { content: [first], type: "doc" } : undefined;
    },
  });

const DecisionPreview = ({ decision }: { decision: FeedDecision }) => {
  const summary = decisionSummary(decision.document);

  return (
    <View testID="feedDecisionPreview" className="pt-3">
      <View className="flex-row items-center gap-2">
        <Icon icon={Gavel} size={14} tone="secondary" />
        <Text className="font-semibold text-[11px] text-muted-foreground uppercase tracking-[0.88px]">
          {m.common_labels_decision()}
        </Text>
      </View>
      <Text className="mt-1.5 font-semibold text-[14px] text-foreground leading-[19px]">
        {decision.titleText}
      </Text>
      {summary ? (
        <TiptapContent
          content={summary}
          className="mt-1"
          textClassName="text-[13px] text-muted-foreground leading-[21px]"
        />
      ) : null}
    </View>
  );
};

interface PreviewContentProps {
  content: JSONContent | null | undefined;
  blocks: ReadonlyArray<HostedBlock> | undefined;
  mirrors: ReadonlyArray<HostedMirror> | undefined;
}

const PreviewContent = ({ content, blocks, mirrors }: PreviewContentProps) => {
  const options = useTiptapContentOptions();

  return (
    <TiptapContentProvider {...options} renderIntegrationBlock={renderIntegrationBlockPreview}>
      <BlockRow inset={PREVIEW_BODY_INSET_PX} blocks={blocks} mirrors={mirrors}>
        <TiptapContent content={content} textClassName="text-base text-foreground" />
      </BlockRow>
    </TiptapContentProvider>
  );
};

export interface ClampedContentProps {
  id: string;
  content: JSONContent | null | undefined;
  decision?: FeedDecision | null;
  blocks?: ReadonlyArray<HostedBlock>;
  mirrors?: ReadonlyArray<HostedMirror>;
}

export const ClampedContent = ({ id, content, decision, blocks, mirrors }: ClampedContentProps) => {
  const [measured, setMeasured] = useState<{ id: string; overflows: boolean } | null>(null);
  const overflows = measured?.id === id && measured.overflows;

  if (!(content || decision)) return null;

  return (
    <View pointerEvents="none" className="mt-1">
      <MaskedView
        style={CLAMP_STYLE}
        maskElement={
          <LinearGradient
            colors={[OPAQUE, OPAQUE, overflows ? CLEAR : OPAQUE]}
            locations={FADE_LOCATIONS}
            style={StyleSheet.absoluteFill}
          />
        }
      >
        <View
          onLayout={({ nativeEvent }) => {
            const next = nativeEvent.layout.height > PREVIEW_MAX_HEIGHT;
            if (measured?.id !== id || measured.overflows !== next)
              setMeasured({ id, overflows: next });
          }}
        >
          {decision ? (
            <DecisionPreview decision={decision} />
          ) : (
            <PreviewContent content={content} blocks={blocks} mirrors={mirrors} />
          )}
        </View>
      </MaskedView>
    </View>
  );
};
