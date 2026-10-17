import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

interface AddToCircleOptions {
  readonly teamSlug: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const useAddToCircle = () => {
  const z = useZero();

  const addToCircle = ({ teamSlug, memberIds }: AddToCircleOptions) => {
    const createdAt = Date.now();

    void Promise.all(
      memberIds.map(
        (memberId) =>
          observeMutation(() =>
            z.mutate(mutators.teamMember.add({ teamSlug, memberId, id: createId(), createdAt })),
          ).confirmed,
      ),
    ).then((results) => {
      if (!results.every(Boolean))
        showToast({ kind: "error", title: m.settings_workspace_invite_add_to_circle_failed() });
    });
  };

  return { addToCircle };
};
