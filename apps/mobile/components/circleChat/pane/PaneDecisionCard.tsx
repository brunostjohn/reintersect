import type { ChatRowFlash } from "@/components/chat/rows/types";
import type { PaneDecisionBody } from "./paneRows";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { cn, Skeleton, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { ChatRowFlashOverlay } from "@/components/chat/rows/ChatRowFlashOverlay";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { MACHINE_EASE, REVEAL_MS } from "@/components/circleChat/machine/machineMotion";
import { StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { Icon } from "@/components/native/Icon";
import { clockTime } from "@/lib/calendarTime";
import { haptics } from "@/lib/haptics";
import { decisionBody } from "./paneRows";

const LINE_CLASS = "text-[13px] text-muted-foreground leading-5";

interface DecisionToggleProps {
  expanded: boolean;
  onToggle: () => void;
}

const DecisionToggle = ({ expanded, onToggle }: DecisionToggleProps) => {
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [
      {
        rotate: withTiming(expanded ? "180deg" : "0deg", {
          duration: REVEAL_MS,
          easing: MACHINE_EASE,
        }),
      },
    ],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      hitSlop={8}
      onPress={() => {
        haptics.select();
        onToggle();
      }}
      className="-ms-1 mt-1 h-6 flex-row items-center gap-1 self-start rounded-md px-1 active:bg-muted"
      testID="paneDecisionToggle"
    >
      <Text className="text-muted-foreground text-xs leading-4">
        {expanded ? m.circle_chat_pane_decision_collapse() : m.circle_chat_pane_decision_expand()}
      </Text>
      <Animated.View style={chevronStyle}>
        <Icon icon={ChevronDown} size={12} tone="secondary" />
      </Animated.View>
    </Pressable>
  );
};

interface DecisionBodyProps {
  body: PaneDecisionBody;
  superseded: boolean;
}

const DecisionBody = ({ body, superseded }: DecisionBodyProps) => {
  const [expanded, setExpanded] = useState(false);
  const expandable = plainTextFromContent(body.document).trim() !== "";

  return (
    <>
      <Text
        className={cn(
          "font-medium text-[13px] leading-5",
          superseded ? "text-foreground/70" : "text-foreground",
        )}
      >
        {body.title}
      </Text>
      {expanded ? (
        <Animated.View entering={FadeIn.duration(REVEAL_MS).easing(MACHINE_EASE)} className="mt-1">
          <TiptapContent
            content={body.document}
            textClassName="text-[13px] text-foreground/90 leading-5"
          />
        </Animated.View>
      ) : null}
      {!expanded && body.statement !== "" ? (
        <Text numberOfLines={3} className={cn(LINE_CLASS, "mt-0.5")}>
          {body.statement}
        </Text>
      ) : null}
      {expandable ? (
        <DecisionToggle expanded={expanded} onToggle={() => setExpanded((open) => !open)} />
      ) : null}
    </>
  );
};

const DecisionSkeleton = () => (
  <View
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    className="gap-2 py-0.5"
  >
    <Skeleton className="h-3.5 w-3/4 rounded-md" />
    <Skeleton className="h-3 w-full rounded-md" />
    <Skeleton className="h-3 w-2/3 rounded-md" />
  </View>
);

export interface PaneDecisionCardProps {
  decisionId: string;
  postId: string;
  updated: boolean;
  at: number;
  current: PaneDecisionBody | null;
  flash: ChatRowFlash | null;
}

export const PaneDecisionCard = ({
  decisionId,
  postId,
  updated,
  at,
  current,
  flash,
}: PaneDecisionCardProps) => {
  const supplied = current?.id === decisionId ? current : null;
  const [row, details] = useQuery(
    supplied === null && queries.decisions.byId({ decisionId, postId }),
    { ttl: "5m" },
  );
  const fetched = row?.id === decisionId ? decisionBody(row) : null;
  const body = supplied ?? fetched;
  const failed = body === null && details.type === "error";
  const missing = body === null && details.type === "complete";
  const superseded = current !== null && current.id !== decisionId;
  const label = updated
    ? m.circle_chat_pane_decision_updated()
    : m.circle_chat_pane_status_moved({ status: phaseLabel("decided") });

  return (
    <View className="px-4 py-1.5" testID={`paneDecision-${decisionId}`}>
      <View className="min-w-0 flex-row items-center gap-3">
        <View className="w-8 shrink-0 items-center">
          <StatusGlyph phase="decided" />
        </View>
        <View className="min-w-0 shrink flex-row items-center gap-1.5">
          <Text numberOfLines={1} className={cn(LINE_CLASS, "min-w-0 shrink")}>
            {label}
          </Text>
          <Text className={LINE_CLASS}>·</Text>
          <Text className={cn(LINE_CLASS, "shrink-0 tabular-nums")}>{clockTime(at)}</Text>
          {superseded ? (
            <>
              <Text className={LINE_CLASS}>·</Text>
              <Text className={cn(LINE_CLASS, "shrink-0")}>{m.common_labels_superseded()}</Text>
            </>
          ) : null}
        </View>
      </View>
      <View
        accessibilityLabel={m.common_labels_decision()}
        className="relative ms-11 mt-1 overflow-hidden rounded-lg border border-border/70 bg-card px-3 py-2.5"
        testID="paneDecisionCard"
      >
        <ChatRowFlashOverlay flash={flash} />
        {body === null ? null : (
          <DecisionBody key={decisionId} body={body} superseded={superseded} />
        )}
        {failed ? (
          <Text accessibilityRole="alert" className={LINE_CLASS}>
            {m.circle_chat_pane_decision_failed()}
          </Text>
        ) : null}
        {missing ? <Text className={LINE_CLASS}>{m.circles_decision_viewer_removed()}</Text> : null}
        {body === null && !failed && !missing ? <DecisionSkeleton /> : null}
      </View>
    </View>
  );
};
