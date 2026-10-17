import type { SearchBarReplica, SearchGlassSwiftUI } from "@/components/tabBar/SearchGlassContent";
import type { SearchGlassStage } from "@/components/tabBar/types";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { useId } from "react";
import { Image, Platform, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SearchGlassContent } from "@/components/tabBar/SearchGlassContent";
import {
  SEARCH_MORPH_SPRING,
  searchCoverTop,
  searchGlassShapes,
} from "@/components/tabBar/searchMorphFrames";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { loadOptionalModule } from "@/lib/optionalNativeModule";
import { hslWithAlpha } from "@/lib/theme";

type GlassModule = typeof import("expo-glass-effect");

const CAPSULE_ALPHA = { dark: 0.12, light: 0.08 };

const SwiftUI: SearchGlassSwiftUI | null =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoUI", () => {
        const glass = require("expo-glass-effect") as GlassModule;
        if (!glass.isLiquidGlassAvailable()) return null;
        return {
          modifiers: require("@expo/ui/swift-ui/modifiers"),
          ui: require("@expo/ui/swift-ui"),
        };
      })
    : null;

export const SEARCH_GLASS_MORPH_AVAILABLE = SwiftUI !== null;

export interface SearchGlassMorphProps {
  readonly stage: SearchGlassStage;
  readonly motion: number;
  readonly shown: boolean;
  readonly covering: boolean;
  readonly closing: boolean;
  readonly revealing: boolean;
  readonly handing: boolean;
  readonly fieldText: string;
  readonly returnIcon: NativeIconName;
  readonly returnSlot: number;
  readonly slotWidth: number;
  readonly replica: SearchBarReplica;
}

interface SearchGlassHostProps extends SearchGlassMorphProps {
  readonly swiftUI: SearchGlassSwiftUI;
}

const SearchGlassHost = ({
  swiftUI,
  stage,
  motion,
  shown,
  covering,
  closing,
  revealing,
  handing,
  fieldText,
  returnIcon,
  returnSlot,
  slotWidth,
  replica,
}: SearchGlassHostProps) => {
  const namespace = useId();
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const { bottom: safeBottom } = useSafeAreaInsets();
  const { GlassEffectContainer, Host, Namespace, Rectangle, ZStack } = swiftUI.ui;
  const {
    Animation,
    animation,
    clipShape,
    foregroundStyle,
    frame,
    glassEffect,
    glassEffectId,
    opacity,
    padding,
  } = swiftUI.modifiers;
  const shapes = searchGlassShapes({
    stage,
    windowWidth: width,
    windowHeight: height,
    safeBottom,
  });
  const coverTop = searchCoverTop(shapes);
  const lead = {
    glyph: Image.resolveAssetSource(NATIVE_ICONS[returnIcon])?.uri,
    slot: returnSlot,
    slotWidth,
    capsuleColor: hslWithAlpha(theme.foreground, CAPSULE_ALPHA[scheme]),
    closing,
    revealing,
    handing,
  };
  const full = frame({ width, height, alignment: "topLeading" });
  const spring = animation(Animation.spring(SEARCH_MORPH_SPRING), motion);

  return (
    <Host
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      colorScheme={scheme}
      ignoreSafeArea="all"
    >
      <ZStack alignment="topLeading" modifiers={[full, opacity(Number(shown))]}>
        {covering ? (
          <Rectangle
            modifiers={[
              foregroundStyle(theme.background),
              frame({ width, height: height - coverTop }),
              padding({ top: coverTop }),
              full,
              spring,
            ]}
          />
        ) : null}
        <Namespace id={namespace}>
          <GlassEffectContainer modifiers={[spring]}>
            <ZStack alignment="topLeading" modifiers={[full]}>
              {shapes.map((shape) => (
                <ZStack
                  key={shape.id}
                  alignment="leading"
                  modifiers={[
                    frame({ width: shape.width, height: shape.height, alignment: "leading" }),
                    clipShape("capsule"),
                    glassEffect({ glass: { variant: "regular" }, shape: "capsule" }),
                    glassEffectId(shape.id, namespace),
                    padding({ leading: shape.x, top: shape.y }),
                    full,
                  ]}
                >
                  <SearchGlassContent
                    swiftUI={swiftUI}
                    shape={shape}
                    stage={stage}
                    motion={motion}
                    scheme={scheme}
                    fieldText={fieldText}
                    lead={lead}
                    replica={replica}
                  />
                </ZStack>
              ))}
            </ZStack>
          </GlassEffectContainer>
        </Namespace>
      </ZStack>
    </Host>
  );
};

export const SearchGlassMorph = (props: SearchGlassMorphProps) =>
  SwiftUI ? <SearchGlassHost swiftUI={SwiftUI} {...props} /> : null;
