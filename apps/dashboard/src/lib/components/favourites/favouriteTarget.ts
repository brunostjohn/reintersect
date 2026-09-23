import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { FavouriteTarget } from "@reintersect/zero/mutations";
import type { ReorderIntent } from "$lib/dnd/sortable";
import { Match } from "effect";
import { moveIntent as moveRowIntent } from "$lib/dnd/sortable";

export type FavouriteRow = QueryResultType<typeof queries.favourites.mine>[number];
export type MoveDirection = "up" | "down";

interface MoveIntentOptions {
  readonly rows: ReadonlyArray<FavouriteRow>;
  readonly id: string;
  readonly direction: MoveDirection;
}

export const favouriteTargetId = (target: FavouriteTarget) =>
  Match.valueTags(target, {
    team: ({ teamId }) => teamId,
    person: ({ personId }) => personId,
    conversation: ({ conversationId }) => conversationId,
  });

export const favouriteTargetKey = (target: FavouriteTarget) =>
  `${target._tag}:${favouriteTargetId(target)}`;

export const rowMatchesTarget = (row: FavouriteRow, target: FavouriteTarget) =>
  Match.valueTags(target, {
    team: ({ teamId }) => row.teamId === teamId,
    person: ({ personId }) => row.personId === personId,
    conversation: ({ conversationId }) => row.memberAgentConversationId === conversationId,
  });

export const favouriteTargetOf = (row: FavouriteRow): FavouriteTarget | null => {
  if (row.teamId !== null) return { _tag: "team", teamId: row.teamId };
  if (row.personId !== null) return { _tag: "person", personId: row.personId };
  if (row.memberAgentConversationId !== null) {
    return { _tag: "conversation", conversationId: row.memberAgentConversationId };
  }

  return null;
};

export const hasResolvedTarget = (row: FavouriteRow) =>
  row.team?.teamMembers !== undefined ||
  row.person?.user !== undefined ||
  row.memberAgentConversation !== undefined;

export const moveIntent = ({ rows, id, direction }: MoveIntentOptions) =>
  moveRowIntent({ items: rows, id, direction: direction === "up" ? "before" : "after" });

export const reorderIndexes = (rows: ReadonlyArray<FavouriteRow>, intent: ReorderIntent) => {
  const remaining = rows.filter((row) => row.id !== intent.id);
  const before = remaining.findIndex((row) => row.id === intent.beforeId);

  return {
    fromIndex: rows.findIndex((row) => row.id === intent.id),
    toIndex: intent.beforeId === null ? 0 : before + 1,
  };
};
