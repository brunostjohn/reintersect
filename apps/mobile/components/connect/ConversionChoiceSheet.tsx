import type { ConnectConversionChoice } from "@reintersect/effect/schema/connect";
import type { CurrentConversion } from "./types";
import { m } from "@reintersect/copy/messages";
import { Button, cn, Text } from "@reintersect/ui-react-native";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";
import { eq } from "@/lib/effect/client";
import { ConnectRPCClient } from "@/lib/effect/rpc";
import { haptics } from "@/lib/haptics";
import { keepLastWordsTogether } from "@/lib/noOrphan";
import { showToast } from "@/lib/toast";
import { keepHyphenatedWords } from "@/lib/wordFit";
import { ConversionChoiceGlyph } from "./ConversionChoiceGlyph";
import {
  CONVERSION_CHOICES,
  CONVERSION_COPY,
  conversionChoiceFailureLine,
  conversionChoiceLabel,
} from "./conversionTransition";

export interface ConversionChoiceSheetProps {
  open: boolean;
  initialChoice: ConnectConversionChoice;
  conversion: CurrentConversion;
  deadline: string;
  onClose: () => void;
}

interface ChoiceOptionProps {
  choice: ConnectConversionChoice;
  conversion: CurrentConversion;
  selected: boolean;
  disabled: boolean;
  separator: boolean;
  onSelect: (choice: ConnectConversionChoice) => void;
}

const ChoiceOption = ({
  choice,
  conversion,
  selected,
  disabled,
  separator,
  onSelect,
}: ChoiceOptionProps) => {
  const copy = CONVERSION_COPY[conversion.provider];
  const label = conversionChoiceLabel(choice, conversion.provider);
  const body =
    choice === "reintersect"
      ? copy.switchBody({ channel: conversion.channel })
      : copy.stayBody({ channel: conversion.channel });

  return (
    <Pressable
      testID={`connectConversionOption-${choice}`}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityHint={body}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={() => {
        haptics.select();
        onSelect(choice);
      }}
      className={cn(
        "flex-row items-start gap-3 px-3 py-3",
        selected && "bg-muted/60",
        separator && "border-border/70 border-t",
      )}
    >
      <View className="h-5 justify-center">
        <View
          className={cn(
            "size-4 items-center justify-center rounded-full border",
            selected ? "border-foreground" : "border-foreground/30",
          )}
        >
          {selected ? <View className="size-2 rounded-full bg-foreground" /> : null}
        </View>
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="h-5 flex-row items-center gap-1.5">
          <ConversionChoiceGlyph choice={choice} provider={conversion.provider} size={14} />
          <Text className="font-medium text-[15px] leading-5">{label}</Text>
        </View>
        <Text className="text-[13px] text-muted-foreground leading-5">
          {keepLastWordsTogether(keepHyphenatedWords(body))}
        </Text>
      </View>
    </Pressable>
  );
};

export const ConversionChoiceSheet = ({
  open,
  initialChoice,
  conversion,
  deadline,
  onClose,
}: ConversionChoiceSheetProps) => {
  const [selected, setSelected] = useState(initialChoice);
  const [wasOpen, setWasOpen] = useState(open);
  const copy = CONVERSION_COPY[conversion.provider];
  const choose = useMutation(
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (choice: ConnectConversionChoice) {
        const client = yield* ConnectRPCClient;
        return yield* client.ChooseConversionPath({ choice, peerId: conversion.peerId });
      }),
      onSuccess: (_result: unknown, choice: ConnectConversionChoice) => {
        showToast({
          kind: "success",
          title:
            choice === "reintersect"
              ? copy.switched({ channel: conversion.channel })
              : copy.stayed(),
        });
        onClose();
      },
    }),
  );

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSelected(initialChoice);
  }

  const pending = choose.isPending;
  const failure = choose.error ? conversionChoiceFailureLine(choose.error) : undefined;
  const close = () => {
    if (pending) return;
    choose.reset();
    onClose();
  };

  return (
    <GlassSheet open={open} onClose={close} testID="connectConversionSheet">
      <ScrollView contentContainerClassName="gap-3 px-4 pb-6">
        <View className="gap-1">
          <Text accessibilityRole="header" className="font-semibold text-headline">
            {m.connect_conversion_choice_title()}
          </Text>
          <Text className="text-[15px] text-muted-foreground leading-5">
            {keepLastWordsTogether(
              keepHyphenatedWords(copy.description({ channel: conversion.channel })),
            )}
          </Text>
        </View>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={m.connect_conversion_choice_options_label()}
          className="overflow-hidden rounded-xl border border-border/70"
          style={{ borderCurve: "continuous" }}
        >
          {CONVERSION_CHOICES.map((choice, index) => (
            <ChoiceOption
              key={choice}
              choice={choice}
              conversion={conversion}
              selected={selected === choice}
              disabled={pending}
              separator={index > 0}
              onSelect={setSelected}
            />
          ))}
        </View>
        <Text className="text-[13px] text-muted-foreground leading-5">
          {copy.defaultNote({ deadline })}
        </Text>
        {failure === undefined ? null : (
          <Text accessibilityRole="alert" className="text-[13px] text-destructive leading-5">
            {failure}
          </Text>
        )}
        <View className="gap-2 pt-1">
          <Button
            testID="connectConversionConfirm"
            variant="brand"
            disabled={pending}
            accessibilityState={{ busy: pending, disabled: pending }}
            onPress={() => choose.mutate(selected)}
          >
            {pending ? <ActivityIndicator color="#FFFFFF" /> : null}
            <Text>{conversionChoiceLabel(selected, conversion.provider)}</Text>
          </Button>
          <Button variant="outline" disabled={pending} onPress={close}>
            <Text>{m.common_actions_cancel()}</Text>
          </Button>
        </View>
      </ScrollView>
    </GlassSheet>
  );
};
