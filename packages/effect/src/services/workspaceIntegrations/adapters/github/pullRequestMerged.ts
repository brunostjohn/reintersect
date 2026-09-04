import type { AnalyticsSubject } from "#services/analytics/index";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option, Schema } from "effect";
import { GithubPullRequestMergedEventSchema } from "#schema/integrations";
import { AnalyticsService } from "#services/analytics/index";
import { dbFailure } from "#services/integrations/failures";
import { NOTHING_RECONCILED } from "#services/workspaceIntegrations/webhookReconcile";

const MERGED_STATE = "merged";

const decodeMergedEvent = Schema.decodeUnknownOption(GithubPullRequestMergedEventSchema);

interface MergedPullRequest {
  readonly repositoryId: string;
  readonly repositoryFullName: string;
  readonly pullRequestNumber: number;
  readonly pullRequestUrl: string;
  readonly branchName: string;
}

interface MergeTarget {
  readonly kind: "repository" | "configuration";
  readonly rowId: string;
  readonly conversationId: string;
  readonly subject: AnalyticsSubject;
}

interface AttributionRow {
  readonly id: string;
  readonly sandbox: {
    readonly conversation: {
      readonly id: string;
      readonly memberId: string;
      readonly organizationId: string;
      readonly member: { readonly userId: string };
    };
  };
}

const targetOf = (kind: MergeTarget["kind"], row: AttributionRow): MergeTarget => ({
  kind,
  rowId: row.id,
  conversationId: row.sandbox.conversation.id,
  subject: {
    memberId: row.sandbox.conversation.memberId,
    orgId: row.sandbox.conversation.organizationId,
    userId: row.sandbox.conversation.member.userId,
  },
});

const findRepositoryTarget = Effect.fn(
  "workspaceIntegrations.github.reconcile.pullRequestMerged.findRepository",
)(function* ({ repositoryId, pullRequestNumber }: MergedPullRequest) {
  const db = yield* PrismaService;

  const row = yield* db.memberAgentConversationCodingRepository
    .findFirst({
      where: { githubRepositoryId: repositoryId, pullRequestNumber },
      select: {
        id: true,
        sandbox: {
          select: {
            conversation: {
              select: {
                id: true,
                memberId: true,
                organizationId: true,
                member: { select: { userId: true } },
              },
            },
          },
        },
      },
    })
    .pipe(Effect.mapError(dbFailure));

  return Option.map(Option.fromNullable(row), (found) => targetOf("repository", found));
});

const findConfigurationTarget = Effect.fn(
  "workspaceIntegrations.github.reconcile.pullRequestMerged.findConfiguration",
)(function* ({ repositoryId, pullRequestNumber }: MergedPullRequest) {
  const db = yield* PrismaService;

  const row = yield* db.memberAgentConversationCodingConfigurationPullRequest
    .findFirst({
      where: { githubRepositoryId: repositoryId, pullRequestNumber },
      select: {
        id: true,
        sandbox: {
          select: {
            conversation: {
              select: {
                id: true,
                memberId: true,
                organizationId: true,
                member: { select: { userId: true } },
              },
            },
          },
        },
      },
    })
    .pipe(Effect.mapError(dbFailure));

  return Option.map(Option.fromNullable(row), (found) => targetOf("configuration", found));
});

const markMerged = Effect.fn("workspaceIntegrations.github.reconcile.pullRequestMerged.markMerged")(
  function* (target: MergeTarget) {
    const db = yield* PrismaService;

    const where = { id: target.rowId, pullRequestState: { not: MERGED_STATE } };
    const data = { pullRequestState: MERGED_STATE };

    const stamped = yield* Match.value(target.kind).pipe(
      Match.when("repository", () =>
        db.memberAgentConversationCodingRepository.updateMany({ where, data }),
      ),
      Match.when("configuration", () =>
        db.memberAgentConversationCodingConfigurationPullRequest.updateMany({ where, data }),
      ),
      Match.exhaustive,
      Effect.mapError(dbFailure),
    );

    return stamped.count;
  },
);

export const reconcileMergedPullRequest = Effect.fn(
  "workspaceIntegrations.github.reconcile.pullRequestMerged",
)(function* (payload: unknown) {
  const decoded = decodeMergedEvent(payload);

  if (Option.isNone(decoded)) return NOTHING_RECONCILED;

  const { pull_request: pullRequest, repository } = decoded.value;
  const merged: MergedPullRequest = {
    repositoryId: String(repository.id),
    repositoryFullName: repository.full_name,
    pullRequestNumber: pullRequest.number,
    pullRequestUrl: pullRequest.html_url,
    branchName: pullRequest.head.ref,
  };

  const fromRepository = yield* findRepositoryTarget(merged);
  const target = Option.isSome(fromRepository)
    ? fromRepository
    : yield* findConfigurationTarget(merged);

  if (Option.isNone(target)) return NOTHING_RECONCILED;

  const stamped = yield* markMerged(target.value);

  if (stamped === 0) return NOTHING_RECONCILED;

  const analytics = yield* AnalyticsService;

  yield* analytics.forSubject(target.value.subject).capture("agent_coding_pull_request_merged", {
    conversation_id: target.value.conversationId,
    repository_id: merged.repositoryId,
    repository_full_name: merged.repositoryFullName,
    pull_request_number: merged.pullRequestNumber,
    pull_request_url: merged.pullRequestUrl,
    branch_name: merged.branchName,
    $insert_id: `pr-merged-${merged.repositoryId}-${merged.pullRequestNumber}`,
  });

  return { reconciled: stamped };
});
