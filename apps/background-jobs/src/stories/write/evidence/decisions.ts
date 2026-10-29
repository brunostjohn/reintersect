import type { EvidenceDraft, EvidenceLoadOptions, EvidenceMoment } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, HashMap, HashSet, Option } from "effect";
import { removedDecisionIds } from "#stories/removedDecisions";
import { createdAfter, keysOf, provenanceGate, sourcesBy } from "./draft.ts";
import { cutExcerpt, joinSentences } from "./excerpt.ts";
import { keepNewestPerSource } from "./rank.ts";

export const DECISIONS_PER_SOURCE = 5;

export const loadDecisionEvidence = Effect.fn("stories.write.evidence.decisions")(function* ({
  organizationId,
  sources,
  since,
}: EvidenceLoadOptions) {
  const db = yield* PrismaService;

  const byDecision = sourcesBy(
    Array.filter(sources, ({ kind }) => kind === "decision"),
    ({ decisionId }) => decisionId,
  );
  const byPost = sourcesBy(
    Array.filter(sources, ({ kind }) => kind === "conversation"),
    ({ postId }) => postId,
  );
  const decisionIds = keysOf(byDecision);
  const postIds = keysOf(byPost);

  if (Array.isEmptyReadonlyArray(decisionIds) && Array.isEmptyReadonlyArray(postIds))
    return { drafts: Array.empty<EvidenceDraft>(), moments: Array.empty<EvidenceMoment>() };

  const rows = yield* db.teamMessageBoardPostDecision.findMany({
    where: {
      post: { team: { orgId: organizationId } },
      OR: [{ id: { in: decisionIds } }, { postId: { in: postIds } }],
      ...createdAfter(since),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      postId: true,
      titleText: true,
      summaryText: true,
      resolvedById: true,
      createdAt: true,
    },
  });

  const removed = yield* removedDecisionIds(Array.map(rows, ({ id }) => id));
  const attributed = Array.filterMap(
    Array.filter(rows, ({ id }) => !HashSet.has(removed, id)),
    (row) =>
      Option.map(
        Option.orElse(HashMap.get(byDecision, row.id), () => HashMap.get(byPost, row.postId)),
        (source) => ({ row, source }),
      ),
  );

  return {
    drafts: keepNewestPerSource(
      Array.map(attributed, ({ row, source }) => ({
        id: `decision:${row.id}`,
        kind: "decision" as const,
        provenance: {
          kind: "decision" as const,
          ref: row.id,
          quote: null,
          ...provenanceGate(source.gate),
        },
        gate: source.gate,
        at: DateTime.unsafeFromDate(row.createdAt),
        authorMemberId: row.resolvedById,
        sourceKey: source.sourceKey,
        excerpt: cutExcerpt(joinSentences([`Decision: ${row.titleText}`, row.summaryText])),
        phase: null,
      })),
      DECISIONS_PER_SOURCE,
    ),
    moments: Array.map(attributed, ({ row }) => ({
      postId: row.postId,
      at: DateTime.unsafeFromDate(row.createdAt),
      messageIds: Array.empty<string>(),
    })),
  };
});
