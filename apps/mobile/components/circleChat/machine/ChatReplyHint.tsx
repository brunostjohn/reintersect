import type { LucideIcon } from "lucide-react-native";
import type { FilingState, ChatReplyHint as Hint } from "@/components/chat/model/types";
import type { ReplyHintSurface } from "@/lib/analytics";
import type { HintSource, HintSourceKind } from "./hintSources";
import type { ArrivalLedger } from "./machineArrivals";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { Brain, Gavel, MessageCircle, Phone, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useOpenAgentLink } from "@/components/agents/AgentLink";
import { phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { filedConversationId } from "@/components/circleChat/corrections/correctionOptions";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { dismissReplyHint, useReplyHintDismissed } from "@/components/posts/dismissedReplyHints";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";
import { useActiveMemberIds } from "@/lib/member";
import { hintSource } from "./hintSources";
import { REVEAL_MS } from "./machineMotion";
import { useArrivalProgress } from "./useArrivalProgress";

const ANSWER_LINES = 2;
const GLYPH_SIZE = 14;
const SOURCE_MAX_WIDTH = { maxWidth: 288 };
const ANSWER_CLASS = "font-sans text-[13px] text-muted-foreground leading-5";
const shownHints = new Set<string>();

const SOURCE_GLYPHS: Record<HintSourceKind, LucideIcon> = {
  call: Phone,
  conversation: MessageCircle,
  decision: Gavel,
  other: Brain,
};

export interface ChatReplyHintProps {
  hint: Hint;
  messageId: string;
  filing: FilingState;
  surface: Exclude<ReplyHintSurface, "post">;
  arrivals: ArrivalLedger;
}

interface HintSourceRowProps {
  source: HintSource;
  onOpen: (source: HintSource, href: string) => void;
}

const HintSourceRow = ({ source, onOpen }: HintSourceRowProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const { href } = source;
  const decisionColor =
    source.kind === "decision"
      ? phaseToneColor({ phase: "decided", scheme, mutedForeground: theme.mutedForeground })
      : undefined;

  return (
    <Pressable
      accessibilityRole={href === null ? undefined : "link"}
      disabled={href === null}
      hitSlop={4}
      onPress={href === null ? undefined : guardMenuPress(() => onOpen(source, href))}
      className="min-w-0 flex-row items-center gap-1 active:opacity-70"
      style={SOURCE_MAX_WIDTH}
      testID={`chatHintSource-${source.citation}`}
    >
      <Icon icon={SOURCE_GLYPHS[source.kind]} size={GLYPH_SIZE} color={decisionColor} />
      <Text
        numberOfLines={1}
        className="min-w-0 shrink font-sans text-muted-foreground text-xs leading-5"
      >
        {source.label}
      </Text>
    </Pressable>
  );
};

export const ChatReplyHint = ({
  hint,
  messageId,
  filing,
  surface,
  arrivals,
}: ChatReplyHintProps) => {
  const { userId } = useActiveMemberIds();
  const dismissed = useReplyHintDismissed(userId, messageId);
  const openLink = useOpenAgentLink();
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const { progress } = useArrivalProgress({
    ledger: arrivals,
    arrivalKey: messageId,
    durationMs: REVEAL_MS,
  });
  const revealStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const postId = Option.getOrNull(filedConversationId(filing));
  const sources = hint.citations.map(hintSource);
  const toggles = clamped || expanded;
  const citationCount = hint.citations.length;

  useEffect(() => {
    const shownKey = `${surface}:${messageId}`;
    if (dismissed || shownHints.has(shownKey)) return;

    shownHints.add(shownKey);
    captureMobileEvent("post_hint_shown", {
      post_id: postId,
      reply_id: messageId,
      citation_count: citationCount,
      hint_surface: surface,
    });
  }, [citationCount, dismissed, messageId, postId, surface]);

  if (dismissed) return null;

  const open = (source: HintSource, href: string) => {
    captureMobileEvent("post_hint_clicked", {
      post_id: postId,
      reply_id: messageId,
      kind: source.citation,
      hint_surface: surface,
    });
    openLink(href);
  };

  const dismiss = () => {
    haptics.select();
    captureMobileEvent("post_hint_dismissed", {
      post_id: postId,
      reply_id: messageId,
      hint_surface: surface,
    });
    dismissReplyHint(userId, messageId);
  };

  const answer = (
    <>
      <Text className="font-medium font-sans text-[13px] text-foreground/70 leading-5">
        {m.circle_chat_machine_hint_label()}
      </Text>
      {` · ${hint.answer}`}
    </>
  );

  return (
    <Animated.View
      style={revealStyle}
      className="min-w-0 max-w-xl"
      testID={`chatHint-${messageId}`}
    >
      <View className="min-w-0 flex-row items-start gap-2">
        <View className="relative min-w-0 flex-1">
          <Text
            numberOfLines={expanded ? undefined : ANSWER_LINES}
            className={ANSWER_CLASS}
            testID="chatHintAnswer"
          >
            {answer}
          </Text>
          {expanded ? null : (
            <Text
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              onTextLayout={({ nativeEvent }) =>
                setClamped(nativeEvent.lines.length > ANSWER_LINES)
              }
              className={cn("absolute inset-x-0 top-0 opacity-0", ANSWER_CLASS)}
            >
              {answer}
            </Text>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.circles_reply_hint_dismiss()}
          hitSlop={6}
          onPress={guardMenuPress(dismiss)}
          className="-mr-1 size-5 items-center justify-center rounded-full active:bg-muted"
          testID="chatHintDismiss"
        >
          <Icon icon={X} size={GLYPH_SIZE} />
        </Pressable>
      </View>
      {sources.length > 0 || toggles ? (
        <View className="mt-0.5 min-w-0 flex-row flex-wrap items-center gap-x-3 gap-y-0.5">
          {sources.map((source) => (
            <HintSourceRow key={source.key} source={source} onOpen={open} />
          ))}
          {toggles ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              hitSlop={6}
              onPress={guardMenuPress(() => setExpanded((current) => !current))}
              className="active:opacity-70"
              testID="chatHintToggle"
            >
              <Text className="font-medium font-sans text-muted-foreground text-xs leading-5">
                {expanded ? m.circle_chat_machine_hint_less() : m.circle_chat_machine_hint_more()}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Animated.View>
  );
};
