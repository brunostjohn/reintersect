import type { ConnectConversionChoice } from "@reintersect/effect/schema/connect";
import { m } from "@reintersect/copy/messages";
import { Button, cn, Text } from "@reintersect/ui-react-native";
import { Hourglass, Signpost } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { keepLastWordsTogether } from "@/lib/noOrphan";
import { keepHyphenatedWords } from "@/lib/wordFit";
import { ConversionChoiceGlyph } from "./ConversionChoiceGlyph";
import { ConversionChoiceSheet } from "./ConversionChoiceSheet";
import {
  CONVERSION_CHOICES,
  CONVERSION_COPY,
  conversionChoiceLabel,
  conversionDeadlineLabel,
} from "./conversionTransition";
import { useConversionTransition } from "./useConversionTransition";

const URGENT_ICON = { dark: "#fbbf24", light: "#d97706" } as const;

export const ConversionTransitionBanner = () => {
  const conversion = useConversionTransition();
  const scheme = useResolvedScheme();
  const [choosing, setChoosing] = useState<ConnectConversionChoice>();

  if (conversion === undefined) return null;

  const urgent = conversion.phase !== "open";
  const deadline = conversionDeadlineLabel(conversion);
  const copy = CONVERSION_COPY[conversion.provider];

  return (
    <View className="mx-4 mt-3">
      <View
        testID="connectConversionBanner"
        className="gap-3 rounded-xl border border-border bg-background px-3 py-3"
        style={{ borderCurve: "continuous" }}
      >
        <View className="flex-row items-start gap-2.5">
          <View className="h-5 justify-center">
            {urgent ? (
              <Icon icon={Hourglass} size={16} color={URGENT_ICON[scheme]} />
            ) : (
              <Icon icon={Signpost} size={16} tone="secondary" />
            )}
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text accessibilityRole="header" className="font-medium text-[15px] leading-5">
              {keepLastWordsTogether(
                keepHyphenatedWords(copy.title({ channel: conversion.channel })),
              )}
            </Text>
            <Text className="text-[13px] text-muted-foreground leading-5">
              <Text
                className={cn(
                  "text-[13px] leading-5",
                  urgent ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                {m.connect_conversion_transition_deadline({ deadline })}
              </Text>{" "}
              {keepLastWordsTogether(keepHyphenatedWords(copy.fallback()))}
            </Text>
          </View>
        </View>
        <View className="flex-row flex-wrap gap-2 pl-[26px]">
          {CONVERSION_CHOICES.map((choice) => (
            <Button
              key={choice}
              testID={`connectConversionChoice-${choice}`}
              variant="outline"
              size="sm"
              onPress={() => {
                haptics.select();
                setChoosing(choice);
              }}
            >
              <ConversionChoiceGlyph choice={choice} provider={conversion.provider} size={14} />
              <Text>{conversionChoiceLabel(choice, conversion.provider)}</Text>
            </Button>
          ))}
        </View>
      </View>
      <ConversionChoiceSheet
        open={choosing !== undefined}
        initialChoice={choosing ?? "reintersect"}
        conversion={conversion}
        deadline={deadline}
        onClose={() => setChoosing(undefined)}
      />
    </View>
  );
};
