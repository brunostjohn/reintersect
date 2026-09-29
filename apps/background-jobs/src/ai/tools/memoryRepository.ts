import { MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { presentArgument } from "#ai/tools/lib";

const REPOSITORY_FULL_NAME_MAX_CHARS = 256;

export const RepositoryFullName = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(REPOSITORY_FULL_NAME_MAX_CHARS),
);

export const REPOSITORY_FULL_NAME_DESCRIPTION =
  "The repository as owner/name, the way GitHub writes it. Use it instead of repositoryId when you only know the name, for example from the git remote of the directory you are working in.";

interface RepositoryArgumentOptions {
  readonly repository?: string;
  readonly repositoryId?: string;
}

export const resolveRepositoryArgument = Effect.fn("ai.memoryRepository.resolve")(function* ({
  repository,
  repositoryId,
}: RepositoryArgumentOptions) {
  const user = yield* CurrentUser;
  const access = yield* MemoryRepositoryAccess;

  const fullName = presentArgument(repository);
  const explicitId = presentArgument(repositoryId);

  if (fullName === undefined) return explicitId;

  return yield* access.repositoryIdByFullName({ fullName, orgId: user.orgId }).pipe(
    Effect.map(Option.getOrElse(() => explicitId)),
    Effect.catchTag("RepositoryAccessUnavailable", () => Effect.succeed(explicitId)),
  );
});
