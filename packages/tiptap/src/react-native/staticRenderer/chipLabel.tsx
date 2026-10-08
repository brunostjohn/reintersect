import type { TextLayoutEvent } from "react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { View } from "react-native";

const ELLIPSIS = "…";
const ELLIPSIS_ROOM = 16;

const TRIM_MEASURER_STYLE = { right: ELLIPSIS_ROOM } as const;

interface LabelFit {
  label: string;
  text?: string;
  overflows?: boolean;
}

export interface ChipLabelProps {
  label: string;
  className?: string;
}

export const ChipLabel = ({ label, className }: ChipLabelProps) => {
  const [fit, setFit] = useState<LabelFit>({ label });
  const current = fit.label === label ? fit : { label };
  const measuring = current.text === undefined;

  const onFitLayout = ({ nativeEvent }: TextLayoutEvent) => {
    const overflows = nativeEvent.lines.length > 1;
    if (overflows === current.overflows) return;
    setFit(overflows ? { label, overflows } : { label, text: label, overflows });
  };

  const onTrimLayout = ({ nativeEvent }: TextLayoutEvent) => {
    const [first, second] = nativeEvent.lines;
    const prefix = first && second ? first.text.trimEnd() : "";
    setFit({ label, overflows: true, text: prefix ? `${prefix}${ELLIPSIS}` : label });
  };

  return (
    <View className="shrink">
      <Text numberOfLines={1} className={className}>
        {current.text ?? label}
      </Text>
      {measuring ? (
        <Text
          aria-hidden
          className={cn(className, "absolute top-0 right-0 left-0 opacity-0")}
          onTextLayout={onFitLayout}
        >
          {label}
        </Text>
      ) : null}
      {measuring && current.overflows ? (
        <Text
          aria-hidden
          className={cn(className, "absolute top-0 left-0 opacity-0")}
          style={TRIM_MEASURER_STYLE}
          onTextLayout={onTrimLayout}
        >
          {label}
        </Text>
      ) : null}
    </View>
  );
};
