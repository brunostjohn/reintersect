import type { GroupingResult } from "@reintersect/slack-export/grouping";
import type {
  NormalizedProposal,
  NormalizedProposalGroup,
  ProposalSkipReason,
} from "@reintersect/slack-export/proposal";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";

export const awaitingProbe = {
  activityProbeQueuedAt: { not: null },
  activityProbedAt: null,
} satisfies Prisma.SlackImportChannelWhereInput;

export interface ApplyProposalMetadata {
  readonly model: string | null;
  readonly source: "pipeline" | "empty";
  readonly costUsd: number | null;
  readonly promptVersion: string | null;
}

export interface ApplyProposalOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly request: number;
  readonly result: GroupingResult;
  readonly metadata: ApplyProposalMetadata;
}

interface PlannedGroup {
  readonly id: string;
  readonly group: NormalizedProposalGroup;
}

interface ChannelDecisionRow {
  readonly slackChannelId: string;
  readonly groupId: string | null;
  readonly decision: "keep" | "merge" | "fold" | "skip";
  readonly skipReason: ProposalSkipReason | null;
  readonly reason: string | null;
}

const channelDecisions = (groups: ReadonlyArray<PlannedGroup>, proposal: NormalizedProposal) => {
  const grouped = Array.flatMap(groups, ({ id, group }) =>
    Array.map(
      group.channelIds,
      (slackChannelId): ChannelDecisionRow => ({
        slackChannelId,
        groupId: id,
        decision: group.channelIds.length > 1 ? "merge" : "keep",
        skipReason: null,
        reason: group.reason || null,
      }),
    ),
  );
  const folded = Array.filterMap(proposal.folds, (fold) =>
    Option.map(
      Array.get(groups, fold.groupIndex),
      ({ id }): ChannelDecisionRow => ({
        slackChannelId: fold.channelId,
        groupId: id,
        decision: "fold",
        skipReason: null,
        reason: fold.reason || null,
      }),
    ),
  );
  const skipped = Array.map(
    proposal.skipped,
    ({ channelId, reason }): ChannelDecisionRow => ({
      slackChannelId: channelId,
      groupId: null,
      decision: "skip",
      skipReason: reason,
      reason: null,
    }),
  );

  return pipe(
    [...grouped, ...folded, ...skipped],
    Array.map((row) => [row.slackChannelId, row] as const),
    HashMap.fromIterable,
    HashMap.values,
    Array.fromIterable,
  );
};

export const applyProposal = Effect.fn("slackImport.applyProposal")(function* ({
  importId,
  organizationId,
  request,
  result,
  metadata,
}: ApplyProposalOptions) {
  const db = yield* PrismaService;

  const generalTeamId = yield* db.team
    .findFirst({
      where: { orgId: organizationId, slug: "general" },
      select: { id: true },
      orderBy: { id: "asc" },
    })
    .pipe(Effect.map((team) => team?.id ?? null));
  const groups = Array.map(result.groups, (group): PlannedGroup => ({ id: createId(), group }));
  const probeRanks = HashMap.fromIterable(
    Array.map(result.probeChannelIds, (slackChannelId, rank) => [slackChannelId, rank] as const),
  );
  const reviewChannelIds = HashSet.fromIterable(result.reviewChannelIds);
  const rows = Array.map(channelDecisions(groups, result), (row) => ({
    ...row,
    probeRank: Option.getOrNull(HashMap.get(probeRanks, row.slackChannelId)),
    needsReview: HashSet.has(reviewChannelIds, row.slackChannelId),
  }));
  const privateData = {
    proposalModel: metadata.model,
    proposalSource: metadata.source,
    proposalCostUsd: metadata.costUsd,
    proposalPromptVersion: metadata.promptVersion,
  };

  const written = yield* db.$transaction(
    Effect.gen(function* () {
      const claimed = yield* db.slackImport.updateMany({
        where: {
          id: importId,
          status: "active",
          circlesConfirmedAt: null,
          proposalStatus: "running",
        },
        data: { proposalStatus: "completed" },
      });

      if (claimed.count === 0) return false;

      const confirmed = yield* db.slackImportGroup.aggregate({
        where: { importId, confirmed: true },
        _max: { position: true },
      });
      const firstPosition = (confirmed._max.position ?? -1) + 1;

      yield* db.slackImportGroup.deleteMany({ where: { importId, confirmed: false } });
      yield* db.slackImportGroup.createMany({
        data: Array.map(groups, ({ id, group }, index) => ({
          id,
          importId,
          name: group.name,
          emoji: group.emoji,
          isGeneral: group.isGeneral,
          proposedReason: group.reason || null,
          position: firstPosition + index,
          confirmed: false,
          teamId: group.isGeneral ? generalTeamId : null,
        })),
      });
      yield* db.$executeRaw(Prisma.sql`
        UPDATE "SlackImportChannel" AS c
        SET "groupId" = v.group_id,
          "decision" = v.decision::"SlackImportChannelDecision",
          "skipReason" = v.skip_reason::"SlackImportChannelSkipReason",
          "proposedReason" = v.reason,
          "needsReview" = v.needs_review,
          "activityProbeQueuedAt" = CASE
            WHEN v.probe_rank IS NOT NULL THEN (now() AT TIME ZONE 'UTC') + v.probe_rank * interval '1 millisecond'
            WHEN c."activityProbedAt" IS NULL THEN NULL
            ELSE c."activityProbeQueuedAt"
          END,
          "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM unnest(
          ${Array.map(rows, ({ slackChannelId }) => slackChannelId)}::text[],
          ${Array.map(rows, ({ groupId }) => groupId)}::text[],
          ${Array.map(rows, ({ decision }) => decision)}::text[],
          ${Array.map(rows, ({ skipReason }) => skipReason)}::text[],
          ${Array.map(rows, ({ reason }) => reason)}::text[],
          ${Array.map(rows, ({ probeRank }) => probeRank)}::int[],
          ${Array.map(rows, ({ needsReview }) => needsReview)}::boolean[]
        ) AS v(slack_channel_id, group_id, decision, skip_reason, reason, probe_rank, needs_review)
        WHERE c."importId" = ${importId} AND c."slackChannelId" = v.slack_channel_id
      `);
      yield* db.slackImportPrivate.upsert({
        where: { importId },
        create: { importId, ...privateData },
        update: privateData,
      });
      yield* db.slackImportPrivate.updateMany({
        where: { importId, proposalRequestCount: { lt: request + 1 } },
        data: { proposalRequestCount: request + 1 },
      });
      yield* db.slackImport.updateMany({
        where: {
          id: importId,
          probeStatus: { in: ["idle", "completed", "skipped", "failed"] },
          channels: { some: awaitingProbe },
        },
        data: { probeStatus: "queued" },
      });

      return true;
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.proposal.request": request,
    "slack_import.proposal.source": metadata.source,
    "slack_import.proposal.groups": result.groups.length,
    "slack_import.proposal.folded": result.folds.length,
    "slack_import.proposal.skipped": result.skipped.length,
    "slack_import.proposal.inactive": Array.filter(
      result.skipped,
      ({ reason }) => reason === "inactive",
    ).length,
    "slack_import.proposal.flagged": result.reviewChannelIds.length,
    "slack_import.proposal.probe_queued": result.probeChannelIds.length,
    "slack_import.proposal.written": written,
  });

  return written;
});
