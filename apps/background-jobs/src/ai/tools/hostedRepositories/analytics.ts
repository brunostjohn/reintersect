import type { HostedRepositoryProviderName } from "@reintersect/database/agentTranscript";
import type {
  BackendAnalyticsEventProperties,
  GithubRepositoryUnavailableReason,
  HostedRepositoryGithubFallbackReason,
  HostedRepositoryRecord,
} from "@reintersect/effect/services";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Option } from "effect";
import { HostedRepositoryTurn } from "./context";
import { hostedRepositoryProviderName } from "./summary";

const ANALYTICS_KIND = { AppSource: "app_source", AgentArtifact: "agent_artifact" } as const;

const FALLBACK_REASONS = {
  "not-configured": "not_configured",
  "not-connected": "not_connected",
  "not-organization": "not_organization",
  "other-organization": "other_organization",
  "app-not-installed": "app_not_installed",
  suspended: "suspended",
  "missing-permission": "missing_permission",
  "selected-repositories": "selected_repositories",
  unavailable: "unavailable",
} as const satisfies Record<
  GithubRepositoryUnavailableReason,
  HostedRepositoryGithubFallbackReason
>;

const hostedAnalytics = Effect.gen(function* () {
  const analytics = yield* AnalyticsService;
  const { memberId, orgId, userId } = yield* CurrentUser;
  const { agentKind } = yield* HostedRepositoryTurn;

  return { session: analytics.forSubject({ memberId, orgId, userId }), agentKind };
});

const repositoryProperties = (repository: HostedRepositoryRecord) => ({
  repository_id: repository.id,
  kind: ANALYTICS_KIND[repository.kind],
  provider: hostedRepositoryProviderName(repository),
});

interface CaptureCreatedOptions {
  readonly repository: HostedRepositoryRecord;
  readonly linkedApp: boolean;
  readonly requestedProvider: Option.Option<HostedRepositoryProviderName>;
  readonly githubUnavailableReason: Option.Option<GithubRepositoryUnavailableReason>;
}

export const captureRepositoryCreated = Effect.fn("ai.hostedRepositories.captureCreated")(
  function* ({
    repository,
    linkedApp,
    requestedProvider,
    githubUnavailableReason,
  }: CaptureCreatedOptions) {
    const { session, agentKind } = yield* hostedAnalytics;

    yield* session.capture("hosted_repository_created", {
      ...repositoryProperties(repository),
      agent_kind: agentKind,
      linked_app: linkedApp,
      requested_provider: Option.getOrElse(requestedProvider, () => "default" as const),
      ...Option.match(githubUnavailableReason, {
        onNone: () => ({}),
        onSome: (reason) => ({ github_unavailable_reason: FALLBACK_REASONS[reason] }),
      }),
    });
  },
  logAndIgnoreFailure({ label: "Could not capture the hosted repository creation" }),
);

type PushedProperties = Pick<
  BackendAnalyticsEventProperties["hosted_repository_pushed"],
  "bootstrap" | "committed"
>;

interface CapturePushedOptions extends PushedProperties {
  readonly repository: HostedRepositoryRecord;
}

export const captureRepositoryPushed = Effect.fn("ai.hostedRepositories.capturePushed")(
  function* ({ repository, bootstrap, committed }: CapturePushedOptions) {
    const { session, agentKind } = yield* hostedAnalytics;

    yield* session.capture("hosted_repository_pushed", {
      ...repositoryProperties(repository),
      agent_kind: agentKind,
      bootstrap,
      committed,
    });
  },
  logAndIgnoreFailure({ label: "Could not capture the hosted repository push" }),
);

interface CaptureClonedOptions {
  readonly repository: HostedRepositoryRecord;
  readonly empty: boolean;
}

export const captureRepositoryCloned = Effect.fn("ai.hostedRepositories.captureCloned")(
  function* ({ repository, empty }: CaptureClonedOptions) {
    const { session, agentKind } = yield* hostedAnalytics;

    const now = yield* Clock.currentTimeMillis;
    const ageMillis = Math.max(0, now - repository.createdAt.getTime());

    yield* session.capture("hosted_repository_cloned", {
      ...repositoryProperties(repository),
      agent_kind: agentKind,
      empty,
      repository_age_days: Math.floor(ageMillis / Duration.toMillis(Duration.days(1))),
    });
  },
  logAndIgnoreFailure({ label: "Could not capture the hosted repository clone" }),
);
