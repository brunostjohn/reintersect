import type { CallDebriefCandidateGroup } from "@reintersect/calls";
import type { Prisma } from "@reintersect/database";
import type { DebriefCircle, DebriefMemory } from "./types";
import { MEMORY_SOURCE_LINK_SELECT, memorySourceLabel, scopeKey } from "@reintersect/agent-memory";
import { Array, Option, pipe } from "effect";

export const debriefCircleScopeKey = ({ organizationId, teamId }: DebriefCircle) =>
  scopeKey({ kind: "circle", organizationId, teamId });

const earlierSourceWhere = ({ callId, teamId }: DebriefCircle) =>
  ({
    conversationId: null,
    AND: [
      { OR: [{ postId: null, callId: null }, { post: { teamId } }, { call: { teamId } }] },
      { OR: [{ callId: null }, { callId: { not: callId } }] },
    ],
  }) satisfies Prisma.AgentMemoryProvenanceWhereInput;

export const debriefMemoryWhere = (circle: DebriefCircle) =>
  ({
    organizationId: circle.organizationId,
    scopeKey: debriefCircleScopeKey(circle),
    forgottenAt: null,
    retiredAt: null,
    provenance: { some: earlierSourceWhere(circle) },
  }) satisfies Prisma.AgentMemoryWhereInput;

export const debriefMemorySelect = (circle: DebriefCircle) =>
  ({
    id: true,
    text: true,
    dueAt: true,
    entities: { select: { name: true, normalizedName: true, type: true } },
    supersededBy: {
      select: {
        text: true,
        provenance: { where: { callId: circle.callId }, select: { id: true }, take: 1 },
      },
    },
    provenance: {
      where: earlierSourceWhere(circle),
      orderBy: [{ observedAt: "desc" }, { id: "desc" }],
      take: 1,
      select: { ...MEMORY_SOURCE_LINK_SELECT, callId: true },
    },
  }) satisfies Prisma.AgentMemorySelect;

type DebriefMemoryRow = Prisma.AgentMemoryGetPayload<{
  select: ReturnType<typeof debriefMemorySelect>;
}>;

const debriefMemoryCompany = (row: Pick<DebriefMemoryRow, "entities">) =>
  pipe(
    Array.findFirst(row.entities, ({ type }) => type === "organisation"),
    Option.map(({ name }) => name),
    Option.getOrNull,
  );

export const toDebriefMemory =
  (group: CallDebriefCandidateGroup) =>
  (row: DebriefMemoryRow): Option.Option<DebriefMemory> =>
    Option.map(Array.head(row.provenance), (source) => ({
      id: row.id,
      group,
      text: row.text,
      dueAt: row.dueAt,
      source: {
        callId: source.callId,
        label: memorySourceLabel(source),
        observedAt: source.observedAt,
      },
      replacedBy: pipe(
        Option.fromNullable(row.supersededBy),
        Option.map((next) => ({ text: next.text, onThisCall: next.provenance.length > 0 })),
        Option.getOrNull,
      ),
      company: debriefMemoryCompany(row),
    }));
