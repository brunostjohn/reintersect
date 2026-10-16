import type {
  AddressedExternalReferenceTarget,
  ConnectorResourceProviderValue,
} from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { m } from "@reintersect/copy/messages";
import { linkHostname } from "@reintersect/effect/links";
import {
  integrationProviderLabel,
  isIntegrationProvider,
  parseGithubFileRef,
  parseGithubJobRef,
  parseGithubRepositoryRef,
  parseGithubRunRef,
  parseGithubWorkflowRef,
  parseWebRef,
  ReintersectReferenceKindSchema,
} from "@reintersect/effect/schema";
import { Match, Option, Schema } from "effect";

const REFERENCE_PREFIX = /^[a-z]+:[a-z-]+:/u;
const GRANOLA_REFERENCE = /^granola:/u;
const GRANOLA_MEETING_DAY = /^granola:meeting:[^:]+:(\d{4}-\d{2}-\d{2})$/u;
const UNNAMEABLE_REFERENCE = /^linear:(?:project|cycle):/u;
const LINEAR_COMMENT_REFERENCE = /^linear:comment:([^:]+):/u;
const REINTERSECT_REFERENCE = /^reintersect:([a-z]+):/u;
const COMMIT_SHA = /^[0-9a-f]{40,64}$/iu;
const SHORT_SHA_LENGTH = 7;

export interface ResourceReference {
  readonly primary: string | null;
  readonly repository: string | null;
}

const MEETING_LABEL = m.circles_resource_meeting();

const REFERENCE_PROVIDER_SLUGS = {
  Github: "github",
  Linear: "linear",
  Granola: "granola",
  Web: "web",
  Reintersect: "reintersect",
  Integration: "integration",
} as const satisfies Record<ConnectorResourceProviderValue, ExternalReferenceAttrs["provider"]>;

const isReintersectKind = Schema.is(ReintersectReferenceKindSchema);

const MEETING_DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
  year: "numeric",
});

const meetingDay = (externalRef: string) =>
  Option.flatMap(Option.fromNullable(GRANOLA_MEETING_DAY.exec(externalRef)), (match) => {
    const epochMillis = Date.parse(`${match[1]}T00:00:00Z`);

    return Number.isFinite(epochMillis)
      ? Option.some(MEETING_DATE_FORMATTER.format(epochMillis))
      : Option.none<string>();
  });

const granolaReference = (externalRef: string) =>
  GRANOLA_REFERENCE.test(externalRef)
    ? Option.some(Option.getOrElse(meetingDay(externalRef), () => MEETING_LABEL))
    : Option.none<string>();

export const bareReference = (externalRef: string) => {
  const bare = externalRef.replace(REFERENCE_PREFIX, "");
  const hash = bare.indexOf("#");

  return hash === -1
    ? { primary: bare, repository: null }
    : { primary: bare.slice(hash), repository: bare.slice(0, hash) };
};

const reintersectKind = (externalRef: string) =>
  Option.filter(
    Option.fromNullable(REINTERSECT_REFERENCE.exec(externalRef)?.[1]),
    isReintersectKind,
  );

const webReference = (externalRef: string) =>
  Option.map(
    parseWebRef(externalRef),
    (url): ResourceReference => ({ primary: linkHostname(url) || null, repository: null }),
  );

const unnamedReference = (externalRef: string) =>
  externalRef.startsWith("reintersect:") || externalRef.startsWith("integration:")
    ? Option.some<ResourceReference>({ primary: null, repository: null })
    : Option.none<ResourceReference>();

const linearCommentReference = (externalRef: string) =>
  Option.map(
    Option.fromNullable(LINEAR_COMMENT_REFERENCE.exec(externalRef)?.[1]),
    (identifier) => ({ primary: identifier, repository: null }),
  );

const shortRef = (ref: string) => (COMMIT_SHA.test(ref) ? ref.slice(0, SHORT_SHA_LENGTH) : ref);

export const githubFilePath = (externalRef: string) =>
  Option.getOrNull(Option.map(parseGithubFileRef(externalRef), ({ path }) => path));

const repositoryOnly = (repository: string): ResourceReference => ({ primary: null, repository });

const githubReference = (externalRef: string) =>
  Option.firstSomeOf([
    Option.map(
      parseGithubFileRef(externalRef),
      ({ ref, repositoryFullName }): ResourceReference => ({
        primary: shortRef(ref),
        repository: repositoryFullName,
      }),
    ),
    Option.map(parseGithubRepositoryRef(externalRef), repositoryOnly),
    Option.map(parseGithubWorkflowRef(externalRef), ({ repositoryFullName }) =>
      repositoryOnly(repositoryFullName),
    ),
    Option.map(parseGithubRunRef(externalRef), ({ repositoryFullName }) =>
      repositoryOnly(repositoryFullName),
    ),
    Option.map(parseGithubJobRef(externalRef), ({ repositoryFullName }) =>
      repositoryOnly(repositoryFullName),
    ),
  ]);

export const externalReference = (externalRef: string): ResourceReference =>
  UNNAMEABLE_REFERENCE.test(externalRef)
    ? { primary: null, repository: null }
    : Option.getOrElse(
        Option.firstSomeOf([
          webReference(externalRef),
          unnamedReference(externalRef),
          linearCommentReference(externalRef),
          Option.map(granolaReference(externalRef), (primary) => ({ primary, repository: null })),
          githubReference(externalRef),
        ]),
        () => bareReference(externalRef),
      );

export const referenceAttrsOfTarget = (
  target: AddressedExternalReferenceTarget,
  title: string,
): ExternalReferenceAttrs => ({
  provider: target.provider,
  identifier:
    target.provider === "reintersect" ? `${target.kind}:${target.identifier}` : target.identifier,
  url: target.url,
  title,
});

export const referenceGlyphAttrs = (
  provider: ConnectorResourceProviderValue,
  externalRef: string,
): ExternalReferenceAttrs => ({
  provider: REFERENCE_PROVIDER_SLUGS[provider],
  identifier: externalRef,
  url: "",
  title: null,
});

export const openResourceLabel = (provider: ConnectorResourceProviderValue, externalRef: string) =>
  Match.value(provider).pipe(
    Match.whenOr("Web", "Integration", () => m.circles_resource_open_link()),
    Match.when("Reintersect", () =>
      m.circles_resource_open_reintersect({
        kind: Option.getOrElse(reintersectKind(externalRef), () => "post"),
      }),
    ),
    Match.when(isIntegrationProvider, (integration) =>
      m.common_actions_open_in_provider({ provider: integrationProviderLabel(integration) }),
    ),
    Match.exhaustive,
  );
