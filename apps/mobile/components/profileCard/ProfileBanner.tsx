// i18n-ignore-file: SVG path data
import type { ReactNode } from "react";
import type { LayoutChangeEvent } from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";
import { MEMBER_BANNER_ASPECT } from "@reintersect/effect/schema";
import { RemoteImage } from "@reintersect/ui-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { useResolvedScheme } from "@/hooks/useTheme";
import { memberBannerUri, profileTint } from "./memberProfile";

const AVATAR_RADIUS = 32;
const CUTOUT_RADIUS = 36;
const MASK_FILL = "#000";

interface BannerMaskOptions {
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
}

const bannerMaskPath = ({ width, height, centerX }: BannerMaskOptions) => {
  const arc = `a${CUTOUT_RADIUS} ${CUTOUT_RADIUS} 0 1 0`;

  return `M0 0H${width}V${height}H0Z M${centerX - CUTOUT_RADIUS} ${height}${arc} ${2 * CUTOUT_RADIUS} 0${arc} ${-2 * CUTOUT_RADIUS} 0Z`;
};

interface BannerSize {
  readonly width: number;
  readonly height: number;
}

export interface ProfileBannerProps {
  bannerImage: string;
  bannerAccent: string | null;
  gutter: number;
  onError?: () => void;
  children: ReactNode;
}

export const ProfileBanner = ({
  bannerImage,
  bannerAccent,
  gutter,
  onError,
  children,
}: ProfileBannerProps) => {
  const scheme = useResolvedScheme();
  const headers = useAuthHeaders();
  const [size, setSize] = useState<BannerSize | null>(null);
  const { accent, tint } = profileTint(bannerAccent, scheme);

  const measure = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (size === null || size.width !== width || size.height !== height) {
      setSize({ width, height });
    }
  };

  return (
    <View className="relative">
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={{ aspectRatio: MEMBER_BANNER_ASPECT, backgroundColor: tint }} />
        <LinearGradient colors={[tint, `${tint}00`]} style={styles.fade} />
      </View>
      <View style={{ aspectRatio: MEMBER_BANNER_ASPECT }} onLayout={measure}>
        {size === null ? null : (
          <MaskedView
            style={StyleSheet.absoluteFill}
            maskElement={
              <Svg width={size.width} height={size.height}>
                <Path
                  d={bannerMaskPath({ ...size, centerX: gutter + AVATAR_RADIUS })}
                  fill={MASK_FILL}
                  fillRule="evenodd"
                />
              </Svg>
            }
          >
            <View style={[StyleSheet.absoluteFill, { backgroundColor: accent }]}>
              <RemoteImage
                source={{ uri: memberBannerUri(bannerImage), headers }}
                contentFit="cover"
                transition={150}
                style={StyleSheet.absoluteFill}
                accessibilityIgnoresInvertColors
                onError={onError}
              />
            </View>
          </MaskedView>
        )}
      </View>
      {children}
    </View>
  );
};

const styles = StyleSheet.create({ fade: { flex: 1 } });
