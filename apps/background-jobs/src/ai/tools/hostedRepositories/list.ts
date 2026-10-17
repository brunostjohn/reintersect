import type { ListHostedRepositoriesOutput } from "@reintersect/database/agentTranscript";
import type { ListHostedRepositoriesRequest } from "./types";
import { CurrentUser, HostedRepositories } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { HOSTED_REPOSITORY_LIST_LIMIT } from "./constants";
import { hostedRepositorySummary } from "./summary";

export const listHostedRepositories = Effect.fn("ai.hostedRepositories.list")(function* ({
  kind,
  appId,
}: ListHostedRepositoriesRequest) {
  const repositories = yield* HostedRepositories;
  const { orgId, memberId } = yield* CurrentUser;

  const found = yield* repositories.listUsable({
    workspaceId: orgId,
    memberId,
    kind: Option.fromNullable(kind),
    appId: Option.fromNullable(appId),
    limit: HOSTED_REPOSITORY_LIST_LIMIT + 1,
  });

  return {
    repositories: Array.map(
      Array.take(found, HOSTED_REPOSITORY_LIST_LIMIT),
      hostedRepositorySummary,
    ),
    truncated: found.length > HOSTED_REPOSITORY_LIST_LIMIT,
  } satisfies ListHostedRepositoriesOutput;
});
