import type {
  NormalizedProposalFold,
  NormalizedProposalGroup,
  ProposalChannel,
  ProposalSkip,
} from "@reintersect/slack-export/proposal";
import type { SlackImportChannelRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import {
  CIRCLE_PROPOSAL_PROMPT_VERSION,
  normalizeProposal,
  prepareProposalInput,
} from "@reintersect/slack-export/proposal";
import { Array, Effect, Either, Option, pipe } from "effect";
import { proposeCircles } from "#slackImport/proposalModel";
import { loadActiveImport, transitionTrack } from "#slackImport/runState";

const toProposalChannel = (channel: SlackImportChannelRow): ProposalChannel => ({
  slackChannelId: channel.slackChannelId,
  name: channel.name,
  topic: channel.topic,
  purpose: channel.purpose,
  memberCount: channel.memberCount,
  activeDaysInWindow: channel.activeDaysInWindow,
  isArchived: channel.isArchived,
  isPrivate: channel.isPrivate,
  isGeneral: channel.isGeneral,
  memberSlackIds: channel.memberSlackIds,
  slackCreatedAtMs: channel.slackCreatedAt?.getTime() ?? null,
  newestMessageAtMs: channel.newestMessageAt?.getTime() ?? null,
});

interface WriteGroupOptions {
  readonly importId: string;
  readonly group: NormalizedProposalGroup;
  readonly position: number;
  readonly generalTeamId: string | null;
}

const writeGroup = Effect.fn("slackImport.writeProposalGroup")(function* ({
  importId,
  group,
  position,
  generalTeamId,
}: WriteGroupOptions) {
  const db = yield* PrismaService;

  const { id: groupId } = yield* db.slackImportGroup.create({
    data: {
      importId,
      name: group.name,
      emoji: group.emoji,
      isGeneral: group.isGeneral,
      proposedReason: group.reason || null,
      position,
      confirmed: false,
      teamId: group.isGeneral ? generalTeamId : null,
    },
    select: { id: true },
  });

  yield* db.slackImportChannel.updateMany({
    where: { importId, slackChannelId: { in: [...group.channelIds] } },
    data: {
      groupId,
      decision: group.channelIds.length > 1 ? "merge" : "keep",
      skipReason: null,
      proposedReason: group.reason || null,
    },
  });

  return groupId;
});

interface WriteFoldsOptions {
  readonly importId: string;
  readonly folds: ReadonlyArray<NormalizedProposalFold>;
  readonly groupIds: ReadonlyArray<string>;
}

const writeFolds = Effect.fn("slackImport.writeProposalFolds")(function* ({
  importId,
  folds,
  groupIds,
}: WriteFoldsOptions) {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    Array.filterMap(folds, (fold) =>
      Option.map(Array.get(groupIds, fold.groupIndex), (groupId) => ({ fold, groupId })),
    ),
    ({ fold, groupId }) =>
      db.slackImportChannel.updateMany({
        where: { importId, slackChannelId: fold.channelId },
        data: {
          groupId,
          decision: "fold",
          skipReason: null,
          proposedReason: fold.reason || null,
        },
      }),
    { discard: true },
  );
});

interface WriteSkipsOptions {
  readonly importId: string;
  readonly skipped: ReadonlyArray<ProposalSkip>;
}

const writeSkips = Effect.fn("slackImport.writeProposalSkips")(function* ({
  importId,
  skipped,
}: WriteSkipsOptions) {
  const db = yield* PrismaService;

  const byReason = Array.groupBy(skipped, ({ reason }) => reason);

  yield* Effect.forEach(
    Object.values(byReason),
    (skips) =>
      db.slackImportChannel.updateMany({
        where: {
          importId,
          slackChannelId: { in: Array.map(skips, ({ channelId }) => channelId) },
        },
        data: {
          groupId: null,
          decision: "skip",
          skipReason: Array.headNonEmpty(skips).reason,
          proposedReason: null,
        },
      }),
    { discard: true },
  );
});

interface RunCircleProposalOptions {
  readonly importId: string;
  readonly request: number;
}

export const runCircleProposal = Effect.fn("slackImport.runCircleProposal")(function* ({
  importId,
  request,
}: RunCircleProposalOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.proposal.request": request,
  });

  const active = yield* loadActiveImport(importId);
  const pending = Option.filter(active, ({ circlesConfirmedAt }) => circlesConfirmedAt === null);

  if (Option.isNone(pending)) return;

  const started = yield* transitionTrack({
    importId,
    track: "proposal",
    from: ["idle", "queued", "running", "completed", "failed"],
    to: "running",
  });

  if (!started) return;

  const imported = pending.value;
  const rows = yield* db.slackImportChannel.findMany({
    where: { importId },
    orderBy: { slackChannelId: "asc" },
  });
  const channels = Array.map(rows, toProposalChannel);
  const proposed = yield* proposeCircles({
    importId,
    workspaceName: imported.slackTeamName ?? "",
    input: prepareProposalInput(channels),
  }).pipe(Effect.either);

  if (Either.isLeft(proposed)) {
    yield* Effect.logWarning("Slack circle proposal failed", {
      importId,
      request,
      cause: proposed.left._tag,
    });
    yield* db.slackImportPrivate.updateMany({
      where: { importId, proposalRequestCount: { lt: request + 1 } },
      data: { proposalRequestCount: request + 1 },
    });
    yield* transitionTrack({ importId, track: "proposal", from: ["running"], to: "failed" });
    return;
  }

  const generated = proposed.right;
  const normalized = normalizeProposal({ proposal: generated.proposal, channels });
  const generalTeamId = yield* db.team
    .findFirst({
      where: { orgId: imported.organizationId, slug: "general" },
      select: { id: true },
      orderBy: { id: "asc" },
    })
    .pipe(Effect.map((team) => team?.id ?? null));
  const secrets = yield* db.slackImportPrivate.findUnique({
    where: { importId },
    select: { proposalRequestCount: true },
  });
  const proposalRequestCount = Math.max(secrets?.proposalRequestCount ?? 0, request + 1);
  const metadata = {
    proposalPromptVersion: generated.source === "model" ? CIRCLE_PROPOSAL_PROMPT_VERSION : null,
    proposalModel: generated.model,
    proposalSource: generated.source,
    proposalCostUsd: generated.costUsd,
    proposalRequestCount,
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

      yield* db.slackImportGroup.deleteMany({ where: { importId, confirmed: false } });

      const confirmed = yield* db.slackImportGroup.aggregate({
        where: { importId, confirmed: true },
        _max: { position: true },
      });
      const firstPosition = (confirmed._max.position ?? -1) + 1;

      const groupIds = yield* Effect.forEach(normalized.groups, (group, index) =>
        writeGroup({ importId, group, position: firstPosition + index, generalTeamId }),
      );

      yield* writeFolds({ importId, folds: normalized.folds, groupIds });
      yield* writeSkips({ importId, skipped: normalized.skipped });
      yield* db.slackImportPrivate.upsert({
        where: { importId },
        create: { importId, ...metadata },
        update: metadata,
      });

      return true;
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.proposal.source": generated.source,
    "slack_import.proposal.groups": normalized.groups.length,
    "slack_import.proposal.skipped": normalized.skipped.length,
    "slack_import.proposal.folded": normalized.folds.length,
    "slack_import.proposal.written": written,
    ...pipe(
      Option.fromNullable(generated.costUsd),
      Option.match({
        onNone: () => ({}),
        onSome: (costUsd) => ({ "slack_import.proposal.cost_usd": costUsd }),
      }),
    ),
  });
});
