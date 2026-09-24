import type { ExternalReferenceProvider } from "./types";
import { Schema } from "effect";
import { ExternalReferenceDisplayFields } from "./common";

export const parseLinearReferenceIdentifier = (value: string) => {
  if (
    !/^[A-Za-z][A-Za-z0-9]*-[1-9][0-9]*$/.test(value) ||
    value.length > 128 ||
    value !== value.trim()
  )
    return;

  return { provider: "linear" as const, identifier: value.toUpperCase() };
};

export const parseLinearReferenceUrl = (value: string) => {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: URL parsing must reject characters that URL normalizes away.
  if (/[\\\\\u0000-\u0020\u007f]/.test(value) || value.length > 4096) return;
  if (!/^https?:\/\/linear\.app\//i.test(value)) return;

  try {
    const url = new URL(value);
    const match =
      /^\/([A-Za-z0-9_-]+)\/issue\/([A-Za-z][A-Za-z0-9]*-[1-9][0-9]*)(?:\/[^/]+)?\/?$/.exec(
        url.pathname,
      );

    if (
      (url.protocol !== "https:" && url.protocol !== "http:") ||
      url.hostname !== "linear.app" ||
      url.port ||
      url.username ||
      url.password ||
      !match?.[2]
    )
      return;

    const target = parseLinearReferenceIdentifier(match[2]);

    if (!target) return;

    url.search = "";

    return { ...target, url: url.toString() };
  } catch {
    return;
  }
};

const LINEAR_PROJECT_PATH =
  /^\/([A-Za-z0-9_-]+)\/project\/([A-Za-z0-9._~-]+)(?:\/[A-Za-z0-9._~-]+)?\/?$/;
const LINEAR_CYCLE_PATH =
  /^\/([A-Za-z0-9_-]+)\/team\/([A-Za-z][A-Za-z0-9]*)\/cycle\/([1-9][0-9]*)\/?$/;
const LINEAR_PROJECT_SLUG_ID = /^[A-Za-z0-9]+$/;

const linearLocation = (value: string) => {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: URL parsing must reject characters that URL normalizes away.
  if (/[\\\u0000- \u007f]/.test(value) || value.length > 4096) return;
  if (!/^https?:\/\/linear\.app\//i.test(value)) return;

  try {
    const url = new URL(value);

    if (
      (url.protocol !== "https:" && url.protocol !== "http:") ||
      url.hostname !== "linear.app" ||
      url.port ||
      url.username ||
      url.password
    )
      return;

    url.search = "";

    return url;
  } catch {
    return;
  }
};

export const parseLinearProjectReferenceUrl = (value: string) => {
  const url = linearLocation(value);
  const slug = url === undefined ? undefined : LINEAR_PROJECT_PATH.exec(url.pathname)?.[2];
  if (url === undefined || slug === undefined) return;

  const id = slug.slice(slug.lastIndexOf("-") + 1);
  if (!LINEAR_PROJECT_SLUG_ID.test(id)) return;

  return {
    provider: "linear" as const,
    kind: "project" as const,
    id,
    identifier: slug,
    url: url.toString(),
  };
};

export const parseLinearCycleReferenceUrl = (value: string) => {
  const url = linearLocation(value);
  const match = url === undefined ? null : LINEAR_CYCLE_PATH.exec(url.pathname);
  if (url === undefined || match === null) return;

  const identifier = `${match[2].toUpperCase()}-${match[3]}`;

  return {
    provider: "linear" as const,
    kind: "cycle" as const,
    id: identifier,
    identifier,
    url: url.toString(),
  };
};

export const parseLinearTargetUrl = (value: string) =>
  parseLinearReferenceUrl(value) ??
  parseLinearProjectReferenceUrl(value) ??
  parseLinearCycleReferenceUrl(value);

export const LinearIssueReferenceTarget = Schema.Struct({
  provider: Schema.Literal("linear"),
  kind: Schema.optional(Schema.Literal("issue")),
  identifier: Schema.String.pipe(
    Schema.filter((value) => parseLinearReferenceIdentifier(value) !== undefined),
    Schema.maxLength(128),
  ),
  url: Schema.optional(Schema.String.pipe(Schema.maxLength(4096))),
});

interface LinearAddressedTargetIdentity {
  readonly provider: string;
  readonly kind: string;
  readonly id: string;
  readonly identifier: string;
  readonly url: string;
}

const matchesLinearReferenceTarget = (target: LinearAddressedTargetIdentity) => {
  const parsed =
    target.kind === "project"
      ? parseLinearProjectReferenceUrl(target.url)
      : parseLinearCycleReferenceUrl(target.url);

  return (
    parsed !== undefined &&
    parsed.kind === target.kind &&
    parsed.id === target.id &&
    parsed.identifier === target.identifier &&
    parsed.url === target.url
  );
};

const LinearAddressedTargetFields = {
  provider: Schema.Literal("linear"),
  id: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
  identifier: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256)),
  url: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(4096)),
};

export const LinearProjectReferenceTarget = Schema.Struct({
  ...LinearAddressedTargetFields,
  kind: Schema.Literal("project"),
}).pipe(Schema.filter(matchesLinearReferenceTarget));

export const LinearCycleReferenceTarget = Schema.Struct({
  ...LinearAddressedTargetFields,
  kind: Schema.Literal("cycle"),
}).pipe(Schema.filter(matchesLinearReferenceTarget));

export const LinearReferenceTarget = Schema.Union(
  LinearIssueReferenceTarget,
  LinearProjectReferenceTarget,
  LinearCycleReferenceTarget,
);

export type LinearReferenceTarget = typeof LinearReferenceTarget.Type;

export const LinearStatusType = Schema.Literal(
  "triage",
  "backlog",
  "unstarted",
  "started",
  "completed",
  "canceled",
  "duplicate",
);
export const LinearReferenceColor = Schema.String.pipe(Schema.pattern(/^#[0-9a-fA-F]{6}$/));

const LinearTimestamp = Schema.String.pipe(
  Schema.pattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
);
const LinearDate = Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/));
const LinearEntityId = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));
const LinearDisplayName = Schema.String.pipe(Schema.maxLength(256));
const LinearEntityUrl = Schema.String.pipe(Schema.maxLength(4096));
const LinearCount = Schema.Number.pipe(
  Schema.finite(),
  Schema.int(),
  Schema.between(0, Number.MAX_SAFE_INTEGER),
);
const LinearProgress = Schema.Number.pipe(Schema.finite(), Schema.between(0, 1));

export const LinearReferenceLabel = Schema.Struct({
  id: LinearEntityId,
  name: LinearDisplayName,
  color: Schema.NullOr(LinearReferenceColor),
});

export const LinearReferenceCycle = Schema.Struct({
  id: LinearEntityId,
  name: Schema.NullOr(LinearDisplayName),
  number: LinearCount,
  startsAt: Schema.NullOr(LinearTimestamp),
  endsAt: Schema.NullOr(LinearTimestamp),
});

export const LinearReferenceDetails = Schema.Struct({
  provider: Schema.Literal("linear"),
  kind: Schema.optional(Schema.Literal("issue")),
  ...ExternalReferenceDisplayFields,
  status: Schema.NullOr(Schema.String),
  assignee: Schema.NullOr(Schema.String),
  priority: Schema.NullOr(Schema.String),
  project: Schema.NullOr(Schema.String),
  statusType: Schema.NullOr(LinearStatusType),
  statusColor: Schema.NullOr(LinearReferenceColor),
  priorityValue: Schema.NullOr(Schema.Literal(0, 1, 2, 3, 4)),
  teamName: Schema.NullOr(Schema.String.pipe(Schema.maxLength(256))),
  updatedAt: Schema.NullOr(LinearTimestamp),
  createdAt: Schema.optional(Schema.NullOr(LinearTimestamp)),
  archivedAt: Schema.optional(Schema.NullOr(LinearTimestamp)),
  trashed: Schema.optional(Schema.NullOr(Schema.Boolean)),
  estimate: Schema.optional(
    Schema.NullOr(Schema.Number.pipe(Schema.finite(), Schema.nonNegative())),
  ),
  dueDate: Schema.optional(Schema.NullOr(LinearDate)),
  parentIdentifier: Schema.optional(Schema.NullOr(LinearDisplayName)),
  previousIdentifiers: Schema.optional(Schema.Array(LinearDisplayName).pipe(Schema.maxItems(20))),
  projectId: Schema.optional(Schema.NullOr(LinearEntityId)),
  projectUrl: Schema.optional(Schema.NullOr(LinearEntityUrl)),
  cycle: Schema.optional(Schema.NullOr(LinearReferenceCycle)),
  labels: Schema.optional(Schema.Array(LinearReferenceLabel).pipe(Schema.maxItems(50))),
  assigneeId: Schema.optional(Schema.NullOr(LinearEntityId)),
  creatorId: Schema.optional(Schema.NullOr(LinearEntityId)),
  creatorName: Schema.optional(Schema.NullOr(LinearDisplayName)),
  creatorAvatarUrl: Schema.optional(Schema.NullOr(LinearEntityUrl)),
});

export type LinearReferenceDetails = typeof LinearReferenceDetails.Type;

export const LinearProjectDetails = Schema.Struct({
  provider: Schema.Literal("linear"),
  kind: Schema.Literal("project"),
  id: LinearEntityId,
  name: LinearDisplayName,
  url: LinearEntityUrl,
  description: Schema.NullOr(Schema.String),
  state: Schema.NullOr(LinearDisplayName),
  progress: Schema.NullOr(LinearProgress),
  lead: Schema.NullOr(LinearDisplayName),
  startDate: Schema.NullOr(LinearDate),
  targetDate: Schema.NullOr(LinearDate),
  teams: Schema.Array(LinearDisplayName).pipe(Schema.maxItems(20)),
  issueCount: Schema.NullOr(LinearCount),
  leadAvatarUrl: Schema.optional(Schema.NullOr(LinearEntityUrl)),
});

export type LinearProjectDetails = typeof LinearProjectDetails.Type;

export const LinearCycleDetails = Schema.Struct({
  provider: Schema.Literal("linear"),
  kind: Schema.Literal("cycle"),
  id: LinearEntityId,
  name: Schema.NullOr(LinearDisplayName),
  number: LinearCount,
  url: Schema.NullOr(LinearEntityUrl),
  startsAt: Schema.NullOr(LinearTimestamp),
  endsAt: Schema.NullOr(LinearTimestamp),
  progress: Schema.NullOr(LinearProgress),
  team: Schema.NullOr(LinearDisplayName),
  issueCounts: Schema.NullOr(Schema.Struct({ total: LinearCount, completed: LinearCount })),
});

export type LinearCycleDetails = typeof LinearCycleDetails.Type;

export const LinearIssueSearchQuery = Schema.Trim.pipe(
  Schema.filter(
    (query) =>
      query.length === 0 ||
      (query.length >= 2 && query.length <= 200) ||
      parseLinearReferenceUrl(query) !== undefined,
  ),
  Schema.maxLength(4096),
);
export const LinearIssueSearchCursor = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(1024),
  Schema.pattern(/^[!-~]+$/),
);
export const LinearIssueSearchFilter = Schema.Literal("all", "assigned", "active");
export type LinearIssueSearchFilter = typeof LinearIssueSearchFilter.Type;

export const LinearIssueSearchResults = Schema.Struct({
  issues: Schema.Array(LinearReferenceDetails).pipe(Schema.maxItems(20)),
  nextCursor: Schema.NullOr(LinearIssueSearchCursor),
});

export class LinearAccountRequired extends Schema.TaggedError<LinearAccountRequired>()(
  "LinearAccountRequired",
  { message: Schema.String },
) {}

export class LinearAccountWorkspaceMismatch extends Schema.TaggedError<LinearAccountWorkspaceMismatch>()(
  "LinearAccountWorkspaceMismatch",
  { message: Schema.String },
) {}

export const LINEAR_REFERENCE_PROVIDER = {
  name: "linear",
  parseUrl: parseLinearTargetUrl,
  parseIdentifier: parseLinearReferenceIdentifier,
} satisfies ExternalReferenceProvider<LinearReferenceTarget>;
