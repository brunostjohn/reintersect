import { queries } from "@reintersect/zero";
import { memberPresence } from "@reintersect/zero/helpers";
import { Array } from "effect";
import { useZeroQuery } from "$lib/components/zero";

export const useCircleMemberStatuses = () => {
  const statuses = useZeroQuery(() => queries.people.memberStatuses());

  const byMember = $derived(
    new Map(Array.map(statuses.current ?? [], (row) => [row.id, memberPresence(row)] as const)),
  );
  const ready = $derived(
    statuses.complete || statuses.incompleteWithData || statuses.error !== undefined,
  );

  return {
    get ready() {
      return ready;
    },
    statusOf: (memberId: string) => byMember.get(memberId) ?? null,
  };
};
