import type { ModelDetails } from "@reintersect/effect/schema";
import type { ModelMenuStatus, ModelProvider } from "@/components/models/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronDown, ChevronsUpDown } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { modelMenuItems, reverseForBottomAnchor } from "@/components/models/modelMenuItems";
import { modelLeafLabel } from "@/components/models/modelMenuTree";
import { Icon, useIconColor } from "@/components/native/Icon";
import {
  PRESENCE_EASE,
  PRESENCE_FAST_MS,
  presenceFadeIn,
  presenceFadeOut,
} from "@/components/native/presenceMotion";

interface ModelQueryState {
  data?: unknown;
  isPending: boolean;
  isError: boolean;
}

export const modelMenuStatus = ({ data, isPending, isError }: ModelQueryState): ModelMenuStatus => {
  if (data !== undefined) return "ready";
  if (isPending) return "loading";
  if (isError) return "error";
  return "ready";
};

export type ModelPickerAppearance = "chip" | "field" | "pill";

export const MODEL_PICKER_CLASSES: Record<ModelPickerAppearance, string> = {
  chip: "h-8 min-w-0 shrink flex-row items-center gap-1.5 rounded-full px-2 active:bg-accent",
  field: "h-11 flex-row items-center gap-2.5 rounded-md border border-input px-3 active:bg-accent",
  pill: "h-9 max-w-52 flex-row items-center gap-2 rounded-md bg-secondary px-2.5",
};

const LABEL_CLASSES: Record<ModelPickerAppearance, string> = {
  chip: "font-medium text-[15px] text-foreground",
  field: "min-w-0 flex-1 font-sans text-[16px] text-foreground",
  pill: "font-medium text-[13px] text-secondary-foreground",
};

export interface ModelPickerProps {
  status: ModelMenuStatus;
  models: readonly ModelDetails[];
  model: ModelDetails | undefined;
  provider?: ModelProvider | null;
  fallbackLabel?: string;
  appearance?: ModelPickerAppearance;
  showProviderIcon?: boolean;
  testID?: string;
  onSelectModel: (model: ModelDetails) => void;
  onRetry: () => void;
}

interface StatusTriggerProps {
  status: ModelMenuStatus;
  appearance: ModelPickerAppearance;
  onRetry: () => void;
}

const LABEL_SIZER = { height: 0, overflow: "hidden" } as const;
const STATUS_LABEL_CLASS = "text-[15px] text-muted-foreground";

export const StatusTrigger = ({ status, appearance, onRetry }: StatusTriggerProps) => {
  const spinnerColor = useIconColor("secondary");
  const reduceMotion = useReducedMotion();
  const loading = status === "loading";
  const loadingLabel = m.agents_model_menu_loading();
  const unavailableLabel = m.agents_model_menu_unavailable();
  const failed = useSharedValue(loading ? 0 : 1);
  const loadingStyle = useAnimatedStyle(() => ({ opacity: 1 - failed.get() }));
  const unavailableStyle = useAnimatedStyle(() => ({ opacity: failed.get() }));

  useEffect(() => {
    failed.set(withTiming(loading ? 0 : 1, { duration: PRESENCE_FAST_MS, easing: PRESENCE_EASE }));
  }, [failed, loading]);

  return (
    <Animated.View className="min-w-0 shrink" exiting={presenceFadeOut(reduceMotion)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={loading ? loadingLabel : unavailableLabel}
        accessibilityState={{ disabled: loading, busy: loading }}
        disabled={loading}
        onPress={onRetry}
        className={MODEL_PICKER_CLASSES[appearance]}
      >
        <Animated.View style={loadingStyle}>
          <ActivityIndicator
            size="small"
            color={spinnerColor}
            animating={loading}
            hidesWhenStopped={false}
          />
        </Animated.View>
        <View className="min-w-0 shrink">
          <View style={LABEL_SIZER}>
            <Text numberOfLines={1} className={STATUS_LABEL_CLASS}>
              {loadingLabel}
            </Text>
            <Text numberOfLines={1} className={STATUS_LABEL_CLASS}>
              {unavailableLabel}
            </Text>
          </View>
          <Animated.View style={loadingStyle}>
            <Text numberOfLines={1} className={STATUS_LABEL_CLASS}>
              {loadingLabel}
            </Text>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, unavailableStyle]}>
            <Text numberOfLines={1} className={STATUS_LABEL_CLASS}>
              {unavailableLabel}
            </Text>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
};

export const ModelPicker = ({
  status,
  models,
  model,
  provider,
  fallbackLabel,
  appearance = "chip",
  showProviderIcon = true,
  testID = "agentModelMenu",
  onSelectModel,
  onRetry,
}: ModelPickerProps) => {
  const reduceMotion = useReducedMotion();
  const [readyAtMount] = useState(status === "ready");

  if (status !== "ready")
    return <StatusTrigger status={status} appearance={appearance} onRetry={onRetry} />;
  if (models.length === 0) return null;

  const label = model ? modelLeafLabel(model) : (fallbackLabel ?? m.agents_model_menu_label());
  const field = appearance === "field";
  const brandProvider = showProviderIcon ? (model?.provider ?? provider) : undefined;
  const items = modelMenuItems({ models, selected: model, onSelectModel });
  const anchoredBelow = appearance === "chip";

  return (
    <NativeDropdown
      label={m.agents_model_menu_label()}
      items={anchoredBelow ? reverseForBottomAnchor(items) : items}
    >
      <Animated.View
        testID={testID}
        entering={readyAtMount ? undefined : presenceFadeIn(reduceMotion, PRESENCE_FAST_MS)}
        accessibilityRole="button"
        accessibilityLabel={m.agents_model_menu_label()}
        accessibilityValue={{ text: label }}
        className={MODEL_PICKER_CLASSES[appearance]}
      >
        {brandProvider ? (
          <BrandLogo name={MODEL_PROVIDER_BRANDS[brandProvider]} size={field ? 16 : 14} />
        ) : null}
        <Text numberOfLines={1} className={cn("shrink", LABEL_CLASSES[appearance])}>
          {label}
        </Text>
        {appearance === "pill" ? (
          <Icon icon={ChevronDown} size={16} tone="secondary" />
        ) : (
          <Icon icon={ChevronsUpDown} size={field ? 16 : 13} tone="secondary" />
        )}
      </Animated.View>
    </NativeDropdown>
  );
};
