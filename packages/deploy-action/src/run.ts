import type { ProjectSession } from "./types";
import { Effect, Option } from "effect";
import { upsertPreviewComment } from "./comment";
import { issueDeployToken } from "./exchange";
import { readInputs } from "./inputs";
import { describeFailure, describeForkPullRequest } from "./report";
import { ActionToolkit } from "./services";
import { checkApp, deployApp } from "./steps";
import { resolveDeployTarget } from "./target";

const COMMENT_PERMISSION_HINT =
  "Give the job pull-requests: write permission, or set comment to false.";

const deploy = Effect.gen(function* () {
  const toolkit = yield* ActionToolkit;

  const inputs = yield* readInputs;
  const target = yield* resolveDeployTarget(inputs.preview);

  yield* toolkit.info(`Deploying app ${inputs.appId} to ${target} (${toolkit.context.eventName}).`);

  const deployToken = yield* issueDeployToken({
    appId: inputs.appId,
    baseUrl: inputs.baseUrl,
    target,
  });
  const session = {
    directory: inputs.directory,
    appId: inputs.appId,
    baseUrl: inputs.baseUrl,
    deployToken,
  } satisfies ProjectSession;

  yield* toolkit.group("reintersect check", checkApp(session));

  const version = yield* toolkit.group("reintersect deploy", deployApp({ session, target }));

  yield* toolkit.setOutput("version-id", version.id);
  yield* toolkit.setOutput("playground-url", version.playgroundUrl ?? "");
  yield* toolkit.info(`Deployed version ${version.number} (${version.id}) to ${target}.`);
  yield* Option.match(Option.fromNullable(version.playgroundUrl), {
    onNone: () => Effect.void,
    onSome: (url) => toolkit.info(`Playground: ${url}`),
  });

  const pullRequest = Option.filter(toolkit.context.pullRequest, () => inputs.comment);

  yield* Option.match(pullRequest, {
    onNone: () => Effect.void,
    onSome: ({ number, headSha }) =>
      upsertPreviewComment({
        pullRequest: number,
        appId: inputs.appId,
        sha: headSha,
        version,
      }).pipe(
        Effect.asVoid,
        Effect.catchTag("IssueCommentError", ({ detail }) =>
          toolkit.warning(
            `Couldn't comment on pull request #${number}: ${detail}. ${COMMENT_PERMISSION_HINT}`,
          ),
        ),
      ),
  });
});

export const runDeployAction = Effect.gen(function* () {
  const toolkit = yield* ActionToolkit;

  const { pullRequest, repository } = toolkit.context;
  const forkPullRequest = Option.filter(
    pullRequest,
    ({ headRepository }) =>
      !Option.exists(headRepository, (name) => name.toLowerCase() === repository.toLowerCase()),
  );

  yield* Option.match(forkPullRequest, {
    onNone: () => deploy.pipe(Effect.catchAll((failure) => toolkit.fail(describeFailure(failure)))),
    onSome: ({ number }) => toolkit.notice(describeForkPullRequest(number)),
  });
});
