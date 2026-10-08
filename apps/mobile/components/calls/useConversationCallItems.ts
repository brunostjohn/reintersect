import type { ContextMenuItem } from "@/components/menus/ContextMenu";
import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { useState } from "react";
import { type CallJoinSource, joinCall } from "@/components/calls/joinCall";
import { type PostCallsInputs, usePostCalls } from "@/components/calls/usePostCalls";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";

const joinLabel = (target: { presentCount: number } | undefined) => {
  if (target === undefined) return m.calls_action_start();
  if (target.presentCount > 0)
    return m.calls_action_join_with_present({ count: target.presentCount });

  return m.calls_action_join();
};

export interface ConversationCallItemsOptions extends PostCallsInputs {
  source: CallJoinSource;
}

export const useConversationCallItems = ({
  source,
  ...inputs
}: ConversationCallItemsOptions): ContextMenuItem[] => {
  const router = useRouter();
  const calls = usePostCalls(inputs);
  const [pending, setPending] = useState(false);
  const writable = useCircleWritable();

  if (!(calls.enabled && writable) || inputs.teamSlug === "") return [];

  const { joinTarget: target, primary } = calls;

  const request = async () => {
    if (pending || !calls.ready) return;
    setPending(true);

    try {
      const callId = target?.id ?? (await calls.startInstant());

      if (callId !== undefined) {
        await joinCall({ callId, postId: inputs.postId, source, teamSlug: inputs.teamSlug });
      }
    } finally {
      setPending(false);
    }
  };

  return [
    {
      label: joinLabel(target),
      icon: "phone",
      onPress: () => void request(),
    },
    {
      label: m.calls_action_schedule(),
      icon: "calendar-plus",
      onPress: () =>
        router.push({
          pathname: "/call/schedule",
          params: { postId: inputs.postId, teamId: inputs.teamId, teamSlug: inputs.teamSlug },
        }),
    },
    ...(primary === undefined
      ? []
      : [
          {
            label: m.calls_action_copy_join_link(),
            icon: "link" as const,
            onPress: () => void calls.copyLink(primary, "menu"),
          },
        ]),
  ];
};
