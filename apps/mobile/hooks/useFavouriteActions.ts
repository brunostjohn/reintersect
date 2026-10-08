import type { FavouriteTarget } from "@reintersect/zero/mutations";
import { createId } from "@paralleldrive/cuid2";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { runMutation } from "@/lib/runMutation";

export interface FavouriteMove {
  readonly id: string;
  readonly beforeId: string | null;
  readonly afterId: string | null;
  readonly method: "drag" | "menu";
}

export const useFavouriteActions = () => {
  const z = useZero();
  const [rows, details] = useQuery(queries.favourites.mine());
  const ready = details.type === "complete" || rows.length > 0;

  const rowFor = (target: FavouriteTarget) =>
    rows.find((row) => {
      if (target._tag === "team") return row.teamId === target.teamId;
      if (target._tag === "person") return row.personId === target.personId;
      return row.memberAgentConversationId === target.conversationId;
    });

  const toggle = (target: FavouriteTarget) => {
    if (rowFor(target)) {
      runMutation(z.mutate(mutators.favourite.remove({ target })));
      return;
    }
    runMutation(z.mutate(mutators.favourite.add({ id: createId(), target, position: "" })));
  };

  const reorder = (change: FavouriteMove) =>
    runMutation(z.mutate(mutators.favourite.reorder({ ...change, position: "" })));

  const move = (id: string, direction: "up" | "down", method: FavouriteMove["method"] = "menu") => {
    const index = rows.findIndex((row) => row.id === id);
    const neighbour = rows[direction === "up" ? index - 1 : index + 1];
    if (index < 0 || !neighbour) return;
    const remaining = rows.filter((row) => row.id !== id);
    const neighbourIndex = remaining.findIndex((row) => row.id === neighbour.id);
    const insertIndex = direction === "up" ? neighbourIndex : neighbourIndex + 1;
    reorder({
      id,
      method,
      beforeId: remaining[insertIndex - 1]?.id ?? null,
      afterId: remaining[insertIndex]?.id ?? null,
    });
  };

  return { rows, details, ready, rowFor, toggle, move, reorder };
};
