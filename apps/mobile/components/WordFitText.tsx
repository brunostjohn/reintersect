import type { ReactNode } from "react";
import type { TextProps } from "react-native";
import { Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useWordFit } from "@/hooks/useWordFit";
import { ELLIPSIS } from "@/lib/wordFit";

const HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

const OVERLAY = { position: "absolute", top: 0, left: 0, right: 0 } as const;

const PROBE = { position: "absolute", top: 0, left: 0, opacity: 0 } as const;

export interface WordFitTextProps extends Omit<TextProps, "children" | "numberOfLines"> {
  text: string;
  numberOfLines: number;
  containerClassName?: string;
  fallback?: string;
  hug?: boolean;
  renderSlice?: (end: number | undefined) => ReactNode;
}

interface HuggedTextProps extends Omit<TextProps, "children"> {
  text: string;
  containerClassName?: string;
  onWidth: (width: number) => void;
  children: ReactNode;
}

const HuggedText = ({
  text,
  containerClassName,
  onWidth,
  accessibilityLabel,
  children,
  ...textProps
}: HuggedTextProps) => (
  <View
    className={containerClassName}
    onLayout={(event) => onWidth(event.nativeEvent.layout.width)}
  >
    <Text {...textProps} accessibilityLabel={accessibilityLabel ?? text}>
      {children}
    </Text>
  </View>
);

const growWidth = (current: number | undefined, next: number) => Math.max(current ?? 0, next);

interface ProbeTextProps extends Omit<TextProps, "children"> {
  end: number | undefined;
  width: number | undefined;
  children: ReactNode;
}

const ProbeText = ({ end, width, style, children, ...textProps }: ProbeTextProps) => (
  <Text {...textProps} {...HIDDEN} pointerEvents="none" style={[style, PROBE, { width }]}>
    {children}
    {end === undefined ? null : ELLIPSIS}
  </Text>
);

export const WordFitText = ({
  text,
  numberOfLines,
  containerClassName,
  fallback,
  hug = false,
  renderSlice,
  style,
  testID,
  accessibilityLabel,
  ...textProps
}: WordFitTextProps) => {
  const [width, setWidth] = useState<number>();
  const fit = useWordFit({ text, numberOfLines, width, cutting: fallback === undefined });
  const slice = (end?: number) => (renderSlice ? renderSlice(end) : text.slice(0, end));
  const cut = fit.phase.kind === "cut" ? fit.phase.cut : undefined;
  const replaced = cut !== undefined || (fit.phase.kind === "overflow" && fallback !== undefined);
  if (hug && cut !== undefined) {
    return (
      <HuggedText
        {...textProps}
        containerClassName={containerClassName}
        text={text}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        numberOfLines={numberOfLines}
        style={style}
        onWidth={(next) => setWidth((current) => growWidth(current, next))}
      >
        {slice(cut)}
        {ELLIPSIS}
      </HuggedText>
    );
  }

  return (
    <View
      className={containerClassName}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Text
        {...textProps}
        {...(replaced ? HIDDEN : {})}
        testID={replaced ? undefined : testID}
        accessibilityLabel={accessibilityLabel}
        numberOfLines={numberOfLines}
        style={[style, replaced && { opacity: 0 }]}
      >
        {slice()}
      </Text>
      {replaced ? (
        <Text
          {...textProps}
          testID={testID}
          accessibilityLabel={accessibilityLabel ?? text}
          numberOfLines={numberOfLines}
          style={[style, OVERLAY]}
        >
          {cut === undefined ? fallback : slice(cut)}
          {cut === undefined ? null : ELLIPSIS}
        </Text>
      ) : null}
      {fit.probe === undefined ? null : (
        <ProbeText
          {...textProps}
          key={fit.probe.key}
          end={fit.probe.end}
          width={width}
          style={style}
          onTextLayout={fit.onProbeLayout}
        >
          {slice(fit.probe.end)}
        </ProbeText>
      )}
    </View>
  );
};
