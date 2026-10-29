import type { ConnectorResourceProviderValue } from "./integrations";
import { Option, Schema } from "effect";
import { isGranolaNoteIdentifier } from "#schema/externalReferences/granola";
import { connectorResourceProviderFromSlug, GranolaWebhookEventTypeSchema } from "./integrations";

const ISO_DATE_LENGTH = 10;

export const ConnectorProviderSchema = Schema.Literal("github", "linear", "granola");

export type ConnectorProvider = typeof ConnectorProviderSchema.Type;

export const ConnectorAuthorSchema = Schema.Struct({
  login: Schema.optional(Schema.String),
  email: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  avatarUrl: Schema.optional(Schema.String),
});

export type ConnectorAuthor = typeof ConnectorAuthorSchema.Type;

export const ConnectorCommentSchema = Schema.Struct({
  author: ConnectorAuthorSchema,
  body: Schema.String,
  createdAt: Schema.String,
  id: Schema.optional(Schema.String),
  bot: Schema.optional(Schema.Boolean),
  botName: Schema.optional(Schema.String),
  links: Schema.optional(Schema.Array(Schema.String)),
});

export type ConnectorComment = typeof ConnectorCommentSchema.Type;

export const ConnectorGithubDetailsSchema = Schema.Struct({
  repositoryId: Schema.String,
  repositoryFullName: Schema.String,
  number: Schema.Number,
  draft: Schema.optional(Schema.Boolean),
  merged: Schema.optional(Schema.Boolean),
  baseRef: Schema.optional(Schema.String),
  headRef: Schema.optional(Schema.String),
});

const LINEAR_STATE_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/iu;

export const LinearStateColorSchema = Schema.String.pipe(Schema.pattern(LINEAR_STATE_COLOR));

export const linearStateColor = (value: string | null | undefined) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(LinearStateColorSchema)(value));

export const ConnectorLinearDetailsSchema = Schema.Struct({
  issueId: Schema.String,
  teamId: Schema.String,
  state: Schema.optional(Schema.String),
  identifier: Schema.optional(Schema.String),
  teamKey: Schema.optional(Schema.String),
  stateType: Schema.optional(Schema.String),
  stateColor: Schema.optional(LinearStateColorSchema),
  priority: Schema.optional(Schema.Number),
  labels: Schema.optional(Schema.Array(Schema.String)),
  assigneeName: Schema.optional(Schema.String),
});

export const ConnectorGranolaDetailsSchema = Schema.Struct({
  noteId: Schema.optional(Schema.String),
  folderIds: Schema.Array(Schema.String),
});

export const ConnectorMemoryEventSchema = Schema.Struct({
  provider: ConnectorProviderSchema,
  externalRef: Schema.String,
  eventId: Schema.String,
  action: Schema.String,
  title: Schema.String,
  body: Schema.String,
  comments: Schema.Array(ConnectorCommentSchema),
  author: ConnectorAuthorSchema,
  bot: Schema.optional(Schema.Boolean),
  url: Schema.String,
  createdAt: Schema.String,
  updatedAt: Schema.String,
  reintersectLinks: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
  bodyLinks: Schema.optional(Schema.Array(Schema.String)),
  archived: Schema.optional(Schema.Boolean),
  github: Schema.optional(ConnectorGithubDetailsSchema),
  linear: Schema.optional(ConnectorLinearDetailsSchema),
  granola: Schema.optional(ConnectorGranolaDetailsSchema),
});

export type ConnectorMemoryEvent = typeof ConnectorMemoryEventSchema.Type;

export const GranolaNotePointerSchema = Schema.TaggedStruct("granolaNotePointer", {
  externalRef: Schema.String,
  eventId: Schema.String,
  noteId: Schema.String,
  eventType: GranolaWebhookEventTypeSchema,
});

export type GranolaNotePointer = typeof GranolaNotePointerSchema.Type;

export const ConnectorResourceRemovedSchema = Schema.TaggedStruct("connectorResourceRemoved", {
  provider: ConnectorProviderSchema,
  externalRef: Schema.String,
  eventId: Schema.String,
});

export type ConnectorResourceRemoved = typeof ConnectorResourceRemovedSchema.Type;

export const ConnectorMemoryJobEventSchema = Schema.Union(
  ConnectorMemoryEventSchema,
  GranolaNotePointerSchema,
  ConnectorResourceRemovedSchema,
);

export type ConnectorMemoryJobEvent = typeof ConnectorMemoryJobEventSchema.Type;

export const connectorMemoryDeduplicationId = ({ eventId, externalRef }: ConnectorMemoryJobEvent) =>
  `connector:${externalRef}:${eventId}`;

const refInteger = (value: string) =>
  Option.filter(Option.some(Number(value)), Number.isSafeInteger);

export const githubRepositoryRef = (repositoryFullName: string) =>
  `github:repo:${repositoryFullName}`;

const GITHUB_REPOSITORY_REF = /^github:repo:([^:#]+)$/u;

export const parseGithubRepositoryRef = (externalRef: string) =>
  Option.map(Option.fromNullable(GITHUB_REPOSITORY_REF.exec(externalRef)), (match) => match[1]);

export interface GithubPullRequestRefOptions {
  readonly repositoryFullName: string;
  readonly number: number;
}

export const githubPullRequestRef = ({ repositoryFullName, number }: GithubPullRequestRefOptions) =>
  `github:pr:${repositoryFullName}#${number}`;

const GITHUB_PULL_REQUEST_REF = /^github:pr:(.+)#(\d+)$/u;

export const parseGithubPullRequestRef = (externalRef: string) =>
  Option.map(
    Option.fromNullable(GITHUB_PULL_REQUEST_REF.exec(externalRef)),
    (match): GithubPullRequestRefOptions => ({
      repositoryFullName: match[1],
      number: Number(match[2]),
    }),
  );

export interface GithubIssueRefOptions {
  readonly repositoryFullName: string;
  readonly number: number;
}

export const githubIssueRef = ({ repositoryFullName, number }: GithubIssueRefOptions) =>
  `github:issue:${repositoryFullName}#${number}`;

const GITHUB_ISSUE_REF = /^github:issue:(.+)#(\d+)$/u;

export const parseGithubIssueRef = (externalRef: string) =>
  Option.map(
    Option.fromNullable(GITHUB_ISSUE_REF.exec(externalRef)),
    (match): GithubIssueRefOptions => ({
      repositoryFullName: match[1],
      number: Number(match[2]),
    }),
  );

export interface GithubFileRefOptions {
  readonly repositoryFullName: string;
  readonly ref: string;
  readonly path: string;
}

export const githubFileRef = ({ path, ref, repositoryFullName }: GithubFileRefOptions) =>
  `github:file:${repositoryFullName}:${ref}:${path}`;

const GITHUB_FILE_REF = /^github:file:([^:#]+):([^:#]+):(.+)$/u;

export const parseGithubFileRef = (externalRef: string) =>
  Option.map(
    Option.fromNullable(GITHUB_FILE_REF.exec(externalRef)),
    (match): GithubFileRefOptions => ({
      repositoryFullName: match[1],
      ref: match[2],
      path: match[3],
    }),
  );

export interface GithubWorkflowRefOptions {
  readonly repositoryFullName: string;
  readonly workflowId: string;
}

export const githubWorkflowRef = ({ repositoryFullName, workflowId }: GithubWorkflowRefOptions) =>
  `github:workflow:${repositoryFullName}:${workflowId}`;

const GITHUB_WORKFLOW_REF = /^github:workflow:([^:#]+):([^:#]+)$/u;

export const parseGithubWorkflowRef = (externalRef: string) =>
  Option.map(
    Option.fromNullable(GITHUB_WORKFLOW_REF.exec(externalRef)),
    (match): GithubWorkflowRefOptions => ({
      repositoryFullName: match[1],
      workflowId: match[2],
    }),
  );

export interface GithubRunRefOptions {
  readonly repositoryFullName: string;
  readonly runId: number;
  readonly attempt?: number;
}

export const githubRunRef = ({ attempt, repositoryFullName, runId }: GithubRunRefOptions) =>
  `github:run:${repositoryFullName}:${runId}${attempt === undefined ? "" : `:${attempt}`}`;

const GITHUB_RUN_REF = /^github:run:([^:#]+):([1-9][0-9]*)(?::([1-9][0-9]*))?$/u;

export const parseGithubRunRef = (externalRef: string) =>
  Option.flatMap(Option.fromNullable(GITHUB_RUN_REF.exec(externalRef)), (match) =>
    Option.flatMap(refInteger(match[2]), (runId) =>
      Option.map(
        match[3] === undefined ? Option.some(undefined) : refInteger(match[3]),
        (attempt): GithubRunRefOptions => ({
          repositoryFullName: match[1],
          runId,
          ...(attempt === undefined ? {} : { attempt }),
        }),
      ),
    ),
  );

export interface GithubJobRefOptions {
  readonly repositoryFullName: string;
  readonly runId: number;
  readonly jobId: number;
}

export const githubJobRef = ({ jobId, repositoryFullName, runId }: GithubJobRefOptions) =>
  `github:job:${repositoryFullName}:${runId}:${jobId}`;

const GITHUB_JOB_REF = /^github:job:([^:#]+):([1-9][0-9]*):([1-9][0-9]*)$/u;

export const parseGithubJobRef = (externalRef: string) =>
  Option.flatMap(Option.fromNullable(GITHUB_JOB_REF.exec(externalRef)), (match) =>
    Option.flatMap(refInteger(match[2]), (runId) =>
      Option.map(
        refInteger(match[3]),
        (jobId): GithubJobRefOptions => ({ repositoryFullName: match[1], runId, jobId }),
      ),
    ),
  );

export const linearIssueRef = (identifier: string) => `linear:issue:${identifier}`;

const LINEAR_ISSUE_REF = /^linear:issue:(.+)$/u;

export const parseLinearIssueRef = (externalRef: string) =>
  Option.map(Option.fromNullable(LINEAR_ISSUE_REF.exec(externalRef)), (match) => match[1]);

export const linearProjectRef = (id: string) => `linear:project:${id}`;

const LINEAR_PROJECT_REF = /^linear:project:([^:]+)$/u;

export const parseLinearProjectRef = (externalRef: string) =>
  Option.map(Option.fromNullable(LINEAR_PROJECT_REF.exec(externalRef)), (match) => match[1]);

export const linearCycleRef = (id: string) => `linear:cycle:${id}`;

const LINEAR_CYCLE_REF = /^linear:cycle:([^:]+)$/u;

export const parseLinearCycleRef = (externalRef: string) =>
  Option.map(Option.fromNullable(LINEAR_CYCLE_REF.exec(externalRef)), (match) => match[1]);

export interface LinearCommentRefOptions {
  readonly identifier: string;
  readonly commentId: string;
}

export const linearCommentRef = ({ commentId, identifier }: LinearCommentRefOptions) =>
  `linear:comment:${identifier}:${commentId}`;

const LINEAR_COMMENT_REF = /^linear:comment:([^:]+):(.+)$/u;

export const parseLinearCommentRef = (externalRef: string) =>
  Option.map(
    Option.fromNullable(LINEAR_COMMENT_REF.exec(externalRef)),
    (match): LinearCommentRefOptions => ({ identifier: match[1], commentId: match[2] }),
  );

export const granolaNoteRef = (noteId: string) => `granola:note:${noteId}`;

const GRANOLA_NOTE_REF = /^granola:(?:note|meeting):([^:]+)/u;

export const parseGranolaNoteRef = (externalRef: string) =>
  Option.map(Option.fromNullable(GRANOLA_NOTE_REF.exec(externalRef)), (match) => match[1]);

export const parseGranolaApiNoteRef = (externalRef: string) =>
  Option.filter(parseGranolaNoteRef(externalRef), isGranolaNoteIdentifier);

export const granolaDocumentRef = (documentId: string) => `granola:doc:${documentId}`;

const GRANOLA_DOCUMENT_REF =
  /^granola:doc:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/u;

export const parseGranolaDocumentRef = (externalRef: string) =>
  Option.map(Option.fromNullable(GRANOLA_DOCUMENT_REF.exec(externalRef)), (match) => match[1]);

export const granolaShareRef = (shareToken: string) => `granola:share:${shareToken}`;

const GRANOLA_SHARE_REF =
  /^granola:share:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/u;

export const parseGranolaShareRef = (externalRef: string) =>
  Option.map(Option.fromNullable(GRANOLA_SHARE_REF.exec(externalRef)), (match) => match[1]);

export interface GranolaMeetingRefOptions {
  readonly noteId: string;
  readonly createdAt: string;
}

export const granolaMeetingRef = ({ createdAt, noteId }: GranolaMeetingRefOptions) =>
  `granola:meeting:${noteId}:${new Date(createdAt).toISOString().slice(0, ISO_DATE_LENGTH)}`;

export const webRef = (normalizedUrl: string) => `web:${normalizedUrl}`;

const WEB_REF = /^web:(https?:\/\/.+)$/u;

export const parseWebRef = (externalRef: string) =>
  Option.map(Option.fromNullable(WEB_REF.exec(externalRef)), (match) => match[1]);

export const reintersectPostRef = (postId: string) => `reintersect:post:${postId}`;

const REINTERSECT_POST_REF = /^reintersect:post:([^:]+)$/u;

export const parseReintersectPostRef = (externalRef: string) =>
  Option.map(Option.fromNullable(REINTERSECT_POST_REF.exec(externalRef)), (match) => match[1]);

export const reintersectMessageRef = (messageId: string) => `reintersect:message:${messageId}`;

const REINTERSECT_MESSAGE_REF = /^reintersect:message:([^:]+)$/u;

export const parseReintersectMessageRef = (externalRef: string) =>
  Option.map(Option.fromNullable(REINTERSECT_MESSAGE_REF.exec(externalRef)), (match) => match[1]);

export const reintersectDecisionRef = (decisionId: string) => `reintersect:decision:${decisionId}`;

const REINTERSECT_DECISION_REF = /^reintersect:decision:([^:]+)$/u;

export const parseReintersectDecisionRef = (externalRef: string) =>
  Option.map(Option.fromNullable(REINTERSECT_DECISION_REF.exec(externalRef)), (match) => match[1]);

export const reintersectAgentRef = (conversationId: string) =>
  `reintersect:agent:${conversationId}`;

const REINTERSECT_AGENT_REF = /^reintersect:agent:([^:]+)$/u;

export const parseReintersectAgentRef = (externalRef: string) =>
  Option.map(Option.fromNullable(REINTERSECT_AGENT_REF.exec(externalRef)), (match) => match[1]);

export const reintersectCallRef = (callId: string) => `reintersect:call:${callId}`;

const REINTERSECT_CALL_REF = /^reintersect:call:([^:]+)$/u;

export const parseReintersectCallRef = (externalRef: string) =>
  Option.map(Option.fromNullable(REINTERSECT_CALL_REF.exec(externalRef)), (match) => match[1]);

export const reintersectStoryRef = (storyId: string) => `reintersect:story:${storyId}`;

const REINTERSECT_STORY_REF = /^reintersect:story:([^:]+)$/u;

export const parseReintersectStoryRef = (externalRef: string) =>
  Option.map(Option.fromNullable(REINTERSECT_STORY_REF.exec(externalRef)), (match) => match[1]);

export const reintersectPersonRef = (memberId: string) => `reintersect:person:${memberId}`;

const REINTERSECT_PERSON_REF = /^reintersect:person:([^:]+)$/u;

export const parseReintersectPersonRef = (externalRef: string) =>
  Option.map(Option.fromNullable(REINTERSECT_PERSON_REF.exec(externalRef)), (match) => match[1]);

export const reintersectCircleRef = (circleSlug: string) => `reintersect:circle:${circleSlug}`;

const REINTERSECT_CIRCLE_REF = /^reintersect:circle:([^:]+)$/u;

export const parseReintersectCircleRef = (externalRef: string) =>
  Option.map(Option.fromNullable(REINTERSECT_CIRCLE_REF.exec(externalRef)), (match) => match[1]);

export interface ConnectorResourceLink {
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly url: string;
}

export const connectorProviderOfRef = (externalRef: string) =>
  connectorResourceProviderFromSlug(externalRef.split(":")[0]);
