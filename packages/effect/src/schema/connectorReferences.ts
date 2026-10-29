import type { ConnectorResourceLink } from "./connectorEvents";
import type { ExternalReferenceTarget } from "./externalReferences";
import { Match, Option } from "effect";
import {
  githubFileRef,
  githubIssueRef,
  githubJobRef,
  githubPullRequestRef,
  githubRepositoryRef,
  githubRunRef,
  githubWorkflowRef,
  granolaDocumentRef,
  granolaNoteRef,
  granolaShareRef,
  linearCycleRef,
  linearIssueRef,
  linearProjectRef,
  parseGranolaDocumentRef,
  parseGranolaNoteRef,
  reintersectAgentRef,
  reintersectCallRef,
  reintersectCircleRef,
  reintersectDecisionRef,
  reintersectMessageRef,
  reintersectPersonRef,
  reintersectPostRef,
  reintersectStoryRef,
  webRef,
} from "./connectorEvents";
import {
  canonicalCallReferenceUrl,
  integrationRef,
  integrationReferenceIdentifier,
  integrationReferenceTargetOf,
  isGranolaNoteIdentifier,
  parseExternalReferenceUrl,
  parseIntegrationRef,
  parseReintersectReferenceLocation,
  parseWebReferenceUrl,
} from "./externalReferences";

export type AddressedExternalReferenceTarget = ExternalReferenceTarget & { readonly url: string };

const githubRefOfTarget = Match.type<
  Extract<ExternalReferenceTarget, { provider: "github" }>
>().pipe(
  Match.discriminatorsExhaustive("kind")({
    repository: ({ owner, repo }) => githubRepositoryRef(`${owner}/${repo}`),
    pull_request: ({ number, owner, repo }) =>
      githubPullRequestRef({ repositoryFullName: `${owner}/${repo}`, number }),
    issue: ({ number, owner, repo }) =>
      githubIssueRef({ repositoryFullName: `${owner}/${repo}`, number }),
    file: ({ owner, path, ref, repo }) =>
      githubFileRef({ repositoryFullName: `${owner}/${repo}`, ref, path }),
    workflow: ({ owner, repo, workflowId }) =>
      githubWorkflowRef({ repositoryFullName: `${owner}/${repo}`, workflowId }),
    run: ({ attempt, owner, repo, runId }) =>
      githubRunRef({ repositoryFullName: `${owner}/${repo}`, runId, attempt }),
    job: ({ jobId, owner, repo, runId }) =>
      githubJobRef({ repositoryFullName: `${owner}/${repo}`, runId, jobId }),
  }),
);

const linearRefOfTarget = (target: Extract<ExternalReferenceTarget, { provider: "linear" }>) => {
  if (target.kind === "project") return linearProjectRef(target.id);
  if (target.kind === "cycle") return linearCycleRef(target.id);

  return linearIssueRef(target.identifier);
};

const granolaRefOfTarget = (target: Extract<ExternalReferenceTarget, { provider: "granola" }>) => {
  if (target.kind === "share") return granolaShareRef(target.identifier);

  return isGranolaNoteIdentifier(target.identifier)
    ? granolaNoteRef(target.identifier)
    : granolaDocumentRef(target.identifier);
};

const reintersectRefOfTarget = Match.type<
  Extract<ExternalReferenceTarget, { provider: "reintersect" }>
>().pipe(
  Match.discriminatorsExhaustive("kind")({
    post: ({ identifier }) => reintersectPostRef(identifier),
    message: ({ identifier }) => reintersectMessageRef(identifier),
    decision: ({ identifier }) => reintersectDecisionRef(identifier),
    agent: ({ identifier }) => reintersectAgentRef(identifier),
    call: ({ identifier }) => reintersectCallRef(identifier),
    story: ({ identifier }) => reintersectStoryRef(identifier),
    person: ({ identifier }) => reintersectPersonRef(identifier),
    circle: ({ identifier }) => reintersectCircleRef(identifier),
  }),
);

export const externalRefOfTarget = (target: ExternalReferenceTarget) =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("provider")({
      github: githubRefOfTarget,
      linear: linearRefOfTarget,
      granola: granolaRefOfTarget,
      web: ({ identifier }) => webRef(identifier),
      reintersect: reintersectRefOfTarget,
      integration: ({ identifier }) => integrationRef(identifier),
    }),
  );

export const integrationProviderOfTarget = Match.type<"github" | "linear" | "granola">().pipe(
  Match.when("github", () => "Github" as const),
  Match.when("linear", () => "Linear" as const),
  Match.when("granola", () => "Granola" as const),
  Match.exhaustive,
);

export const connectorResourceProviderOfTarget = Match.type<
  ExternalReferenceTarget["provider"]
>().pipe(
  Match.when("github", () => "Github" as const),
  Match.when("linear", () => "Linear" as const),
  Match.when("granola", () => "Granola" as const),
  Match.when("web", () => "Web" as const),
  Match.when("reintersect", () => "Reintersect" as const),
  Match.when("integration", () => "Integration" as const),
  Match.exhaustive,
);

const storedUrlOfTarget = (target: AddressedExternalReferenceTarget) =>
  target.provider === "reintersect" && target.kind === "call"
    ? canonicalCallReferenceUrl(target.url)
    : target.url;

export const connectorLinkOfTarget = (
  target: AddressedExternalReferenceTarget,
): ConnectorResourceLink => ({
  provider: connectorResourceProviderOfTarget(target.provider),
  externalRef: externalRefOfTarget(target),
  url: storedUrlOfTarget(target),
});

export const parseConnectorResourceUrl = (url: string) =>
  Option.map(Option.fromNullable(parseExternalReferenceUrl(url)), connectorLinkOfTarget);

const granolaNoteAlias = (externalRef: string, derived: string) =>
  Option.match(parseGranolaNoteRef(externalRef), {
    onNone: () => false,
    onSome: (noteId) =>
      Option.isSome(parseGranolaDocumentRef(derived)) ||
      Option.contains(parseGranolaNoteRef(derived), noteId),
  });

const matchesStoredRef = (externalRef: string, target: ExternalReferenceTarget) => {
  const derived = externalRefOfTarget(target);

  return derived === externalRef || granolaNoteAlias(externalRef, derived);
};

const integrationTargetOfLink = ({ externalRef, url }: ConnectorResourceLink) =>
  Option.getOrUndefined(
    Option.flatMapNullable(parseIntegrationRef(externalRef), (identity) =>
      integrationReferenceTargetOf({ identifier: integrationReferenceIdentifier(identity), url }),
    ),
  );

const targetOfLink = (link: ConnectorResourceLink) =>
  Match.value(link.provider).pipe(
    Match.when("Web", () => parseWebReferenceUrl(link.url)),
    Match.when("Reintersect", () => parseReintersectReferenceLocation(link.url)),
    Match.when("Integration", () => integrationTargetOfLink(link)),
    Match.orElse(() => parseExternalReferenceUrl(link.url)),
  );

export const targetOfConnectorResource = (link: ConnectorResourceLink) =>
  Option.filter(
    Option.fromNullable(targetOfLink(link)),
    (target) =>
      connectorResourceProviderOfTarget(target.provider) === link.provider &&
      matchesStoredRef(link.externalRef, target),
  );
