import type { AppInvocationRow } from "./types";
import { isLiveAppInvocation, queries } from "@reintersect/zero";
import { Array } from "effect";
import { useZeroQuery } from "$lib/components/zero";

export type AppInvocationScope = { readonly teamId: string } | { readonly partnerMemberId: string };

export const useOpenAppInvocations = (scope: () => AppInvocationScope | undefined) => {
  const open = useZeroQuery(() => {
    const current = scope();

    return current === undefined ? undefined : queries.appInvocations.open(current);
  });
  const rows: ReadonlyArray<AppInvocationRow> = $derived(
    Array.filter(open.current ?? [], (row) => isLiveAppInvocation(row, Date.now())),
  );

  return {
    forMessage: (messageId: string) =>
      Array.filter(
        rows,
        ({ targetCommentId, targetMessageId }) =>
          targetCommentId === messageId || targetMessageId === messageId,
      ),
    forPost: (postId: string) =>
      Array.filter(
        rows,
        (row) =>
          row.kind === "MessageAction" &&
          row.postId === postId &&
          !(row.targetCommentId || row.targetMessageId),
      ),
  };
};
