import type {
  CheckAbortedError,
  CheckFailedError,
  DeployInputInvalidError,
  DeployRejectedError,
  DeployTokenExchangeFailedError,
  OidcTokenRejectedError,
  OidcTokenUnavailableError,
  PreviewOnlyDeployError,
  ProductionDeployNotAllowedError,
  ReintersectCliFailedError,
  ReintersectCliNotFoundError,
  ReintersectCliOutputInvalidError,
  ReintersectCliSpawnError,
  RepositoryUntrustedError,
} from "./errors";
import { Match } from "effect";

const TRUST_LOCATION =
  "In Reintersect, open Settings → Developer → Apps, pick the app, and look under Deploy from GitHub.";

const INPUT_PROBLEMS = {
  "app-id": "Set app-id to your app's id from Settings → Developer → Apps.",
  preview: "Set preview to auto, true or false.",
  "base-url": "Set base-url to an https origin, like https://api.reintersect.com.",
  comment: "Set comment to true or false.",
} as const satisfies Record<DeployInputInvalidError["input"], string>;

const PRODUCTION_RULE =
  "Production deploys need a push or a manual run (workflow_dispatch) on the branch or tag pinned on the repository's trust in Reintersect. A trust without a branch accepts the default branch and tags.";

export const describeForkPullRequest = (pullRequest: number) =>
  `Skipped the deploy: pull request #${pullRequest} comes from a fork, and GitHub doesn't give forks an identity token. Push the branch to this repository to get a preview.`;

export const describeManualPreview = (ref: string) =>
  `This manual run on ${ref} deploys a preview, because preview is auto and ${ref} isn't the default branch or a tag. If the repository's trust pins ${ref}, set preview to false to deploy production.`;

export type DeployActionFailure =
  | DeployInputInvalidError
  | ProductionDeployNotAllowedError
  | OidcTokenUnavailableError
  | OidcTokenRejectedError
  | RepositoryUntrustedError
  | DeployTokenExchangeFailedError
  | ReintersectCliNotFoundError
  | ReintersectCliSpawnError
  | ReintersectCliFailedError
  | ReintersectCliOutputInvalidError
  | CheckFailedError
  | CheckAbortedError
  | PreviewOnlyDeployError
  | DeployRejectedError;

export const describeFailure = Match.type<DeployActionFailure>().pipe(
  Match.tagsExhaustive({
    DeployInputInvalidError: ({ input }) => INPUT_PROBLEMS[input],
    ProductionDeployNotAllowedError: ({ eventName }) =>
      `preview is false, but ${eventName} runs can only deploy previews. ${PRODUCTION_RULE}`,
    OidcTokenUnavailableError: ({ detail }) =>
      `GitHub didn't give this job an identity token (${detail}). Add id-token: write to the job's permissions.`,
    OidcTokenRejectedError: ({ detail }) =>
      `Reintersect rejected this job's GitHub identity token: ${detail} Check that base-url matches the API you deploy to.`,
    RepositoryUntrustedError: ({ appId, repository }) =>
      `Reintersect doesn't trust ${repository} to deploy app ${appId}. ${TRUST_LOCATION} Add ${repository} there. If you set a branch or an environment for it, run this workflow on that branch, or set the job's environment to match.`,
    DeployTokenExchangeFailedError: ({ baseUrl, detail }) =>
      `Couldn't get a deploy token from ${baseUrl}: ${detail} Run the workflow again.`,
    ReintersectCliNotFoundError: ({ directory }) =>
      `Couldn't find the reintersect CLI from ${directory}. Add @reintersect/sdk to the app's devDependencies and install dependencies in a step before this one.`,
    ReintersectCliSpawnError: ({ detail }) => `Couldn't start the reintersect CLI: ${detail}`,
    ReintersectCliFailedError: ({ command, exitCode }) =>
      `reintersect ${command} failed with exit code ${exitCode}. Its output is above.`,
    ReintersectCliOutputInvalidError: ({ command }) =>
      `reintersect ${command} printed output this action doesn't understand. Update @reintersect/sdk to the latest version.`,
    CheckFailedError: ({ errors }) =>
      `reintersect check found ${errors} ${errors === 1 ? "error" : "errors"}. They are annotated on the files above.`,
    CheckAbortedError: ({ detail }) => `reintersect check couldn't finish: ${detail}`,
    PreviewOnlyDeployError: () =>
      `This run can only deploy previews. ${PRODUCTION_RULE} Pin this branch on the trust, or set preview to true to deploy a preview. ${TRUST_LOCATION}`,
    DeployRejectedError: ({ detail }) => `Reintersect rejected the deploy: ${detail}`,
  }),
);
