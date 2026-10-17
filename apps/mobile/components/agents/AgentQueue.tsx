import type { MutatorResult, QueryResultType } from "@reintersect/database/zero";
import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import type { queries } from "@reintersect/zero";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { JsonContentSchema, plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { CirclePause, Ellipsis, ListPlus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AgentStrip } from "@/components/agents/AgentStrip";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

type QueuedMessage = QueryResultType<typeof queries.ai.queuedMessages>[number];

interface AgentQueueProps {
  conversationId: string;
  items: readonly QueuedMessage[];
  canWrite: boolean;
  providerReady: boolean;
  generating: boolean;
  paused: boolean;
  modelId: string | null | undefined;
  modelProvider: (typeof ModelProviderSchema)["Type"] | null | undefined;
  reasoningEffort: ReasoningEffort | null | undefined;
}

const queuedText = (item: QueuedMessage) => {
  if (item.kind === "Compact") return m.agents_slash_compact_title();
  const content = Option.getOrNull(Schema.decodeUnknownOption(JsonContentSchema)(item.content));
  const text = content ? plainTextFromContent(content).trim() : "";
  return text || m.agents_queue_queued_message();
};

export const AgentQueue = ({
  conversationId,
  items,
  canWrite,
  providerReady,
  generating,
  paused,
  modelId,
  modelProvider,
  reasoningEffort,
}: AgentQueueProps) => {
  const zero = useZero();

  const mutate = (operation: MutatorResult, failure: string) =>
    observeMutation(() => operation).confirmed.then((confirmed) => {
      if (confirmed) return;
      showToast({ title: failure, detail: m.common_feedback_please_try_again(), kind: "error" });
    });

  const sendNow = (item: QueuedMessage) => {
    if (!(modelId && modelProvider && providerReady)) return;
    const now = Date.now();
    if (item.kind === "Compact") {
      void mutate(
        zero.mutate(
          mutators.ai.compactConversation({
            conversationId,
            queuedMessageId: item.id,
            systemEventId: createId(),
            eventId: createUlid(now),
            participantId: createId(),
            modelProvider,
            modelId,
            reasoningEffort: reasoningEffort ?? undefined,
          }),
        ),
        m.agents_queue_compact_failed(),
      );
      return;
    }
    void mutate(
      zero.mutate(
        mutators.ai.sendQueuedMessageNow({
          conversationId,
          queuedMessageId: item.id,
          userMessageId: item.id,
          streamId: createId(),
          eventId: createUlid(now),
          assistantMessageId: createId(),
          assistantEventId: createUlid(now + 1),
          participantId: createId(),
          startedAt: now,
          modelProvider,
          modelId,
          reasoningEffort: reasoningEffort ?? undefined,
        }),
      ),
      m.agents_queue_send_now_failed(),
    );
  };

  const reorder = (item: QueuedMessage, index: number, direction: -1 | 1) => {
    const before = direction === -1 ? items[index - 2] : items[index + 1];
    const after = direction === -1 ? items[index - 1] : items[index + 2];
    void mutate(
      zero.mutate(
        mutators.ai.reorderQueuedMessage({
          conversationId,
          id: item.id,
          position: item.position,
          beforeId: before?.id ?? null,
          afterId: after?.id ?? null,
        }),
      ),
      m.agents_queue_reorder_failed(),
    );
  };

  const menuFor = (item: QueuedMessage, index: number): NativeDropdownItem[] => {
    const movable = item.kind !== "Steer";
    const canSendNow =
      providerReady && !!modelId && !!modelProvider && !(item.kind === "Compact" && generating);
    return [
      ...(canSendNow
        ? [
            {
              label: m.agents_queue_send_now(),
              icon: "send-horizontal" as const,
              onPress: () => sendNow(item),
            },
          ]
        : []),
      ...(movable && index > 0
        ? [
            {
              label: m.mobile_agent_move_earlier(),
              icon: "arrow-up" as const,
              onPress: () => reorder(item, index, -1),
            },
          ]
        : []),
      ...(movable && index < items.length - 1
        ? [
            {
              label: m.mobile_agent_move_later(),
              icon: "arrow-down" as const,
              onPress: () => reorder(item, index, 1),
            },
          ]
        : []),
      {
        label: m.agents_queue_remove(),
        icon: "x",
        destructive: true,
        onPress: () =>
          void mutate(
            zero.mutate(mutators.ai.removeQueuedMessage({ conversationId, id: item.id })),
            m.agents_queue_remove_failed(),
          ),
      },
    ];
  };

  return (
    <Presence value={items.length > 0 ? items : null} variant="glass">
      {(queued) => (
        <AgentStrip
          testID="agentQueueStrip"
          icon={ListPlus}
          title={`${m.agents_queue_section_queued()} · ${queued.length}`}
          preview={queued[0] ? queuedText(queued[0]) : undefined}
        >
          {paused ? (
            <View className="flex-row items-center gap-2">
              <Icon icon={CirclePause} size={14} tone="secondary" />
              <Text className="flex-1 text-footnote text-muted-foreground">
                {m.agents_queue_paused()}
              </Text>
              {canWrite ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={!providerReady}
                  onPress={() =>
                    void mutate(
                      zero.mutate(mutators.ai.resumeQueue({ conversationId })),
                      m.agents_queue_resume_failed(),
                    )
                  }
                  className="min-h-9 justify-center active:opacity-50"
                >
                  <Text className="font-medium text-footnote text-foreground">
                    {m.agents_queue_resume()}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {queued.map((item, index) => (
            <View key={item.id} className="min-h-9 flex-row items-center gap-2">
              <View className="min-w-0 flex-1">
                <Text numberOfLines={2} className="text-subhead">
                  {queuedText(item)}
                </Text>
                {item.attachmentIds.length > 0 ? (
                  <Text className="text-caption1 text-muted-foreground">
                    {m.agents_queue_queued_files({ count: item.attachmentIds.length })}
                  </Text>
                ) : null}
                {item.status === "Claimed" ? (
                  <Text className="text-caption1 text-muted-foreground">
                    {m.agents_queue_sending()}
                  </Text>
                ) : null}
              </View>
              {canWrite && item.status === "Pending" ? (
                <NativeDropdown items={menuFor(item, index)} label={queuedText(item)}>
                  <View
                    accessibilityRole="button"
                    accessibilityLabel={m.agents_queue_queued_message()}
                    className="size-9 items-center justify-center"
                  >
                    <Icon icon={Ellipsis} size={18} tone="secondary" />
                  </View>
                </NativeDropdown>
              ) : null}
            </View>
          ))}
        </AgentStrip>
      )}
    </Presence>
  );
};
