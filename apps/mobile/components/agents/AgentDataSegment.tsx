import type { TurnSegment } from "@/lib/agents/types";
import { cn, Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { CircleAlert, CircleCheckBig } from "lucide-react-native";
import { View } from "react-native";
import { AgentErrorCard } from "@/components/agents/AgentErrorCard";
import { AgentLimitErrorCard } from "@/components/agents/AgentLimitErrorCard";
import { AgentMarkdown } from "@/components/agents/AgentMarkdown";
import { Icon } from "@/components/native/Icon";
import { waitsOnLimitReset } from "@/lib/agents/agentErrorPresentation";
import { progressText, segmentError, segmentOutcome } from "@/lib/agents/turnState";

interface AgentDataSegmentProps {
  conversationId: string;
  messageId: string;
  segment: TurnSegment;
  held: boolean;
  onRegenerate?: () => Promise<void>;
  onContinue?: () => Promise<void>;
}

const REJECTED_KINDS: ReadonlySet<string> = new Set(["provider-declined", "provider-rejected"]);

export const AgentDataSegment = ({
  conversationId,
  messageId,
  segment,
  held,
  onRegenerate,
  onContinue,
}: AgentDataSegmentProps) => {
  const error = Option.getOrUndefined(segmentError(segment));

  if (error !== undefined) {
    if (held && error.phase === "failed") return null;
    const retry = REJECTED_KINDS.has(error.kind) ? onRegenerate : onContinue;
    const onRetry = error.phase === "failed" ? retry : undefined;

    return waitsOnLimitReset(error) ? (
      <AgentLimitErrorCard
        data={error}
        conversationId={conversationId}
        messageId={messageId}
        onRetry={onRetry}
      />
    ) : (
      <AgentErrorCard data={error} onRetry={onRetry} />
    );
  }
  if (segment.kind === "update") {
    const update = progressText(segment);

    return update ? <AgentMarkdown content={update} tone="reading" /> : null;
  }

  return Option.match(segmentOutcome(segment), {
    onNone: () => null,
    onSome: ({ failed, sentence }) => (
      <View
        accessibilityRole={failed ? "alert" : "summary"}
        className={cn(
          "mt-4 flex-row items-start gap-2 rounded-xl border px-3 py-2.5",
          failed ? "border-destructive/30 bg-destructive/5" : "border-border bg-muted/40",
        )}
      >
        <Icon
          icon={failed ? CircleAlert : CircleCheckBig}
          size={16}
          tone={failed ? "destructive" : "tint"}
        />
        <Text className="min-w-0 flex-1 text-foreground text-subhead">{sentence}</Text>
      </View>
    ),
  });
};
