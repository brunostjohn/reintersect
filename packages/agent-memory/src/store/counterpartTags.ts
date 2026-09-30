import type { Prisma } from "@reintersect/database";
import type { MemoryTag } from "#schema/index";

export const COUNTERPART_PROMISE_TAG = "counterpart_promise" satisfies MemoryTag;

export const COUNTERPART_FACT_TAG = "counterpart_fact" satisfies MemoryTag;

export const TOLD_COUNTERPART_TAG = "told_counterpart" satisfies MemoryTag;

export const COUNTERPART_TAGS = [
  COUNTERPART_PROMISE_TAG,
  COUNTERPART_FACT_TAG,
  TOLD_COUNTERPART_TAG,
] as const satisfies ReadonlyArray<MemoryTag>;

export const withoutMemoryTags = (tags: ReadonlyArray<MemoryTag>) =>
  ({ OR: [{ tag: null }, { tag: { notIn: [...tags] } }] }) satisfies Prisma.AgentMemoryWhereInput;

export const WITHOUT_COUNTERPART_TAGS_WHERE = withoutMemoryTags(COUNTERPART_TAGS);

export const counterpartPromisesOnlyFor = (memberId: string) =>
  ({
    OR: [
      { tag: null },
      { tag: { not: COUNTERPART_PROMISE_TAG } },
      { provenance: { some: { sourceKind: "call", call: { createdById: memberId } } } },
    ],
  }) satisfies Prisma.AgentMemoryWhereInput;
