import type { NodeRendererProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { cn, RemoteImage, Text } from "@reintersect/ui-react-native";
import { Option, Schema } from "effect";
import { AudioLines, Film, Play, SquarePlay } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { customEmojiAttrsOption, customEmojiShortcode } from "#isomorphic/customEmoji/attrs.ts";
import {
  VideoAttrsSchema,
  VideoMomentAttrsSchema,
  videoMomentText,
} from "#isomorphic/video/attrs.ts";
import { voiceMemoAttrsOption } from "#isomorphic/voiceMemo/attrs.ts";
import { ContentCard } from "./card";
import { InlineChip, LineStrut, useInlineBoxAlignment } from "./chip";
import { ChipTrail } from "./chipTrail";
import { useTiptapContentOptions } from "./context";
import { ContentIcon } from "./symbol";
import { MONO_FONT_CLASS } from "./typography";

export const CustomEmojiNode = ({ node }: NodeRendererProps) => {
  const { resolveCustomEmoji } = useTiptapContentOptions();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const alignment = useInlineBoxAlignment();
  const attrs = Option.getOrUndefined(customEmojiAttrsOption(node.attrs));
  if (!attrs) return null;

  const uri = resolveCustomEmoji?.(attrs.id);
  const shortcode = customEmojiShortcode(attrs.name);
  if (!uri || failedUri === uri) {
    return <Text className={cn("text-muted-foreground", MONO_FONT_CLASS)}>{shortcode}</Text>;
  }

  return (
    <View className="flex-row items-center" style={alignment.style}>
      <LineStrut onTextLayout={alignment.onStrutLayout} />
      <RemoteImage
        source={{ uri }}
        recyclingKey={uri}
        className="size-5"
        contentFit="contain"
        alt={shortcode}
        onError={() => setFailedUri(uri)}
      />
    </View>
  );
};

export const DetailsNode = ({ children }: NodeRendererProps) => (
  <View className="my-1.5 gap-2 rounded-2xl bg-muted p-3.5">{children}</View>
);

export const DetailsSummaryNode = ({ children }: NodeRendererProps) => (
  <Text className="text-headline">{children}</Text>
);

export const DetailsContentNode = ({ children }: NodeRendererProps) => <View>{children}</View>;

export const VideoNode = ({ node }: NodeRendererProps) => {
  const { onPressVideo } = useTiptapContentOptions();
  const attrs = Option.getOrUndefined(Schema.decodeUnknownOption(VideoAttrsSchema)(node.attrs));
  if (!attrs) return null;

  return (
    <ContentCard
      title={attrs.title}
      subtitle={attrs.durationMs === null ? undefined : formatVideoTimestamp(attrs.durationMs)}
      subtitleClassName="tabular-nums"
      leading={<ContentIcon icon={SquarePlay} size={20} tone="secondary" />}
      onPress={onPressVideo ? () => onPressVideo(attrs) : undefined}
    />
  );
};

export const VideoMomentNode = ({ node, parent }: NodeRendererProps) => {
  const { onPressVideoMoment } = useTiptapContentOptions();
  const attrs = Option.getOrUndefined(
    Schema.decodeUnknownOption(VideoMomentAttrsSchema)(node.attrs),
  );
  if (!attrs) return null;

  return (
    <ChipTrail node={node} parent={parent}>
      <InlineChip
        label={formatVideoTimestamp(attrs.timeMs)}
        labelClassName="tabular-nums"
        leading={<ContentIcon icon={Play} size={12} tone="label" filled />}
        trailing={
          attrs.label ? (
            <Text numberOfLines={1} className="max-w-[140px] shrink text-muted-foreground">
              {attrs.label}
            </Text>
          ) : null
        }
        accessibilityLabel={videoMomentText(attrs)}
        onPress={onPressVideoMoment ? () => onPressVideoMoment(attrs) : undefined}
      />
    </ChipTrail>
  );
};

export const VoiceMemoNode = ({ node }: NodeRendererProps) => {
  const attrs = Option.getOrUndefined(voiceMemoAttrsOption(node.attrs));
  if (!attrs) return null;

  return (
    <ContentCard
      title={m.editor_voice_memo()}
      subtitle={formatVideoTimestamp(attrs.durationMs)}
      subtitleClassName="tabular-nums"
      leading={<ContentIcon icon={AudioLines} size={20} tone="secondary" />}
    />
  );
};

export const VideoPlaceholderNode = ({ node }: NodeRendererProps) => (
  <ContentCard
    title={typeof node.attrs?.title === "string" ? node.attrs.title : ""}
    leading={<ContentIcon icon={Film} size={20} />}
    trailing={<ActivityIndicator size="small" />}
  />
);
