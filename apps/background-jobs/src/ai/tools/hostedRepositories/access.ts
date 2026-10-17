import type { HostedRepositoryRefusal } from "@reintersect/database/agentTranscript";
import type { HostedRepositoryRecord } from "@reintersect/effect/services";
import { CurrentUser, HostedRepositories } from "@reintersect/effect/services";
import { Effect, Either, Match, Option } from "effect";
import { hostedRefusal } from "./refusals";

interface LoadUsableRepositoryOptions {
  readonly repositoryId: string;
  readonly write: boolean;
}

export const usableRepository = (repository: HostedRepositoryRecord, write: boolean) =>
  Match.value(repository.status).pipe(
    Match.when("Moved", () =>
      Either.left<HostedRepositoryRefusal>(
        hostedRefusal({
          reason: "repository-moved",
          message: "This repository moved to GitHub",
          repositoryId: Option.getOrUndefined(repository.movedToId),
        }),
      ),
    ),
    Match.when("Retired", () =>
      Either.left<HostedRepositoryRefusal>(
        hostedRefusal({ reason: "repository-retired", message: "This repository was retired" }),
      ),
    ),
    Match.when(
      (status) => status === "Moving" && write,
      () =>
        Either.left<HostedRepositoryRefusal>(
          hostedRefusal({
            reason: "repository-moving",
            message: "This repository is moving to GitHub and can't receive pushes",
          }),
        ),
    ),
    Match.orElse(() => Either.right(repository)),
  );

export const loadUsableRepository = Effect.fn("ai.hostedRepositories.loadUsable")(function* ({
  repositoryId,
  write,
}: LoadUsableRepositoryOptions) {
  const repositories = yield* HostedRepositories;
  const { orgId, memberId } = yield* CurrentUser;

  const repository = yield* repositories.load({ repositoryId, workspaceId: orgId, memberId });

  return usableRepository(repository, write);
});
