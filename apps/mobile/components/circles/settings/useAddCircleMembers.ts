import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { haptics } from "@/lib/haptics";
import { runMutation } from "@/lib/runMutation";

export const useAddCircleMembers = () => {
  const z = useZero();

  return (slug: string, memberIds: ReadonlyArray<string>) => {
    if (memberIds.length === 0) return;

    runMutation(
      z.mutate(
        mutators.teamMember.batchAdd({
          createdAt: Date.now(),
          members: memberIds.map((memberId) => ({
            id: createId(),
            memberId,
            role: "member" as const,
          })),
          slug,
        }),
      ),
      { title: m.circles_add_members_failed() },
    );
    haptics.success();
  };
};
