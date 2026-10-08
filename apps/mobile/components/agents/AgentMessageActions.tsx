import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import * as Clipboard from "expo-clipboard";
import { Copy, RefreshCw, SmilePlus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AgentSpinner } from "@/components/agents/AgentMessageParts";
import { useIconColor } from "@/components/native/Icon";
import { showToast } from "@/lib/toast";

const HIT_SLOP = 4;

export const copyAgentText = (text: string) =>
  void Clipboard.setStringAsync(text).then(
    () => showToast({ title: m.common_status_copied(), kind: "success" }),
    () => showToast({ title: m.common_feedback_copy_failed_try_again(), kind: "error" }),
  );

export interface AgentActionButtonProps {
  icon: LucideIcon;
  label: string;
  selected?: boolean;
  disabled?: boolean;
  busy?: boolean;
  spinning?: boolean;
  color?: string;
  onPress: () => void;
}

export const AgentActionButton = ({
  icon: Glyph,
  label,
  selected = false,
  disabled = false,
  busy = false,
  spinning = false,
  color: colorOverride,
  onPress,
}: AgentActionButtonProps) => {
  const toneColor = useIconColor(selected ? "label" : "tertiary");
  const color = colorOverride ?? toneColor;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled, busy }}
      disabled={disabled}
      hitSlop={HIT_SLOP}
      onPress={onPress}
      className="size-9 items-center justify-center rounded-full active:bg-muted"
    >
      {spinning ? (
        <AgentSpinner />
      ) : (
        <Glyph size={16} color={color} fill={selected ? color : "none"} strokeWidth={2} />
      )}
    </Pressable>
  );
};

interface AgentMessageActionsProps {
  copyText: string;
  fork?: ReactNode;
  feedback?: ReactNode;
  onAddReaction?: () => void;
  onRegenerate?: () => Promise<void>;
}

export const AgentMessageActions = ({
  copyText,
  fork,
  feedback,
  onAddReaction,
  onRegenerate,
}: AgentMessageActionsProps) => {
  const [pending, setPending] = useState(false);

  const rerun = async (action: (() => Promise<void>) | undefined) => {
    if (!action || pending) return;
    setPending(true);
    try {
      await action();
    } catch {
      showToast({
        title: m.agents_native_stream_failed(),
        detail: m.common_feedback_please_try_again(),
        kind: "error",
      });
    } finally {
      setPending(false);
    }
  };

  if (!(copyText || fork || feedback || onAddReaction || onRegenerate)) return null;
  return (
    <View className="-ml-2 flex-row items-center">
      {copyText ? (
        <AgentActionButton
          icon={Copy}
          label={m.common_actions_copy()}
          onPress={() => copyAgentText(copyText)}
        />
      ) : null}
      {fork}
      {feedback}
      {onAddReaction ? (
        <AgentActionButton
          icon={SmilePlus}
          label={m.common_actions_add_reaction()}
          onPress={onAddReaction}
        />
      ) : null}
      {onRegenerate ? (
        <AgentActionButton
          icon={RefreshCw}
          label={m.agents_activity_message_regenerate()}
          disabled={pending}
          busy={pending}
          onPress={() => void rerun(onRegenerate)}
        />
      ) : null}
    </View>
  );
};
