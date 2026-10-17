import type {
  ContextAgentChat,
  ContextCall,
  ContextDecision,
  ContextOpen,
  ContextWaiting,
  DmWaitingSide,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Gavel } from "lucide-react-native";
import { View } from "react-native";
import { conversationDisplayTitle } from "@/components/agents/agentConversationMeta";
import { isInJoinWindow } from "@/components/calls/callCardState";
import { formatScheduledFor, formatStartsIn } from "@/components/calls/callFormat";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { KindGlyph, StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { Icon } from "@/components/native/Icon";
import { compactTimeAgo } from "@/components/posts/compactTime";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { CONTEXT_LINE_CLASS, ContextCircleLine, ContextRow } from "./ContextRow";

const GLYPH_SIZE = 14;

interface LinkRowProps {
  readonly nowMs: number;
  readonly onOpen: ContextOpen;
}

interface PartnerRowProps extends LinkRowProps {
  readonly partnerName: string;
}

const callWhen = ({ live, scheduledFor }: ContextCall, nowMs: number) => {
  if (live) return m.dm_context_call_live();
  if (scheduledFor === null) return m.calls_format_starts_now();
  if (isInJoinWindow(scheduledFor, nowMs)) return formatStartsIn(scheduledFor, nowMs);

  return formatScheduledFor(scheduledFor, nowMs);
};

export interface CallRowProps extends PartnerRowProps {
  readonly call: ContextCall;
}

export const CallRow = ({ call, partnerName, nowMs, onOpen }: CallRowProps) => (
  <ContextRow
    title={
      call.title ?? (partnerName ? m.calls_dm_title({ name: partnerName }) : m.calls_dm_call())
    }
    leading={<KindGlyph kind="call" />}
    onPress={() => onOpen(call.href)}
    line={
      <>
        {call.live ? (
          <View className="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" />
        ) : null}
        <Text
          numberOfLines={1}
          className={cn(CONTEXT_LINE_CLASS, "tabular-nums", call.live && "text-foreground")}
        >
          {callWhen(call, nowMs)}
        </Text>
        {call.circle ? <ContextCircleLine circle={call.circle} separated /> : null}
      </>
    }
  />
);

const waitingSideLabel = (side: DmWaitingSide, partnerName: string) => {
  if (side === "viewer") return m.circle_chat_status_waiting_on_you();
  if (side === "both") return m.dm_context_waiting_on_both();

  return partnerName
    ? m.circle_chat_status_waiting_on({ name: partnerName })
    : phaseLabel("waiting");
};

export interface WaitingRowProps extends PartnerRowProps {
  readonly waiting: ContextWaiting;
}

export const WaitingRow = ({ waiting, partnerName, nowMs, onOpen }: WaitingRowProps) => (
  <ContextRow
    title={waiting.title}
    machine={waiting.machineTitle}
    leading={<StatusGlyph phase="waiting" size={GLYPH_SIZE} />}
    trailing={compactTimeAgo(waiting.lastMessageAt, nowMs)}
    onPress={() => onOpen(waiting.href)}
    line={
      <>
        <Text
          numberOfLines={1}
          className={cn(
            CONTEXT_LINE_CLASS,
            waiting.side !== "partner" && "font-medium text-foreground/80",
          )}
        >
          {waitingSideLabel(waiting.side, partnerName)}
        </Text>
        {waiting.circle ? <ContextCircleLine circle={waiting.circle} separated /> : null}
      </>
    }
  />
);

export interface DecisionRowProps extends LinkRowProps {
  readonly decision: ContextDecision;
}

export const DecisionRow = ({ decision, nowMs, onOpen }: DecisionRowProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const decidedTone = phaseToneColor({
    phase: "decided",
    scheme,
    mutedForeground: theme.mutedForeground,
  });

  return (
    <ContextRow
      title={decision.title}
      leading={<Icon icon={Gavel} size={GLYPH_SIZE} color={decidedTone} />}
      trailing={compactTimeAgo(decision.decidedAt, nowMs)}
      onPress={() => onOpen(decision.href)}
      line={<ContextCircleLine circle={decision.circle} />}
    />
  );
};

const agentChatStarter = ({ mine }: ContextAgentChat, partnerName: string) => {
  if (mine) return m.dm_context_agent_chat_yours();

  return partnerName ? m.dm_context_agent_chat_theirs({ name: partnerName }) : null;
};

export interface AgentChatRowProps extends PartnerRowProps {
  readonly agentChat: ContextAgentChat;
}

export const AgentChatRow = ({ agentChat, partnerName, nowMs, onOpen }: AgentChatRowProps) => {
  const starter = agentChatStarter(agentChat, partnerName);

  return (
    <ContextRow
      title={conversationDisplayTitle(agentChat.title ?? m.common_labels_new_chat())}
      leading={<KindGlyph kind="agentRun" />}
      trailing={compactTimeAgo(agentChat.lastMessageAt, nowMs)}
      onPress={() => onOpen(agentChat.href)}
      line={
        starter === null ? undefined : (
          <Text numberOfLines={1} className={CONTEXT_LINE_CLASS}>
            {starter}
          </Text>
        )
      }
    />
  );
};
