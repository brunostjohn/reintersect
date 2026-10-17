import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Bot, Eye } from "lucide-react-native";
import { useEffect } from "react";
import { Pressable } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { runningTasks } from "@/components/agents/panel/conversationTasks";
import { useAgentPanel } from "@/components/agents/panel/panelContext";
import { Icon } from "@/components/native/Icon";
import { betweenSteps, livePartOpen, waitingHolders, waitingLabel } from "@/lib/agents/turnWaiting";
import { useRowOwnedState } from "@/lib/lists/listRowKey";

const WAITING_REVEAL_DELAY_MS = 3000;

const STEP_GAP_REVEAL_DELAY_MS = 15_000;

const REVEAL_FADE_MS = 150;

const NO_PARTS: AgentUIMessage["parts"] = [];

interface AgentTurnWaitingProps {
  live: AgentUIMessage | undefined;
  working: boolean;
  onStop?: () => void;
}

export const AgentTurnWaiting = ({ live, working, onStop }: AgentTurnWaitingProps) => {
  const panel = useAgentPanel();
  const parts = live?.parts ?? NO_PARTS;
  const running = runningTasks(panel?.activity.tasks ?? []);
  const holders = waitingHolders({
    turnLive: working,
    partOpen: livePartOpen(parts, running),
    running,
  });
  const holding = holders.length > 0;
  const delay = betweenSteps(parts) ? STEP_GAP_REVEAL_DELAY_MS : WAITING_REVEAL_DELAY_MS;
  const [revealed, setRevealed] = useRowOwnedState(false);

  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setRevealed(true), delay);

    return () => {
      clearTimeout(timer);
      setRevealed(false);
    };
  }, [holding, delay, setRevealed]);

  const [first] = holders;

  if (!(revealed && first)) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(REVEAL_FADE_MS)}
      className="mt-2 h-8 flex-row items-center gap-2"
    >
      <Icon icon={first.kind === "Subagent" ? Bot : Eye} size={14} tone="secondary" />
      <Text
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        numberOfLines={1}
        className="min-w-0 shrink text-[13px] text-muted-foreground"
      >
        {waitingLabel(holders)}
      </Text>
      {onStop ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={onStop}
          className="h-7 justify-center px-2 active:opacity-60"
        >
          <Text className="text-[13px] text-muted-foreground">{m.common_actions_stop()}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
};
