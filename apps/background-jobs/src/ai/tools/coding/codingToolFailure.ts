import { createId } from "@paralleldrive/cuid2";
import { Cause, Effect, Option, Schema } from "effect";
import {
  CodingActionableError,
  type CodingErrorCode,
  CodingSemanticFailure,
  type CodingToolFailure,
} from "./errors";

const STATIC_FAILURE_CODES: Partial<Record<CodingToolFailure["_tag"], CodingErrorCode>> = {
  CodingBranchRejectedError: "BRANCH_REJECTED",
  CodingCommandNotFoundError: "COMMAND_NOT_FOUND",
  CodingEnvironmentUnavailableError: "ENVIRONMENT_UNAVAILABLE",
  CodingProtectedBranchError: "PROTECTED_BRANCH",
  CodingRepositoryNotFoundError: "REPOSITORY_NOT_FOUND",
};

const RECOVERY_BY_CODE: Partial<Record<CodingErrorCode, string>> = {
  BRANCH_REJECTED: "Choose a branch name that fits the required shape, then try again.",
  COMMAND_NOT_FOUND: "Check the command ID, or start the command again.",
  COMMIT_FAILED: "Fix what the output reports, then commit again.",
  ENVIRONMENT_UNAVAILABLE: "Open the repository again, then retry this step.",
  GITHUB_NOT_CONNECTED:
    "Tell the user this workspace has no active GitHub connection and stop. Retrying will not help until they connect GitHub in workspace settings.",
  GITHUB_UNAVAILABLE: "Try again in a moment. If GitHub keeps failing, check its status page.",
  INVALID_COMMIT_MESSAGE: "Write the message as type(scope): summary, then commit again.",
  INVALID_PATH: "Use a repository-relative path, then try again.",
  PATH_OUTSIDE_REPOSITORY: "Use a path inside the open repository, then try again.",
  PROTECTED_BRANCH: "Open a pull request instead of pushing to this branch.",
  REPOSITORY_AMBIGUOUS: "Pass the repository ID or its workDir from OpenRepository.",
  REPOSITORY_NOT_FOUND: "Check that the GitHub connection includes this repository.",
  REPOSITORY_NOT_OPEN:
    "Only a repository ID or workDir that OpenRepository returned names an open repository. Open it first, or omit repositoryId when one repository is open.",
};

const legacyFailureCode = (failure: CodingToolFailure): CodingErrorCode => {
  if (failure._tag === "CodingPathRejectedError") {
    return failure.message.includes("outside") ? "PATH_OUTSIDE_REPOSITORY" : "INVALID_PATH";
  }
  if (failure._tag === "CodingGithubUnavailableError") {
    return failure.code ?? "GITHUB_UNAVAILABLE";
  }
  if (failure._tag === "CodingCommitRejectedError") {
    return (
      failure.code ??
      (failure.message.includes("Conventional Commit") ? "INVALID_COMMIT_MESSAGE" : "COMMIT_FAILED")
    );
  }

  return STATIC_FAILURE_CODES[failure._tag] ?? "ENVIRONMENT_UNAVAILABLE";
};

export const normalizeCodingToolFailure = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, CodingToolFailure, R> =>
  effect.pipe(
    Effect.catchAll((error) =>
      Schema.decodeUnknown(CodingSemanticFailure)(error).pipe(
        Effect.matchEffect({
          onFailure: () => {
            const correlationId = createId();

            return Effect.logError("Unexpected coding tool failure", error).pipe(
              Effect.annotateLogs({ correlationId }),
              Effect.andThen(
                Effect.fail(
                  new CodingActionableError({
                    code: "INTERNAL_FAILURE",
                    message: "This tool failed unexpectedly.",
                    correlationId,
                    suggestedRecovery:
                      "Try once more. If it keeps failing, share the reference below with support.",
                  }),
                ),
              ),
            );
          },
          onSuccess: (failure) => {
            if (failure._tag === "CodingActionableError") return Effect.fail(failure);

            const code = legacyFailureCode(failure);

            return Effect.fail(
              new CodingActionableError({
                code,
                message: failure.message,
                path: "path" in failure ? failure.path : undefined,
                suggestedRecovery:
                  ("suggestedRecovery" in failure ? failure.suggestedRecovery : undefined) ??
                  RECOVERY_BY_CODE[code] ??
                  "Try this step again.",
              }),
            );
          },
        }),
      ),
    ),
    Effect.catchAllCause((cause) => {
      const failure = Cause.failureOption(cause);
      if (Option.isSome(failure)) return Effect.fail(failure.value);
      if (Cause.isInterruptedOnly(cause)) return Effect.failCause(cause);

      const correlationId = createId();

      return Effect.logError("Unexpected coding tool defect", cause).pipe(
        Effect.annotateLogs({ correlationId }),
        Effect.andThen(
          Effect.fail(
            new CodingActionableError({
              code: "INTERNAL_FAILURE",
              message: "This tool failed unexpectedly.",
              correlationId,
              suggestedRecovery:
                "Try once more. If it keeps failing, share the reference below with support.",
            }),
          ),
        ),
      );
    }),
  );
