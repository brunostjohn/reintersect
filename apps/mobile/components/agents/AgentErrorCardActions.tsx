import type { AgentErrorActions } from "@/lib/agents/agentErrorPresentation";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { Cause, Exit } from "effect";
import { useRouter } from "expo-router";
import { AlarmClock, RotateCcw, UserPlus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { resetAgentSession, useAgentSessionConversation } from "@/lib/agents/agentSessionReset";
import { useRowOwnedState } from "@/lib/lists/listRowKey";
import { showToast } from "@/lib/toast";

const PROVIDERS_ROUTE = "/settings/agents/providers";

interface CardButtonProps {
  testID?: string;
  label: string;
  icon?: typeof RotateCcw;
  quiet?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

const CardButton = ({
  testID,
  label,
  icon,
  quiet = false,
  disabled = false,
  onPress,
}: CardButtonProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    className={cn(
      "h-8 flex-row items-center gap-1.5 rounded-full px-3 active:bg-accent",
      !quiet && "border border-border bg-background",
      disabled && "opacity-40",
    )}
  >
    {icon ? <Icon icon={icon} size={14} tone="label" /> : null}
    <Text className="font-medium text-footnote text-foreground">{label}</Text>
  </Pressable>
);

export interface AgentErrorCardActionsProps {
  actions: AgentErrorActions;
  onRetry?: () => Promise<void>;
  onResumeWhenAvailable?: () => Promise<void>;
}

export const AgentErrorCardActions = ({
  actions,
  onRetry,
  onResumeWhenAvailable,
}: AgentErrorCardActionsProps) => {
  const router = useRouter();
  const conversationId = useAgentSessionConversation();
  const [pending, setPending] = useRowOwnedState(false);
  const canRetry = actions.retry && !!onRetry;
  const canStartFresh = actions.freshSession && !!onRetry && conversationId !== undefined;
  const canResumeLater = actions.resumeLater && !!onResumeWhenAvailable;
  const canAddAccount = actions.addAccount && !!onRetry;

  const startFresh = async () => {
    if (!(onRetry && conversationId)) return;
    const reset = await resetAgentSession(conversationId);
    if (Exit.isFailure(reset)) {
      captureException(Cause.squash(reset.cause));
      showToast({ title: m.agents_errors_fresh_session_failed(), kind: "error" });
      return;
    }
    await onRetry();
  };

  const run = async (action: (() => Promise<void>) | undefined) => {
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

  if (!(canRetry || canStartFresh || canResumeLater || canAddAccount || actions.reconnect))
    return null;
  return (
    <View className="mt-1.5 flex-row flex-wrap items-center gap-2">
      {canRetry ? (
        <CardButton
          label={m.common_actions_try_again()}
          icon={RotateCcw}
          quiet={actions.reconnect}
          disabled={pending}
          onPress={() => void run(onRetry)}
        />
      ) : null}
      {canStartFresh ? (
        <CardButton
          testID="agentStartFreshSession"
          label={m.agents_errors_start_fresh_session()}
          icon={RotateCcw}
          disabled={pending}
          onPress={() => void run(startFresh)}
        />
      ) : null}
      {canResumeLater ? (
        <CardButton
          testID="agentResumeWhenAvailable"
          label={m.agents_errors_resume_when_available()}
          icon={AlarmClock}
          disabled={pending}
          onPress={() => void run(onResumeWhenAvailable)}
        />
      ) : null}
      {canAddAccount ? (
        <CardButton
          testID="agentAddAccount"
          label={m.agents_errors_add_account()}
          icon={UserPlus}
          quiet
          onPress={() => router.push(PROVIDERS_ROUTE)}
        />
      ) : null}
      {actions.reconnect ? (
        <CardButton
          label={m.common_actions_reconnect()}
          onPress={() => router.push(PROVIDERS_ROUTE)}
        />
      ) : null}
    </View>
  );
};
