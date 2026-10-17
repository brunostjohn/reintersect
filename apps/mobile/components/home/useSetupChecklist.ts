import type { SetupItemSlug } from "@reintersect/zero";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useEffect, useRef } from "react";
import { deriveSetupItems, isSetupItemSlug } from "@/components/home/setupItems";
import { useSetupSignals } from "@/components/home/useSetupSignals";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMe } from "@/hooks/useMe";
import { runMutation } from "@/lib/runMutation";

export const useSetupChecklist = () => {
  const zero = useZero();
  const { me } = useMe();
  const nounPlural = useAgentNoun().lowerPlural;
  const completionAttemptedFor = useRef<string | null>(null);

  const memberId = me?.id;
  const owner = me?.role === "owner";
  const active =
    me !== undefined &&
    me.setupChecklistDismissedAt === null &&
    me.setupChecklistCompletedAt === null;
  const skipped = Array.filter(me?.setupSkippedItems ?? [], isSetupItemSlug);
  const { ready, workspaceName, signals } = useSetupSignals({
    active,
    owner,
    memberId,
    needs: (id) => active && !Array.contains(skipped, id),
  });

  const items = deriveSetupItems({
    ...signals,
    flow: owner ? "owner" : "joiner",
    skipped,
    nounPlural,
  });
  const openItems = Array.filter(items, ({ done }) => !done);
  const finished = ready && openItems.length === 0;

  useEffect(() => {
    if (!(finished && memberId)) {
      completionAttemptedFor.current = null;
      return;
    }
    if (completionAttemptedFor.current === memberId) return;
    completionAttemptedFor.current = memberId;
    runMutation(
      zero.mutate(
        mutators.member.completeSetupChecklist({ completedAt: Date.now(), skippedItems: skipped }),
      ),
      { silent: true },
    );
  }, [finished, memberId, skipped, zero]);

  return {
    settled: me !== undefined && (!active || ready),
    visible: ready && openItems.length > 0,
    workspaceName,
    openItems,
    doneCount: items.length - openItems.length,
    total: items.length,
    notes: Array.filterMap(items, ({ note }) => Option.fromNullable(note)),
    dismiss: () =>
      runMutation(zero.mutate(mutators.member.dismissSetupChecklist({ dismissedAt: Date.now() }))),
    skip: (slug: SetupItemSlug) =>
      runMutation(zero.mutate(mutators.member.skipSetupItem({ slug }))),
  };
};

export type SetupChecklist = ReturnType<typeof useSetupChecklist>;
