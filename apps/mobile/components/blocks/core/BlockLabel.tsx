import type { LabelRole } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ComponentRef, ReactNode, RefObject } from "react";
import type { LayoutChangeEvent, TextLayoutEvent } from "react-native";
import type { BlockTypeRole } from "./type";
import { labelPolicy } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text, Tooltip } from "@reintersect/ui-react-native";
import { Array } from "effect";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import {
  clampBand,
  LABEL_TYPE_ROLE,
  overflowKeyOf,
  rememberedOverflow,
  rememberOverflow,
  toggleState,
} from "./clampBand";
import { useBlockLive } from "./live";
import { ShowMore, ShowMoreHostContext } from "./ShowMore";
import { useBlockWidth } from "./width";

type TooltipTrigger = ComponentRef<typeof Tooltip.Trigger>;

type RevealHandle = RefObject<(() => void) | undefined>;

const UNSEEN_RUN = /[\s…]/gu;

const visibleLength = (text: string) => text.replace(UNSEEN_RUN, "").length;

interface ClampOptions {
  readonly lines: ReadonlyArray<{ readonly text: string }>;
  readonly max: number;
  readonly text: string | undefined;
}

const isClamped = ({ lines, max, text }: ClampOptions) =>
  lines.length > max ||
  (text !== undefined &&
    lines.length === max &&
    visibleLength(
      Array.join(
        Array.map(lines, (line) => line.text),
        "",
      ),
    ) < visibleLength(text));

export const LabelRevealContext = createContext<RevealHandle | undefined>(undefined);

export const useLabelReveal = () => {
  const live = useBlockLive();
  const reveal = useRef<() => void>(undefined);

  return useMemo(
    () => ({ reveal, onLongPress: live ? () => reveal.current?.() : undefined }),
    [live],
  );
};

const useTooltipTrigger = (active: boolean) => {
  const host = useContext(LabelRevealContext);
  const trigger = useRef<TooltipTrigger>(null);
  const open = useCallback(() => trigger.current?.open(), []);

  useEffect(() => {
    if (!(host && active)) return;

    host.current = open;

    return () => {
      host.current = undefined;
    };
  }, [host, active, open]);

  return { trigger, onLongPress: active && host === undefined ? open : undefined };
};

interface TooltipOverlayProps {
  readonly trigger: RefObject<TooltipTrigger | null>;
  readonly content: ReactNode;
}

const TooltipOverlay = ({ trigger, content }: TooltipOverlayProps) => (
  <Tooltip.Root
    pointerEvents="none"
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    style={StyleSheet.absoluteFill}
  >
    <Tooltip.Trigger ref={trigger} asChild disabled>
      <View style={StyleSheet.absoluteFill} />
    </Tooltip.Trigger>
    <Tooltip.Content side="top" className="max-w-72">
      <Text>{content}</Text>
    </Tooltip.Content>
  </Tooltip.Root>
);

export interface BlockTooltipProps {
  readonly text: string;
  readonly className?: string;
  readonly children: ReactNode;
}

export const BlockTooltip = ({ text, className, children }: BlockTooltipProps) => {
  const live = useBlockLive();
  const { trigger } = useTooltipTrigger(live);

  return (
    <View className={className}>
      {children}
      {live ? <TooltipOverlay trigger={trigger} content={text} /> : null}
    </View>
  );
};

export interface BlockLabelProps {
  readonly labelRole: LabelRole;
  readonly text?: string;
  readonly maxLines?: 1 | 2 | 3;
  readonly id?: string;
  readonly heading?: number;
  readonly typeRole?: BlockTypeRole;
  readonly className?: string;
  readonly boxClassName?: string;
  readonly children?: ReactNode;
}

export const BlockLabel = ({
  labelRole,
  text,
  maxLines,
  id,
  heading,
  typeRole = LABEL_TYPE_ROLE[labelRole],
  className,
  boxClassName,
  children,
}: BlockLabelProps) => {
  const live = useBlockLive();
  const width = useBlockWidth();
  const policy = labelPolicy({ role: labelRole, maxLines });
  const band = useMemo(
    () => clampBand({ text, width, typeRole, lines: policy.lines }),
    [text, width, typeRole, policy.lines],
  );
  const memoryKey = useMemo(
    () => overflowKeyOf({ role: labelRole, text, width, typeRole, lines: policy.lines }),
    [labelRole, text, width, typeRole, policy.lines],
  );
  const [measured, setMeasured] = useState<boolean>();
  const [expanded, setExpanded] = useState(false);
  const overflowing = measured ?? rememberedOverflow(memoryKey);
  const showMore = policy.reveal === "showMore";
  const clamped = overflowing ?? band === "over";
  const tooltip = live && !showMore && clamped;
  const toggle = toggleState({ band, overflowing, expanded });
  const unclamped = expanded || (showMore && band === "under");
  const { trigger, onLongPress } = useTooltipTrigger(tooltip);
  const sink = useContext(ShowMoreHostContext);
  const hosted = showMore && sink !== undefined;
  const toggleExpanded = useCallback(() => setExpanded((current) => !current), []);

  useLayoutEffect(() => {
    if (!(showMore && sink)) return;

    sink(
      toggle === "absent" ? null : (
        <ShowMore expanded={expanded} reserved={toggle === "reserved"} onToggle={toggleExpanded} />
      ),
    );

    return () => sink(null);
  }, [showMore, sink, toggle, expanded, toggleExpanded]);

  const measure = ({ nativeEvent }: TextLayoutEvent) => {
    if (unclamped) return;

    const next = isClamped({ lines: nativeEvent.lines, max: policy.lines, text });

    rememberOverflow(memoryKey, next);

    if (next !== clamped) setMeasured(next);
  };

  return (
    <View className={cn("min-w-0 max-w-full", boxClassName ?? "shrink")}>
      <Text
        nativeID={id}
        role={heading === undefined ? undefined : "heading"}
        aria-level={heading}
        numberOfLines={unclamped ? undefined : policy.lines}
        onTextLayout={measure}
        onLongPress={onLongPress}
        className={cn("min-w-0", className)}
      >
        {children ?? text}
      </Text>
      {tooltip ? <TooltipOverlay trigger={trigger} content={text ?? children} /> : null}
      {showMore && !hosted && toggle !== "absent" ? (
        <ShowMore expanded={expanded} reserved={toggle === "reserved"} onToggle={toggleExpanded} />
      ) : null}
    </View>
  );
};

export interface BlockClampProps {
  readonly labelRole: "quote" | "prose";
  readonly lineHeight: number;
  readonly text: string;
  readonly breaks: number;
  readonly children: ReactNode;
}

export const BlockClamp = ({ labelRole, lineHeight, text, breaks, children }: BlockClampProps) => {
  const width = useBlockWidth();
  const { lines } = labelPolicy({ role: labelRole });
  const limit = lines * lineHeight;
  const band = useMemo(
    () => clampBand({ text, width, typeRole: "body", lines, breaks }),
    [text, width, lines, breaks],
  );
  const memoryKey = useMemo(
    () => overflowKeyOf({ role: labelRole, text, width, typeRole: "body", lines, breaks }),
    [labelRole, text, width, lines, breaks],
  );
  const [measured, setMeasured] = useState<boolean>();
  const [expanded, setExpanded] = useState(false);
  const overflowing = measured ?? rememberedOverflow(memoryKey);
  const toggle = toggleState({ band, overflowing, expanded });
  const clampsHeight = !expanded && band !== "under";

  const measure = ({ nativeEvent }: LayoutChangeEvent) => {
    const next = nativeEvent.layout.height > limit + 1;

    rememberOverflow(memoryKey, next);

    if (next !== (overflowing ?? band === "over")) setMeasured(next);
  };

  return (
    <View className="min-w-0">
      <View style={clampsHeight ? { maxHeight: limit, overflow: "hidden" } : undefined}>
        <View className="min-w-0" onLayout={clampsHeight ? measure : undefined}>
          {children}
        </View>
      </View>
      {toggle === "absent" ? null : (
        <ShowMore
          expanded={expanded}
          reserved={toggle === "reserved"}
          onToggle={() => setExpanded(!expanded)}
        />
      )}
    </View>
  );
};
