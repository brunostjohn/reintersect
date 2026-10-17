import type {
  HostedRepositoryGitCredential,
  HostedRepositoryRecord,
  RemoteHead,
} from "@reintersect/effect/services";
import type { HostedGitRemote, HostedMirrorResult } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { HostedRepositories, VercelSandbox } from "@reintersect/effect/services";
import { Array, Duration, Effect, Option, Order, pipe, Redacted, String } from "effect";
import { CODING_SANDBOX_IMAGE } from "#services/codingSandboxImage";
import {
  HOSTED_MIRROR_ALLOWED_HOSTS,
  HOSTED_MIRROR_DIRECTORY,
  HOSTED_MIRROR_SANDBOX_TIMEOUT,
  HOSTED_MIRROR_SANDBOX_VCPUS,
} from "./constants";
import { HostedRepositoryGitError, HostedRepositoryRulesUnavailableError } from "./errors";
import { listRemoteHeads, parseRemoteHeads, runHostedGit, runHostedGitOrFail } from "./git";
import {
  hostedRepositoryPlaceholder,
  hostedRepositoryPlaceholderHeader,
  installHostedRepositoryRule,
  withdrawHostedRepositoryRule,
} from "./rules";

const headsKey = (heads: ReadonlyArray<RemoteHead>) =>
  pipe(
    heads,
    Array.map(({ ref, sha }) => `${ref} ${sha}`),
    Array.sort(Order.string),
    Array.join("\n"),
  );

interface MirrorHostedRepositoryOptions {
  readonly source: HostedRepositoryRecord;
  readonly target: HostedRepositoryRecord;
}

export const mirrorHostedRepositoryToGithub = Effect.fn("hostedRepositories.mirrorToGithub")(
  function* ({ source, target }: MirrorHostedRepositoryOptions) {
    const vercel = yield* VercelSandbox;
    const repositories = yield* HostedRepositories;

    const mirrorFailed = (message: string) =>
      new HostedRepositoryGitError({ repositoryId: source.id, operation: "mirror", message });
    const image = yield* CODING_SANDBOX_IMAGE.pipe(
      Effect.mapError(() => mirrorFailed("The coding sandbox image isn't configured")),
    );
    const sandbox = yield* vercel
      .createSandbox({
        image,
        name: `hosted-repository-move-${createId()}`,
        networkPolicy: { allow: [...HOSTED_MIRROR_ALLOWED_HOSTS] },
        timeoutMs: Duration.toMillis(HOSTED_MIRROR_SANDBOX_TIMEOUT),
        vcpus: HOSTED_MIRROR_SANDBOX_VCPUS,
        tags: { purpose: "hosted-repository-move" },
      })
      .pipe(Effect.mapError(() => mirrorFailed("The move sandbox couldn't start")));
    const sourcePlaceholder = yield* hostedRepositoryPlaceholder;
    const targetPlaceholder = yield* hostedRepositoryPlaceholder;
    const rules = yield* sandbox
      .harnessSession({
        workingDirectory: "/tmp",
        environment: {},
        credential: Redacted.make(sourcePlaceholder),
      })
      .pipe(
        Effect.mapError(
          (error) =>
            new HostedRepositoryRulesUnavailableError({
              repositoryId: source.id,
              message: error.message,
            }),
        ),
      );
    const read = yield* repositories.credentialsFor({ repository: source, access: "read" });
    const write = yield* repositories.credentialsFor({ repository: target, access: "write" });
    const brokered = [
      { credential: read, placeholder: sourcePlaceholder },
      { credential: write, placeholder: targetPlaceholder },
    ] as const;

    yield* Effect.acquireRelease(
      Effect.forEach(brokered, (rule) => installHostedRepositoryRule({ rules, ...rule }), {
        discard: true,
      }).pipe(
        Effect.mapError(
          (error) =>
            new HostedRepositoryRulesUnavailableError({
              repositoryId: source.id,
              message: error.message,
            }),
        ),
      ),
      () =>
        Effect.forEach(
          brokered,
          (rule) =>
            withdrawHostedRepositoryRule({ rules, ...rule }).pipe(
              Effect.catchTag("HarnessCredentialBrokerError", (error) =>
                Effect.logWarning("Could not withdraw a move credential rule", {
                  repositoryId: source.id,
                  message: error.message,
                }),
              ),
            ),
          { discard: true },
        ),
    );

    const remoteOf = (credential: HostedRepositoryGitCredential, placeholder: string) => {
      const header = hostedRepositoryPlaceholderHeader(credential.username, placeholder);

      return {
        url: credential.remoteUrl,
        header,
        sensitiveValues: [sourcePlaceholder, targetPlaceholder, header],
      } satisfies HostedGitRemote;
    };
    const sourceRemote = remoteOf(read, sourcePlaceholder);
    const targetRemote = remoteOf(write, targetPlaceholder);
    const git = { sandbox, repositoryId: source.id, operation: "mirror" } as const;

    yield* runHostedGitOrFail({
      ...git,
      remote: sourceRemote,
      args: ["clone", "--bare", "--", sourceRemote.url, HOSTED_MIRROR_DIRECTORY],
    });

    const cloned = yield* runHostedGitOrFail({
      ...git,
      remote: sourceRemote,
      args: [
        "-C",
        HOSTED_MIRROR_DIRECTORY,
        "for-each-ref",
        "--format=%(objectname) %(refname)",
        "refs/heads",
      ],
    });
    const head = yield* runHostedGit({
      ...git,
      remote: sourceRemote,
      args: [
        "-C",
        HOSTED_MIRROR_DIRECTORY,
        "rev-parse",
        "--verify",
        "--quiet",
        `refs/heads/${source.defaultBranch}^{commit}`,
      ],
    });
    const headSha = Option.liftPredicate(
      String.trim(head.stdout),
      (sha) => head.exitCode === 0 && String.isNonEmpty(sha),
    );

    yield* runHostedGitOrFail({
      ...git,
      remote: targetRemote,
      args: [
        "-C",
        HOSTED_MIRROR_DIRECTORY,
        "push",
        "--porcelain",
        "--no-verify",
        targetRemote.url,
        "refs/heads/*:refs/heads/*",
        "refs/tags/*:refs/tags/*",
      ],
    }).pipe(Effect.when(() => Option.isSome(headSha)));

    const current = yield* listRemoteHeads({
      sandbox,
      repositoryId: source.id,
      remote: sourceRemote,
    });

    if (headsKey(current) !== headsKey(parseRemoteHeads(cloned.stdout))) {
      return yield* mirrorFailed(
        "Someone pushed to the source while it was moving, so it stays in Reintersect with that push; move it again",
      );
    }

    return { headSha } satisfies HostedMirrorResult;
  },
  (effect) => Effect.scoped(effect),
);
