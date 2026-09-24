import { Option } from "effect";

const REFERENCE_PREFIX = /^[a-z]+:[a-z-]+:/u;
const GRANOLA_REFERENCE = /^granola:/u;
const GRANOLA_MEETING_DAY = /^granola:meeting:[^:]+:(\d{4}-\d{2}-\d{2})$/u;
const UNNAMEABLE_REFERENCE = /^linear:(?:project|cycle):/u;
const LINEAR_COMMENT_REFERENCE = /^linear:comment:([^:]+):/u;

export interface ResourceReference {
  readonly primary: string | null;
  readonly repository: string | null;
}

const MEETING_LABEL = "Meeting";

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

export const externalReference = (externalRef: string): ResourceReference =>
  UNNAMEABLE_REFERENCE.test(externalRef)
    ? { primary: null, repository: null }
    : Option.getOrElse(linearCommentReference(externalRef), () =>
        Option.match(granolaReference(externalRef), {
          onNone: () => bareReference(externalRef),
          onSome: (primary) => ({ primary, repository: null }),
        }),
      );
