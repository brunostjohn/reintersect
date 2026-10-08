import type { ComponentProps } from "react";
import type { ToolkitLogoBounds } from "@/components/brand/ToolkitLogoProfiler";
import MaskedView from "@react-native-masked-view/masked-view";
import { RemoteImage } from "@reintersect/ui-react-native";
import { Blocks } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { FULL_BOUNDS, useToolkitLogoProfile } from "@/components/brand/ToolkitLogoProfiler";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { API_URL } from "@/lib/constants";

const INK_SPAN = 0.72;

export const toolkitLogoUrl = (slug: string) =>
  `${API_URL}/toolkit-logo/${encodeURIComponent(slug)}?v=2`;

export interface ToolkitLogoProps {
  slug: string;
  size?: number;
}

const FILL = { height: "100%", width: "100%" } as const;

interface LogoImageProps {
  slug: string;
  style: ComponentProps<typeof RemoteImage>["style"];
  onError?: () => void;
}

const LogoImage = ({ slug, style, onError }: LogoImageProps) => (
  <RemoteImage
    source={{ uri: toolkitLogoUrl(slug) }}
    recyclingKey={slug}
    style={style}
    contentFit="contain"
    onError={onError}
  />
);

const artworkFrame = (bounds: ToolkitLogoBounds, inkSpan: number, size: number) => {
  const scale = inkSpan / Math.max(bounds.width, bounds.height);
  return {
    height: scale * size,
    left: (0.5 - scale * (bounds.x + bounds.width / 2)) * size,
    position: "absolute" as const,
    top: (0.5 - scale * (bounds.y + bounds.height / 2)) * size,
    width: scale * size,
  };
};

export const ToolkitLogo = ({ slug, size = 24 }: ToolkitLogoProps) => {
  const theme = useTheme();
  const profile = useToolkitLogoProfile(slug);
  const [failedSlug, setFailedSlug] = useState<string>();
  const tile = profile?.kind === "tile";
  const frame = tile
    ? artworkFrame(FULL_BOUNDS, 1, size)
    : artworkFrame(profile?.bounds ?? FULL_BOUNDS, INK_SPAN, size);
  const plate = { borderCurve: "continuous", borderRadius: size / 4 } as const;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="overflow-hidden bg-card"
      style={[plate, { height: size, width: size }]}
    >
      {failedSlug === slug ? (
        <View style={artworkFrame(FULL_BOUNDS, INK_SPAN, size)}>
          <Icon icon={Blocks} size={Math.round(size * INK_SPAN)} tone="secondary" />
        </View>
      ) : null}
      {failedSlug !== slug && profile?.kind === "mono" ? (
        <MaskedView style={frame} maskElement={<LogoImage slug={slug} style={FILL} />}>
          <View style={[FILL, { backgroundColor: theme.foreground }]} />
        </MaskedView>
      ) : null}
      {failedSlug !== slug && profile?.kind !== "mono" ? (
        <LogoImage slug={slug} style={frame} onError={() => setFailedSlug(slug)} />
      ) : null}
      <View
        pointerEvents="none"
        className="absolute inset-0 border border-black/10 dark:border-white/15"
        style={plate}
      />
    </View>
  );
};
