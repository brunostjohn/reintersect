import type { ReactNode } from "react";
import type { TextProps } from "react-native";
import type { FitPhase } from "@/lib/wordFit";
import { cn, Text } from "@reintersect/ui-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useWordFit } from "@/hooks/useWordFit";
import { ELLIPSIS } from "@/lib/wordFit";

const HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

const OVERLAY = { position: "absolute", top: 0, left: 0, right: 0 } as const;

const PROBE = { position: "absolute", top: 0, left: 0, opacity: 0 } as const;

const SETTLED_FIT_LIMIT = 200;

interface SettledFit {
  readonly width: number;
  readonly phase: FitPhase;
}

const settledFits = new Map<string, SettledFit>();

const rememberFit = (key: string, fit: SettledFit) => {
  settledFits.delete(key);
  settledFits.set(key, fit);
  if (settledFits.size <= SETTLED_FIT_LIMIT) return;

  const oldest = settledFits.keys().next();
  if (!oldest.done) settledFits.delete(oldest.value);
};

const settledPhase = (phase: FitPhase) =>
  phase.kind === "fits" || phase.kind === "cut" || phase.kind === "overflow";

export interface WordFitTextProps extends Omit<TextProps, "children" | "numberOfLines"> {
  text: string;
  numberOfLines: number;
  containerClassName?: string;
  fallback?: string;
  hug?: boolean;
  fitKey?: string;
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
    className={cn(containerClassName, "shrink-0")}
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

interface CachedWordFitOptions {
  readonly text: string;
  readonly numberOfLines: number;
  readonly cutting: boolean;
  readonly fitKey: string | undefined;
}

const useCachedWordFit = ({ text, numberOfLines, cutting, fitKey }: CachedWordFitOptions) => {
  const cacheKey =
    fitKey === undefined ? undefined : `${fitKey}:${numberOfLines}:${cutting}:${text}`;
  const cached = cacheKey === undefined ? undefined : settledFits.get(cacheKey);
  const [width, setWidth] = useState(cached?.width);
  const seed = cached !== undefined && cached.width === width ? cached.phase : undefined;
  const fit = useWordFit({ text, numberOfLines, width, cutting, seed });
  const { phase } = fit;
  const settled = settledPhase(phase);

  useEffect(() => {
    if (cacheKey === undefined || width === undefined || !settled || phase === seed) return;
    rememberFit(cacheKey, { width, phase });
  }, [cacheKey, phase, seed, settled, width]);

  return { width, setWidth, phase, fit };
};

export const WordFitText = ({
  text,
  numberOfLines,
  containerClassName,
  fallback,
  hug = false,
  fitKey,
  renderSlice,
  style,
  testID,
  accessibilityLabel,
  ...textProps
}: WordFitTextProps) => {
  const { width, setWidth, phase, fit } = useCachedWordFit({
    text,
    numberOfLines,
    cutting: fallback === undefined,
    fitKey,
  });
  const slice = (end?: number) => (renderSlice ? renderSlice(end) : text.slice(0, end));
  const cut = phase.kind === "cut" ? phase.cut : undefined;
  const replaced = cut !== undefined || (phase.kind === "overflow" && fallback !== undefined);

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
