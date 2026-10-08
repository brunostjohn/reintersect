import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
import { Skeleton, Text } from "@reintersect/ui-react-native";
import { MonitorPlay } from "lucide-react-native";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { EMBED_PROVIDER_MARKS, EMBED_PROVIDER_NAMES, EMBED_PROVIDER_TINTS } from "./embedProviders";

const CURRENT_COLOR = "currentColor";

export interface EmbedProviderMarkProps {
  provider: EmbedProvider;
  size?: number;
}

export const EmbedProviderMark = ({ provider, size = 16 }: EmbedProviderMarkProps) => {
  const theme = useTheme();
  const path = EMBED_PROVIDER_MARKS[provider];
  const tint = EMBED_PROVIDER_TINTS[provider];
  if (!path) return <Icon icon={MonitorPlay} size={size} tone="secondary" />;

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={path} fill={tint === CURRENT_COLOR ? theme.foreground : tint} />
    </Svg>
  );
};

export interface EmbedSkeletonProps {
  provider: EmbedProvider;
  layout: "player" | "post";
  title?: string;
}

export const EmbedSkeleton = ({ provider, layout, title }: EmbedSkeletonProps) => {
  if (layout === "player") {
    return (
      <View className="h-full flex-row gap-4 p-4" accessibilityState={{ busy: true }}>
        <Skeleton className="aspect-square h-full max-h-[120px] rounded-lg" />
        <View className="min-w-0 flex-1 gap-2.5 pt-1">
          <View className="flex-row items-center gap-2">
            <EmbedProviderMark provider={provider} />
            <Text
              numberOfLines={1}
              className="shrink font-medium text-[13px] text-foreground/85 leading-5"
            >
              {title ?? EMBED_PROVIDER_NAMES[provider]}
            </Text>
          </View>
          <Skeleton className="h-3 w-2/5" />
          <Skeleton className="h-3 w-1/4" />
        </View>
      </View>
    );
  }

  return (
    <View className="h-full gap-3.5 p-4" accessibilityState={{ busy: true }}>
      <View className="flex-row items-center gap-2.5">
        <Skeleton className="size-10 rounded-full" />
        <View className="min-w-0 flex-1 gap-1.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-2.5 w-20" />
        </View>
        <EmbedProviderMark provider={provider} size={20} />
      </View>
      <View className="gap-2">
        <Skeleton className="h-3 w-11/12" />
        <Skeleton className="h-3 w-3/4" />
      </View>
      <Skeleton className="min-h-0 flex-1 rounded-xl" />
    </View>
  );
};
