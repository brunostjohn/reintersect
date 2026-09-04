import type {
  AnalyticsSession,
  BackendAnalyticsEventProperties,
} from "@reintersect/effect/services";
import type { IntegrationProviderValue } from "#schema/integrations";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import {
  AnalyticsService,
  Integrations,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Either, Layer, Match, Option } from "effect";
import { Api } from "#api";
import { OrgMiddlewareLive } from "#middleware/index";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { callbackReasonFor, providerFromSlug, toolkitSlugForProvider } from "./integrations.utils";

const CONNECTIONS_PATH = "/settings/agents/connectors";
const WORKSPACE_INTEGRATIONS_PATH = "/settings/workspace/integrations";
const GITHUB_SLUG = toolkitSlugForProvider("Github");

const withSearch = (path: string, search: Record<string, string>) => {
  const url = new URL(path, appUrl);

  for (const [key, value] of Object.entries(search)) url.searchParams.set(key, value);

  return url.toString();
};

const landing = (search: Record<string, string>) => withSearch(CONNECTIONS_PATH, search);

const workspaceLanding = (search: Record<string, string>) =>
  withSearch(WORKSPACE_INTEGRATIONS_PATH, search);

const sameOriginReturnTo = (returnTo: string | null) =>
  Option.fromNullable(returnTo).pipe(
    Option.flatMap((candidate) => Option.liftThrowable(() => new URL(candidate, appUrl))()),
    Option.filter((resolved) => resolved.origin === new URL(appUrl).origin),
    Option.map((resolved) => resolved.toString()),
  );

interface CompleteAuthorizationOptions {
  readonly memberId: string;
  readonly provider: IntegrationProviderValue;
  readonly session: AnalyticsSession;
  readonly code: Option.Option<string>;
  readonly state: Option.Option<string>;
  readonly error: Option.Option<string>;
  readonly errorDescription: Option.Option<string>;
}

const completeAuthorization = Effect.fn("integrations.callback.authorize")(function* ({
  memberId,
  provider,
  session,
  code,
  state,
  error,
  errorDescription,
}: CompleteAuthorizationOptions) {
  const integrations = yield* Integrations;

  const slug = toolkitSlugForProvider(provider);

  const completed = yield* integrations
    .complete({
      memberId,
      provider,
      grant: {
        code: Option.getOrNull(code),
        state: Option.getOrNull(state),
        error: Option.getOrNull(error),
      },
    })
    .pipe(
      Effect.tapError((failure) =>
        Effect.logError("Failed to complete an owned integration callback", {
          provider,
          errorDescription: Option.getOrNull(errorDescription),
          error: failure,
        }),
      ),
      Effect.either,
    );

  return yield* Either.match(completed, {
    onLeft: (failure) => {
      const reason = callbackReasonFor(failure);

      return session
        .capture("connection_failed", { toolkit_slug: slug, scope: "member", reason })
        .pipe(Effect.as(landing({ reason, provider: slug })));
    },
    onRight: ({ returnTo }) =>
      session
        .capture("connection_created", { toolkit_slug: slug, scope: "member" })
        .pipe(
          Effect.as(
            Option.getOrElse(sameOriginReturnTo(returnTo), () => landing({ connected: slug })),
          ),
        ),
  });
});

interface CompleteGithubInstallOptions {
  readonly memberId: string;
  readonly session: AnalyticsSession;
  readonly setupAction: string;
}

const completeGithubInstall = Effect.fn("integrations.callback.githubInstall")(function* ({
  memberId,
  session,
  setupAction,
}: CompleteGithubInstallOptions) {
  const integrations = yield* Integrations;

  const installFailed = (reason: BackendAnalyticsEventProperties["connection_failed"]["reason"]) =>
    session
      .capture("connection_failed", { toolkit_slug: GITHUB_SLUG, scope: "workspace", reason })
      .pipe(Effect.as(landing({ reason, provider: GITHUB_SLUG })));

  const reconciled = yield* integrations
    .reconcileGithubInstallation({ memberId, requested: setupAction === "request" })
    .pipe(
      Effect.tapError((error) =>
        Effect.logError("Failed to reconcile a GitHub installation", { setupAction, error }),
      ),
      Effect.either,
    );

  if (Either.isLeft(reconciled)) {
    return yield* installFailed(callbackReasonFor(reconciled.left));
  }

  return yield* Match.value(reconciled.right.status).pipe(
    Match.when("installed", () =>
      session
        .capture("connection_created", { toolkit_slug: GITHUB_SLUG, scope: "workspace" })
        .pipe(Effect.as(landing({ connected: GITHUB_SLUG }))),
    ),
    Match.when("requested", () => installFailed("github-install-requested")),
    Match.orElse(() => installFailed("github-install-unverified")),
  );
});

interface CompleteWorkspaceOptions {
  readonly provider: IntegrationProviderValue;
  readonly session: AnalyticsSession;
  readonly state: string;
  readonly installationId: Option.Option<string>;
  readonly code: Option.Option<string>;
  readonly error: Option.Option<string>;
  readonly errorDescription: Option.Option<string>;
}

const completeWorkspace = Effect.fn("integrations.callback.workspace")(function* ({
  provider,
  session,
  state,
  installationId,
  code,
  error,
  errorDescription,
}: CompleteWorkspaceOptions) {
  const workspaceIntegrations = yield* WorkspaceIntegrations;

  const slug = toolkitSlugForProvider(provider);

  const completed = yield* workspaceIntegrations
    .complete({
      provider,
      state,
      grant: {
        code: Option.getOrNull(code),
        installationId: Option.getOrNull(installationId),
        error: Option.getOrNull(error),
      },
    })
    .pipe(
      Effect.tapError((failure) =>
        Effect.logError("Failed to complete a workspace integration callback", {
          provider,
          errorDescription: Option.getOrNull(errorDescription),
          error: failure,
        }),
      ),
      Effect.either,
    );

  return yield* Either.match(completed, {
    onLeft: (failure) => {
      const reason = callbackReasonFor(failure);

      return session
        .capture("connection_failed", { toolkit_slug: slug, scope: "workspace", reason })
        .pipe(Effect.as(workspaceLanding({ reason, provider: slug })));
    },
    onRight: ({ returnTo }) =>
      session
        .capture("connection_created", { toolkit_slug: slug, scope: "workspace" })
        .pipe(
          Effect.as(
            Option.getOrElse(sameOriginReturnTo(returnTo), () =>
              workspaceLanding({ connected: slug }),
            ),
          ),
        ),
  });
});

export const IntegrationApiLive = HttpApiBuilder.group(Api, "Integrations", (handlers) =>
  handlers.handle(
    "integrationOAuthCallback",
    Effect.fn("integrations.oauthCallback")(
      function* ({ path: { provider: providerSlug }, urlParams }) {
        const { member, org, user } = yield* CurrentOrgAndMember;
        const analytics = yield* AnalyticsService;

        const session = analytics.sessionFromAuth({ user, member, org });

        const provider = providerFromSlug(providerSlug);

        if (Option.isNone(provider)) {
          return HttpServerResponse.redirect(landing({ reason: "unknown-integration" }), {
            status: 302,
          });
        }

        const workspaceIntegrations = yield* WorkspaceIntegrations;

        const workspaceMatch = yield* Effect.transposeMapOption(urlParams.state, (state) =>
          workspaceIntegrations.findSetup(state).pipe(Effect.map(Option.as(state)), Effect.orDie),
        ).pipe(Effect.map(Option.flatten));

        if (Option.isSome(workspaceMatch)) {
          const destination = yield* completeWorkspace({
            provider: provider.value,
            session,
            state: workspaceMatch.value,
            installationId: urlParams.installation_id,
            code: urlParams.code,
            error: urlParams.error,
            errorDescription: urlParams.error_description,
          });

          return HttpServerResponse.redirect(destination, { status: 302 });
        }

        const githubSetup =
          provider.value === "Github" ? urlParams.setup_action : Option.none<string>();

        const destination = Option.isSome(githubSetup)
          ? yield* completeGithubInstall({
              memberId: member.id,
              session,
              setupAction: githubSetup.value,
            })
          : yield* completeAuthorization({
              memberId: member.id,
              provider: provider.value,
              session,
              code: urlParams.code,
              state: urlParams.state,
              error: urlParams.error,
              errorDescription: urlParams.error_description,
            });

        return HttpServerResponse.redirect(destination, { status: 302 });
      },
      Effect.onError((e) =>
        Effect.logError("Failed to handle integrations.oauthCallback", { cause: e }),
      ),
    ),
  ),
).pipe(Layer.provide(OrgMiddlewareLive));
