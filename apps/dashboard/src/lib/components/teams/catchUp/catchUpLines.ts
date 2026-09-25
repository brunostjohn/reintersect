import type { AgentMemoryKind } from "@reintersect/database";
import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";

export type CatchUpMemory = QueryResultType<typeof queries.memories.sinceLastLook>[number];

export interface CatchUpLine {
  readonly kind: AgentMemoryKind;
  readonly label: string;
  readonly postId: string | null;
  readonly sourceId: string;
  readonly text: string;
}

interface CatchUpGroup {
  readonly kinds: readonly AgentMemoryKind[];
  readonly label: string;
}

const CATCH_UP_GROUPS: readonly CatchUpGroup[] = [
  { kinds: ["decision"], label: m.common_labels_decided() },
  { kinds: ["profile", "work_state"], label: m.circles_catch_up_group_ownership() },
  { kinds: ["commitment"], label: m.circles_catch_up_group_committed() },
];

const newestOf = (rows: readonly CatchUpMemory[], kinds: readonly AgentMemoryKind[]) =>
  rows.filter((row) => kinds.includes(row.kind)).sort((a, b) => b.createdAt - a.createdAt)[0];

export const selectCatchUpLines = (
  rows: readonly CatchUpMemory[],
  nowMs: number,
  core = false,
): readonly CatchUpLine[] => {
  const live = rows.filter((row) => (row.validUntil ?? Number.POSITIVE_INFINITY) > nowMs);

  return CATCH_UP_GROUPS.flatMap(({ kinds, label }) => {
    const picked = core
      ? (newestOf(
          live.filter((row) => row.salience === "core"),
          kinds,
        ) ?? newestOf(live, kinds))
      : newestOf(live, kinds);

    if (picked === undefined) return [];

    return [
      {
        kind: picked.kind,
        label,
        postId: picked.provenance?.postId ?? null,
        sourceId: picked.provenance?.decisionId ?? picked.provenance?.postId ?? picked.id,
        text: picked.text,
      },
    ];
  });
};

export const catchUpFingerprint = (lines: readonly CatchUpLine[]) =>
  lines.map((line) => `${line.kind}:${line.sourceId}`).join("|");
