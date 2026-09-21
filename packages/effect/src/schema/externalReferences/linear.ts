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

export const LinearReferenceTarget = Schema.Struct({
  provider: Schema.Literal("linear"),
  identifier: Schema.String.pipe(
    Schema.filter((value) => parseLinearReferenceIdentifier(value) !== undefined),
    Schema.maxLength(128),
  ),
  url: Schema.optional(Schema.String.pipe(Schema.maxLength(4096))),
});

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

export const LinearReferenceDetails = Schema.Struct({
  provider: Schema.Literal("linear"),
  ...ExternalReferenceDisplayFields,
  status: Schema.NullOr(Schema.String),
  assignee: Schema.NullOr(Schema.String),
  priority: Schema.NullOr(Schema.String),
  project: Schema.NullOr(Schema.String),
  statusType: Schema.NullOr(LinearStatusType),
  statusColor: Schema.NullOr(LinearReferenceColor),
  priorityValue: Schema.NullOr(Schema.Literal(0, 1, 2, 3, 4)),
  teamName: Schema.NullOr(Schema.String.pipe(Schema.maxLength(256))),
  updatedAt: Schema.NullOr(
    Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)),
  ),
});

export type LinearReferenceDetails = typeof LinearReferenceDetails.Type;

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
  parseUrl: parseLinearReferenceUrl,
  parseIdentifier: parseLinearReferenceIdentifier,
} satisfies ExternalReferenceProvider<LinearReferenceTarget>;
