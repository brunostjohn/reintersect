import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import {
  ExternalReferenceRateLimited,
  parseGithubReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import { Schema } from "effect";

export const referencePresentation = (attrs: ExternalReferenceAttrs) => {
  const target = attrs.provider === "github" ? parseGithubReferenceUrl(attrs.url) : undefined;
  const labels = {
    repository: "repository",
    pull_request: "pull request",
    workflow: "workflow",
    run: "run",
    job: "job",
  };

  return {
    providerName: attrs.provider === "github" ? "GitHub" : "Linear",
    typeLabel: target ? labels[target.kind] : "issue",
    githubTarget: target,
  };
};

export const referenceDetailLabel = (details: ExternalReferenceDetails) => {
  if (details.provider !== "github") return details.title;
  if (details.kind === "repository") return `${details.owner}/${details.repo}`;
  if (details.kind === "run") return `${details.workflowName ?? "Run"} #${details.runNumber}`;

  return details.title;
};

export const retryReference = (failureCount: number, error: Error) =>
  failureCount < 2 && (!("_tag" in error) || error._tag === "ExternalReferenceUnavailable");

interface ReferenceRefreshOptions {
  details: ExternalReferenceDetails | undefined;
  error: Error | null;
  interval: number;
}

export const referenceRefreshInterval = ({ details, error, interval }: ReferenceRefreshOptions) => {
  if (Schema.is(ExternalReferenceRateLimited)(error))
    return Math.max(interval, error.retryAt - Date.now());
  if (error && "_tag" in error && error._tag !== "ExternalReferenceUnavailable") return false;
  if (details?.provider === "github" && details.kind === "pull_request")
    return details.state === "open" ? interval : false;

  return details?.provider === "github" &&
    (details.kind === "run" || details.kind === "job") &&
    details.status !== null &&
    details.status !== "completed"
    ? interval
    : false;
};
