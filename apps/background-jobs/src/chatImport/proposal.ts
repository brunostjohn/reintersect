import type { ChannelKindDecided } from "@reintersect/chat-import/channelKind";
import type { GroupingInput, GroupingResult } from "@reintersect/chat-import/grouping";
import type { ChatImportProvider, ChatImportRow } from "#chatImport/types";
import {
  BOT_FEED_MIN_SAMPLED_MESSAGES,
  GROUPING_PROMPT_VERSION,
} from "@reintersect/chat-import/grouping";
import { PrismaService } from "@reintersect/database";
import { PRIVATE_THREAD_KIND } from "@reintersect/zero/chatImport/privacy";
import { Array, Clock, Duration, Effect, HashSet, Option, Order } from "effect";
import { withImportAiPrivacy } from "#chatImport/aiPrivacy";
import { proposeChannelKinds } from "#chatImport/channelKind/propose";
import { chatModeFlag } from "#chatImport/chatMode";
import { CHAT_IMPORT_GROUPING_CAPS, chatImportGroupingConfig } from "#chatImport/grouping/config";
import { runGroupingPipeline } from "#chatImport/grouping/pipeline";
import { loadMatchCircles, loadMatchedMembers } from "#chatImport/matching/load";
import { regroupForChat } from "#chatImport/matching/regroup";
import { applyProposal, awaitingProbe } from "#chatImport/proposalApply";
import { loadProposalDraft, saveProposalDraft } from "#chatImport/proposalDraft";
import { providerLabelOf } from "#chatImport/provider";
import { importAnalyticsSession, loadActiveImport, transitionTrack } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { ensureActivityEvidence } from "#chatImport/slack/activitySweep";

const DAY_MS = Duration.toMillis(Duration.days(1));

interface RunCircleProposalOptions {
  readonly importId: string;
  readonly request: number;
}

interface LoadGroupingInputOptions {
  readonly importId: string;
  readonly provider: ChatImportProvider;
  readonly windowDays: number;
}

const loadGroupingInput = Effect.fn("chatImport.loadGroupingInput")(function* ({
  importId,
  provider,
  windowDays,
}: LoadGroupingInputOptions) {
  const db = yield* PrismaService;

  const [channels, people, shared] = yield* Effect.all(
    [
      db.chatImportChannel.findMany({
        where: { importId, kind: { not: PRIVATE_THREAD_KIND } },
        select: {
          sourceChannelId: true,
          name: true,
          topic: true,
          purpose: true,
          memberCount: true,
          memberSourceIds: true,
          activeDaysInWindow: true,
          recentMessageCount: true,
          sampledMessageCount: true,
          botMessageCount: true,
          humanAuthorCount: true,
          botNames: true,
          activityCoveredSince: true,
          membersUnknown: true,
          isArchived: true,
          isPrivate: true,
          isGeneral: true,
          sourceCreatedAt: true,
          newestMessageAt: true,
          kind: true,
          categoryName: true,
        },
        orderBy: { sourceChannelId: "asc" },
      }),
      db.chatImportPerson.findMany({
        where: { importId },
        select: { sourceUserId: true, isBot: true, isDeleted: true },
        orderBy: { sourceUserId: "asc" },
      }),
      db.chatImportChannel.findMany({
        where: { importId, sharedWithTeamIds: { isEmpty: false } },
        select: { sourceChannelId: true },
        orderBy: { sourceChannelId: "asc" },
      }),
    ],
    { concurrency: 3 },
  );
  const nowMs = yield* Clock.currentTimeMillis;

  return {
    sharedChannelIds: Array.map(shared, ({ sourceChannelId }) => sourceChannelId),
    providerLabel: providerLabelOf(provider),
    channels: Array.map(
      channels,
      ({ sourceCreatedAt, newestMessageAt, activityCoveredSince, ...channel }) => ({
        ...channel,
        sourceCreatedAtMs: sourceCreatedAt?.getTime() ?? null,
        newestMessageAtMs: newestMessageAt?.getTime() ?? null,
        activityCoveredSinceMs: activityCoveredSince?.getTime() ?? null,
      }),
    ),
    people,
    nowMs,
    windowDays,
  };
});

interface EvidenceStatsOptions {
  readonly input: GroupingInput;
  readonly result: GroupingResult;
}

const evidenceStats = ({ input, result }: EvidenceStatsOptions) => {
  const sampledEnough = HashSet.fromIterable(
    Array.filterMap(input.channels, (channel) =>
      Option.liftPredicate(
        channel.sourceChannelId,
        () => (channel.sampledMessageCount ?? 0) >= BOT_FEED_MIN_SAMPLED_MESSAGES,
      ),
    ),
  );

  return {
    botFeedsFromEvidence: Array.filter(
      result.skipped,
      ({ channelId, reason }) => reason === "botFeed" && HashSet.has(sampledEnough, channelId),
    ).length,
    coverageDays: Array.match(
      Array.filterMap(input.channels, (channel) =>
        Option.fromNullable(channel.activityCoveredSinceMs),
      ),
      {
        onEmpty: () => 0,
        onNonEmpty: (covered) =>
          Math.round((input.nowMs - Array.max(covered, Order.number)) / DAY_MS),
      },
    ),
  };
};

const requestCounted = Effect.fn("chatImport.proposalRequestCounted")(function* ({
  importId,
  request,
}: RunCircleProposalOptions) {
  const db = yield* PrismaService;

  const counted = yield* db.chatImportPrivate.count({
    where: { importId, proposalRequestCount: { gt: request } },
  });

  return counted > 0;
});

const scheduleAwaitingProbe = Effect.fn("chatImport.scheduleAwaitingProbe")(function* ({
  importId,
  request,
}: RunCircleProposalOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const due = yield* db.chatImport.count({
    where: {
      id: importId,
      provider: "slack",
      status: "active",
      probeStatus: "queued",
      channels: { some: awaitingProbe },
    },
  });

  yield* Effect.when(scheduling.probe({ importId, continuation: request }), () => due > 0);

  return due > 0;
});

interface MatchChatProposalOptions {
  readonly imported: ChatImportRow;
  readonly input: GroupingInput;
  readonly result: GroupingResult;
  readonly kinds: ReadonlyMap<string, ChannelKindDecided>;
}

const matchChatProposal = Effect.fn("chatImport.matchChatProposal")(function* ({
  imported,
  input,
  result,
  kinds,
}: MatchChatProposalOptions) {
  const [circles, members] = yield* Effect.all(
    [loadMatchCircles(imported), loadMatchedMembers(imported.id)],
    { concurrency: 2 },
  );
  const proposal = regroupForChat({ result, channels: input.channels, kinds, circles, members });

  yield* Effect.annotateCurrentSpan({
    "chat_import.matching.matched": Array.filter(proposal.plans, (plan) =>
      Option.exists(plan, ({ match }) => Option.isSome(match)),
    ).length,
    "chat_import.matching.passed_over": Array.filter(proposal.plans, (plan) =>
      Option.exists(plan, ({ passedOver }) => Option.isSome(passedOver)),
    ).length,
  });

  return { proposal, circles };
});

export const runCircleProposal = Effect.fn("chatImport.runCircleProposal")(function* ({
  importId,
  request,
}: RunCircleProposalOptions) {
  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.proposal.request": request,
  });

  const active = yield* loadActiveImport(importId);
  const pending = Option.filter(active, ({ circlesConfirmedAt }) => circlesConfirmedAt === null);

  if (Option.isNone(pending)) return;

  const imported = pending.value;
  const counted = yield* requestCounted({ importId, request });

  if (counted && imported.proposalStatus === "completed") {
    const probeScheduled = yield* scheduleAwaitingProbe({ importId, request });

    yield* Effect.annotateCurrentSpan({
      "slack_import.proposal.already_applied": true,
      "slack_import.proposal.probe_scheduled": probeScheduled,
    });
    return;
  }

  const started = yield* transitionTrack({
    importId,
    track: "proposal",
    from: ["idle", "queued", "running", "completed", "failed"],
    to: "running",
  });

  if (!started) return;

  const evidenceReady = yield* Effect.if(imported.provider === "slack", {
    onTrue: () => ensureActivityEvidence(importId),
    onFalse: () => Effect.succeed(true),
  });

  yield* Effect.annotateCurrentSpan({ "slack_import.proposal.reconnect_required": !evidenceReady });

  if (!evidenceReady) return;

  const config = yield* Effect.orDie(chatImportGroupingConfig);
  const chat = yield* chatModeFlag(imported.organizationId);
  const { sharedChannelIds, ...input } = yield* loadGroupingInput({
    importId,
    provider: imported.provider,
    windowDays: imported.windowDays,
  });
  const kinds = yield* Effect.transposeMapOption(
    Option.liftPredicate(input.providerLabel, () => chat),
    (providerLabel) =>
      proposeChannelKinds({
        importId,
        providerLabel,
        model: config.escalationModel,
        providerOrder: Option.getOrUndefined(config.escalationProviderOrder),
        allowFallbacks: config.allowProviderFallbacks,
        reasoningEffort: config.escalationReasoningEffort,
      }).pipe(withImportAiPrivacy(imported.provider)),
  );
  const draft = yield* loadProposalDraft({ importId, request });
  const grouping = yield* runGroupingPipeline({
    importId,
    workspaceName: imported.sourceWorkspaceName ?? "",
    request,
    input,
    draft,
    saveDraft: (staged) => saveProposalDraft({ importId, draft: staged }),
    config,
    caps: CHAT_IMPORT_GROUPING_CAPS,
    sharedChannelIds,
    conversationChannelIds: Option.match(kinds, {
      onNone: () => [],
      onSome: (decided) =>
        Array.filterMap(Array.fromIterable(decided.kinds), ([sourceChannelId, { kind }]) =>
          Option.liftPredicate(sourceChannelId, () => kind === "posts"),
        ),
    }),
  }).pipe(withImportAiPrivacy(imported.provider));
  const { costUsd, models, timingsMs } = grouping;
  const matched = yield* Effect.transposeMapOption(kinds, (decided) =>
    matchChatProposal({ imported, input, result: grouping.result, kinds: decided.kinds }),
  );
  const result = Option.match(matched, {
    onNone: () => grouping.result,
    onSome: ({ proposal }) => proposal.result,
  });
  const source = Array.some(result.groups, (group) => !group.isGeneral) ? "pipeline" : "empty";
  const analytics = yield* importAnalyticsSession(imported);
  const written = yield* applyProposal({
    importId,
    organizationId: imported.organizationId,
    request,
    result,
    metadata: { model: models.naming, source, costUsd, promptVersion: GROUPING_PROMPT_VERSION },
    chat: Option.map(matched, ({ proposal, circles }) => ({ plans: proposal.plans, circles })),
  });
  const committedAnalytics = Option.filter(analytics, () => written);
  const evidence = evidenceStats({ input, result });
  const chatCounts = Option.zipWith(kinds, matched, ({ asked }, { proposal }) => {
    const plans = Array.getSomes(proposal.plans);

    return {
      chat_circles: Array.filter(plans, ({ kind }) => kind === "chat").length,
      conversation_circles: Array.filter(plans, ({ kind }) => kind === "posts").length,
      existing_matches: Array.filter(plans, ({ match }) => Option.isSome(match)).length,
      kind_questions: asked,
    };
  });

  yield* Option.match(committedAnalytics, {
    onNone: () => Effect.void,
    onSome: (session) =>
      session.capture("import_circles_proposed", {
        import_id: importId,
        provider: imported.provider,
        request,
        source,
        circles: result.stats.circles,
        folded: result.stats.folded,
        skipped: result.stats.skipped,
        inactive: result.stats.inactive,
        bot_feeds: result.stats.botFeeds,
        bot_feeds_from_evidence: evidence.botFeedsFromEvidence,
        flagged: result.stats.flagged,
        merged_for_cap: result.stats.mergedForCap,
        escalated: result.stats.escalated,
        probe_queued: result.stats.probeQueued,
        sweep_pages: imported.activitySweepPages ?? 0,
        sweep_coverage_days: evidence.coverageDays,
        cost_usd: costUsd,
        map_ms: timingsMs.map,
        naming_ms: timingsMs.naming,
        escalation_ms: timingsMs.escalation,
        assemble_ms: timingsMs.assemble,
        ...Option.getOrElse(chatCounts, () => ({})),
        $insert_id: `chat-import-circles-proposed-${importId}-${request}`,
      }),
  });

  const probeScheduled = yield* Effect.if(written, {
    onTrue: () => scheduleAwaitingProbe({ importId, request }),
    onFalse: () => Effect.succeed(false),
  });

  yield* Effect.annotateCurrentSpan({
    "slack_import.proposal.source": source,
    "slack_import.proposal.written": written,
    "slack_import.proposal.probe_scheduled": probeScheduled,
  });
});
