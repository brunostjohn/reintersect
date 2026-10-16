import type { AppBuilderToolPart } from "./types";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { approvalStatusOf, useApprovalClock } from "$lib/components/agents/approvals";
import { useZeroQuery } from "$lib/components/zero";
import { tryApprovalRequestOf } from "./tryPreviewParts";

interface TryApprovalSources {
  readonly conversationId: () => string;
  readonly part: () => AppBuilderToolPart;
}

export const useTryApproval = ({ conversationId, part }: TryApprovalSources) => {
  const request = $derived(Option.getOrUndefined(tryApprovalRequestOf(part())));
  const approvals = useZeroQuery(() =>
    request === undefined
      ? undefined
      : queries.agentToolApprovals.forConversation({ conversationId: conversationId() }),
  );
  const row = $derived(
    Option.getOrUndefined(
      Array.findFirst(
        approvals.current ?? [],
        (candidate) => candidate.toolCallId === part().toolCallId,
      ),
    ),
  );
  const clock = useApprovalClock(
    () => request !== undefined && (row === undefined || row.status === "Pending"),
  );

  const pending = $derived(
    request === undefined
      ? undefined
      : {
          request,
          status: approvalStatusOf({
            row,
            expiresAt: request.expiresAt,
            finalOutput: undefined,
            nowMs: clock.nowMs,
          }),
        },
  );

  return {
    get pending() {
      return pending;
    },
    get row() {
      return row;
    },
    get nowMs() {
      return clock.nowMs;
    },
  };
};
