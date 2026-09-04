import { GithubCoding } from "@reintersect/background-jobs";
import { GenericError } from "@reintersect/effect/errors";
import { PosthogService, RecentActivity } from "@reintersect/effect/services";
import { dev } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option } from "effect";
import { CurrentPaid } from "#client";
import { readCodingRepositories, writeCodingRepositories } from "#codingRepositoriesCache";
import { AgentsRPC } from "#rpc";

export const RECENT_ACTIVITY_RESPONSE_LIMIT = 50;

const CODING_AGENT_FLAG = "vercel-sandbox-coding-agent";

const codingDisabled = { enabled: false, connected: false, repositories: [] } as const;
const githubDisconnected = { enabled: true, connected: false, repositories: [] } as const;

export const AgentsRPCLive = AgentsRPC.toLayer(
  Effect.gen(function* () {
    const activity = yield* RecentActivity;
    const posthog = yield* PosthogService;
    const githubCoding = yield* GithubCoding;

    const codingEnabledFor = Effect.fn("agents.codingEnabledFor")(function* (options: {
      readonly userId: string;
      readonly orgId: string;
      readonly orgName: string;
    }) {
      return yield* Effect.if(dev, {
        onTrue: () => Effect.succeed(true),
        onFalse: () =>
          posthog
            .isFeatureEnabled(CODING_AGENT_FLAG, {
              distinctId: options.userId,
              groups: { organization: options.orgId },
              groupProperties: { organization: { name: options.orgName } },
            })
            .pipe(
              Effect.catchAllCause((cause) =>
                Effect.logWarning(
                  "Could not evaluate the Vercel Sandbox coding-agent rollout flag",
                  cause,
                ).pipe(Effect.as(false)),
              ),
            ),
      });
    });

    const listAndCacheRepositories = Effect.fn("agents.listAndCacheRepositories")(function* (
      orgId: string,
    ) {
      const repositories = yield* githubCoding.listRepositories(orgId).pipe(
        Effect.map(
          Array.map((repository) => ({
            repositoryId: repository.repositoryId,
            owner: repository.owner,
            name: repository.name,
            fullName: repository.fullName,
            defaultBranch: repository.defaultBranch,
            private: repository.private,
          })),
        ),
      );

      yield* writeCodingRepositories(orgId, repositories);

      return { enabled: true, connected: true, repositories };
    });

    return {
      ListRecentActivity: Effect.fn("agents.listRecentActivity")(function* () {
        const { member } = yield* CurrentPaid;

        const now = yield* Clock.currentTimeMillis;
        const entries = yield* activity.list(member.id);

        return { now, entries: Array.take(entries, RECENT_ACTIVITY_RESPONSE_LIMIT) };
      }),
      ListCodingRepositories: Effect.fn("agents.listCodingRepositories")(function* () {
        const { org, user } = yield* CurrentPaid;

        const enabled = yield* codingEnabledFor({
          userId: user.id,
          orgId: org.id,
          orgName: org.name,
        });

        if (!enabled) return codingDisabled;

        const cached = yield* readCodingRepositories(org.id).pipe(
          Effect.tapError((error) =>
            Effect.logWarning("Failed to read cached coding repositories", error),
          ),
          Effect.orElseSucceed(() => Option.none()),
        );

        if (Option.isSome(cached)) {
          return { enabled: true, connected: true, repositories: cached.value };
        }

        return yield* listAndCacheRepositories(org.id).pipe(
          Effect.catchTag("CodingGithubUnavailableError", () => Effect.succeed(githubDisconnected)),
          Effect.tapError((error) => Effect.logError("Failed to list coding repositories", error)),
          Effect.mapError(
            () => new GenericError({ message: "GitHub could not list repositories" }),
          ),
        );
      }),
    };
  }),
);
