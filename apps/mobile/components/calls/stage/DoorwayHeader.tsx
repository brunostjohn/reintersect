import type { CallPerson } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { hslWithAlpha, Text } from "@reintersect/ui-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CallFaces } from "@/components/calls/CallFaces";
import { SHEET_ACTION_SIZE, SheetActionButton } from "@/components/native/SheetHeader";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";

const FACE_LIMIT = 3;
const FACE_SIZE = 20;
const SCRIM_OVERHANG = 32;
const SCRIM_STOPS = [0, 0.35, 0.7, 1] as const;
const SIDE_CLEARANCE = 60;
const TEXT_SHADOW = { textShadowOffset: { height: 1, width: 0 }, textShadowRadius: 3 };
const LIGHT_GLASS_EDGE = {
  borderRadius: SHEET_ACTION_SIZE / 2,
  boxShadow: "0 0 0 0.5px rgba(9, 9, 11, 0.1), 0 4px 16px rgba(9, 9, 11, 0.08)",
};

export interface DoorwayHeaderProps {
  emoji: string;
  title: string;
  subtitle: string | null;
  showTitle: boolean;
  people: readonly CallPerson[];
  line: string;
  scrim: boolean;
  onClose: () => void;
}

export const DoorwayHeader = ({
  emoji,
  title,
  subtitle,
  showTitle,
  people,
  line,
  scrim,
  onClose,
}: DoorwayHeaderProps) => {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const legible = { ...TEXT_SHADOW, textShadowColor: hslWithAlpha(theme.background, 0.9) };

  return (
    <View style={{ paddingTop: insets.top + 4 }} className="px-4 pb-3">
      {scrim ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { bottom: -SCRIM_OVERHANG }]}>
          <View
            style={{ backgroundColor: hslWithAlpha(theme.background, 0.8), height: insets.top }}
          />
          <LinearGradient
            colors={[
              hslWithAlpha(theme.background, 0.8),
              hslWithAlpha(theme.background, 0.8),
              hslWithAlpha(theme.background, 0.4),
              hslWithAlpha(theme.background, 0),
            ]}
            locations={SCRIM_STOPS}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}

      <View
        className="absolute left-4"
        style={[{ top: insets.top + 4 }, scheme === "light" && LIGHT_GLASS_EDGE]}
      >
        <SheetActionButton
          kind="cancel"
          action={{ label: m.common_actions_close(), onPress: onClose, testID: "doorwayClose" }}
        />
      </View>

      <View
        className="min-h-11 items-center justify-center gap-2"
        style={{ marginHorizontal: SIDE_CLEARANCE }}
      >
        {showTitle ? (
          <View className="max-w-full items-center">
            <View className="max-w-full flex-row items-center gap-2">
              {emoji === "" ? null : (
                <Text accessibilityElementsHidden className="text-[15px]">
                  {emoji}
                </Text>
              )}
              <Text
                accessibilityRole="header"
                numberOfLines={2}
                className="shrink text-center font-semibold text-[16px] text-foreground leading-[21px]"
                style={legible}
              >
                {title}
              </Text>
            </View>
            {subtitle === null ? null : (
              <Text
                numberOfLines={1}
                className="text-[12px] text-muted-foreground leading-4"
                style={legible}
              >
                {subtitle}
              </Text>
            )}
          </View>
        ) : null}

        <View
          accessibilityLiveRegion="polite"
          className="max-w-full flex-row items-center justify-center gap-2"
        >
          {showTitle ? <CallFaces people={people.slice(0, FACE_LIMIT)} size={FACE_SIZE} /> : null}
          <Text
            className="shrink text-center text-[13px] text-foreground leading-5"
            style={legible}
          >
            {line}
          </Text>
        </View>
      </View>
    </View>
  );
};
