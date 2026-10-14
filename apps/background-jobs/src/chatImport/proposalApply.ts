import type { GroupingResult } from "@reintersect/chat-import/grouping";
import type { MatchCircle } from "@reintersect/chat-import/matching";
import type {
  NormalizedProposal,
  NormalizedProposalGroup,
  ProposalSkipReason,
} from "@reintersect/chat-import/proposal";
import type { ChatGroupPlan } from "#chatImport/matching/regroup";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";

export const awaitingProbe = {
  activityProbeQueuedAt: { not: null },
  activityProbedAt: null,
} satisfies Prisma.ChatImportChannelWhereInput;

export interface ApplyProposalMetadata {
  readonly model: string | null;
  readonly source: "pipeline" | "empty";
  readonly costUsd: number | null;
  readonly promptVersion: string | null;
}

export interface ApplyChatProposal {
  readonly plans: ReadonlyArray<Option.Option<ChatGroupPlan>>;
  readonly circles: ReadonlyArray<MatchCircle>;
}

export interface ApplyProposalOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly request: number;
  readonly result: GroupingResult;
  readonly metadata: ApplyProposalMetadata;
  readonly chat?: Option.Option<ApplyChatProposal>;
}

interface PlannedGroup {
  readonly id: string;
  readonly group: NormalizedProposalGroup;
}

const circleNameOf = (circles: ReadonlyArray<MatchCircle>, teamId: string) =>
  Option.map(
    Array.findFirst(circles, (circle) => circle.teamId === teamId),
    ({ name }) => name,
  );

export const chatGroupColumns = ({ plans, circles }: ApplyChatProposal, index: number) =>
  Option.match(Option.flatten(Array.get(plans, index)), {
    onNone: () => ({}),
    onSome: ({ kind, match, passedOver }: ChatGroupPlan) => ({
      kind,
      ...Option.match(match, {
        onNone: () => ({}),
        onSome: ({ teamId, source, nameScore, sharedMembers, memberOverlap }) => ({
          teamId,
          matchSource: source,
          matchFacts: { nameScore, sharedMembers, memberOverlap },
        }),
      }),
      ...Option.match(passedOver, {
        onNone: () => ({}),
        onSome: ({ teamId, reason }) => ({
          matchFacts: {
            passedOver: {
              teamId,
              reason,
              name: Option.getOrNull(circleNameOf(circles, teamId)),
            },
          },
        }),
      }),
    }),
  });

interface ChannelDecisionRow {
  readonly sourceChannelId: string;
  readonly groupId: string | null;
  readonly decision: "keep" | "merge" | "fold" | "skip";
  readonly skipReason: ProposalSkipReason | null;
  readonly reason: string | null;
}

const channelDecisions = (groups: ReadonlyArray<PlannedGroup>, proposal: NormalizedProposal) => {
  const grouped = Array.flatMap(groups, ({ id, group }) =>
    Array.map(
      group.channelIds,
      (sourceChannelId): ChannelDecisionRow => ({
        sourceChannelId,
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
        sourceChannelId: fold.channelId,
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
      sourceChannelId: channelId,
      groupId: null,
      decision: "skip",
      skipReason: reason,
      reason: null,
    }),
  );

  return pipe(
    [...grouped, ...folded, ...skipped],
    Array.map((row) => [row.sourceChannelId, row] as const),
    HashMap.fromIterable,
    HashMap.values,
    Array.fromIterable,
  );
};

export const applyProposal = Effect.fn("chatImport.applyProposal")(function* ({
  importId,
  organizationId,
  request,
  result,
  metadata,
  chat = Option.none(),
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
    Array.map(result.probeChannelIds, (sourceChannelId, rank) => [sourceChannelId, rank] as const),
  );
  const reviewChannelIds = HashSet.fromIterable(result.reviewChannelIds);
  const rows = Array.map(channelDecisions(groups, result), (row) => ({
    ...row,
    probeRank: Option.getOrNull(HashMap.get(probeRanks, row.sourceChannelId)),
    needsReview: HashSet.has(reviewChannelIds, row.sourceChannelId),
  }));
  const privateData = {
    proposalModel: metadata.model,
    proposalSource: metadata.source,
    proposalCostUsd: metadata.costUsd,
    proposalPromptVersion: metadata.promptVersion,
  };

  const written = yield* db.$transaction(
    Effect.gen(function* () {
      const claimed = yield* db.chatImport.updateMany({
        where: {
          id: importId,
          status: "active",
          circlesConfirmedAt: null,
          proposalStatus: "running",
        },
        data: {
          proposalStatus: "completed",
          ...(Option.isSome(chat) ? { historyMode: "chat" as const } : {}),
        },
      });

      if (claimed.count === 0) return false;

      const confirmed = yield* db.chatImportGroup.aggregate({
        where: { importId, confirmed: true },
        _max: { position: true },
      });
      const firstPosition = (confirmed._max.position ?? -1) + 1;

      yield* db.chatImportGroup.deleteMany({ where: { importId, confirmed: false } });
      yield* db.chatImportGroup.createMany({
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
          ...Option.match(chat, {
            onNone: () => ({}),
            onSome: (proposal) => chatGroupColumns(proposal, index),
          }),
        })),
      });
      yield* db.$executeRaw(Prisma.sql`
        UPDATE "ChatImportChannel" AS c
        SET "groupId" = v.group_id,
          "decision" = v.decision::"ChatImportChannelDecision",
          "skipReason" = v.skip_reason::"ChatImportChannelSkipReason",
          "proposedReason" = v.reason,
          "needsReview" = v.needs_review,
          "activityProbeQueuedAt" = CASE
            WHEN v.probe_rank IS NOT NULL THEN (now() AT TIME ZONE 'UTC') + v.probe_rank * interval '1 millisecond'
            WHEN c."activityProbedAt" IS NULL THEN NULL
            ELSE c."activityProbeQueuedAt"
          END,
          "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM unnest(
          ${Array.map(rows, ({ sourceChannelId }) => sourceChannelId)}::text[],
          ${Array.map(rows, ({ groupId }) => groupId)}::text[],
          ${Array.map(rows, ({ decision }) => decision)}::text[],
          ${Array.map(rows, ({ skipReason }) => skipReason)}::text[],
          ${Array.map(rows, ({ reason }) => reason)}::text[],
          ${Array.map(rows, ({ probeRank }) => probeRank)}::int[],
          ${Array.map(rows, ({ needsReview }) => needsReview)}::boolean[]
        ) AS v(slack_channel_id, group_id, decision, skip_reason, reason, probe_rank, needs_review)
        WHERE c."importId" = ${importId} AND c."sourceChannelId" = v.slack_channel_id
      `);
      yield* db.chatImportPrivate.upsert({
        where: { importId },
        create: { importId, ...privateData },
        update: privateData,
      });
      yield* db.chatImportPrivate.updateMany({
        where: { importId, proposalRequestCount: { lt: request + 1 } },
        data: { proposalRequestCount: request + 1 },
      });
      yield* db.chatImport.updateMany({
        where: {
          id: importId,
          provider: "slack",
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
