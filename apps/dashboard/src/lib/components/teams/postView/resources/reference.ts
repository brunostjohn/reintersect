import { m } from "@reintersect/copy/messages";
import {
  parseGithubFileRef,
  parseGithubJobRef,
  parseGithubRepositoryRef,
  parseGithubRunRef,
  parseGithubWorkflowRef,
} from "@reintersect/effect/schema";
import { Option } from "effect";

const REFERENCE_PREFIX = /^[a-z]+:[a-z-]+:/u;
const GRANOLA_REFERENCE = /^granola:/u;
const GRANOLA_MEETING_DAY = /^granola:meeting:[^:]+:(\d{4}-\d{2}-\d{2})$/u;
const UNNAMEABLE_REFERENCE = /^linear:(?:project|cycle):/u;
const LINEAR_COMMENT_REFERENCE = /^linear:comment:([^:]+):/u;
const COMMIT_SHA = /^[0-9a-f]{40,64}$/iu;
const SHORT_SHA_LENGTH = 7;

export interface ResourceReference {
  readonly primary: string | null;
  readonly repository: string | null;
}

const MEETING_LABEL = m.circles_resource_meeting();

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
          linearCommentReference(externalRef),
          Option.map(granolaReference(externalRef), (primary) => ({ primary, repository: null })),
          githubReference(externalRef),
        ]),
        () => bareReference(externalRef),
      );
