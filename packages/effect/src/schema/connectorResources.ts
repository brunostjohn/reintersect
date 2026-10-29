import type { ConnectorResourceLink } from "./connectorEvents";
import { Match, Option, Schema } from "effect";
import { LINK_URL_MAX_LENGTH, linkHostname } from "#links/index";
import {
  GithubIssueStateReason,
  GithubJobReferenceDetails,
  GithubPullRequestLabel,
  GithubPullRequestReferenceDetails,
  GithubPullRequestReviewer,
  GithubReviewDecision,
  GithubRunReferenceDetails,
} from "#schema/externalReferences/github";
import { GranolaMeetingFields } from "#schema/externalReferences/granola";
import {
  IntegrationReferenceAccessSchema,
  IntegrationReferencePresentationFields,
  parseIntegrationRef,
} from "#schema/externalReferences/integration";
import {
  LinearProjectDetails,
  LinearReferenceCycle,
  LinearReferenceDetails,
  LinearReferenceLabel,
} from "#schema/externalReferences/linear";
import {
  WebCrawlStatusSchema,
  WebPageFailureSchema,
  WebReferenceFavicon,
  WebReferenceImage,
} from "#schema/externalReferences/web";
import {
  LinearStateColorSchema,
  parseGithubFileRef,
  parseGithubIssueRef,
  parseGithubJobRef,
  parseGithubPullRequestRef,
  parseGithubRepositoryRef,
  parseGithubRunRef,
  parseGithubWorkflowRef,
  parseGranolaDocumentRef,
  parseGranolaNoteRef,
  parseGranolaShareRef,
  parseLinearCommentRef,
  parseLinearCycleRef,
  parseLinearIssueRef,
  parseLinearProjectRef,
  parseReintersectAgentRef,
  parseReintersectCallRef,
  parseReintersectCircleRef,
  parseReintersectDecisionRef,
  parseReintersectMessageRef,
  parseReintersectPersonRef,
  parseReintersectPostRef,
  parseReintersectStoryRef,
  parseWebRef,
} from "./connectorEvents";

export const CONNECTOR_RESOURCE_DETAILS_VERSION = 3;

const DetailsVersion = Schema.optional(Schema.Number);

const BoundedText = Schema.String.pipe(Schema.maxLength(256));

const ExcerptText = Schema.String.pipe(Schema.maxLength(1000));

const DetailsCount = Schema.Number.pipe(
  Schema.finite(),
  Schema.int(),
  Schema.between(0, Number.MAX_SAFE_INTEGER),
);

const DetailsNumber = Schema.Number.pipe(Schema.finite());

const TimestampText = Schema.String.pipe(Schema.maxLength(64));

const LinearTimestampOrNull = LinearReferenceDetails.fields.updatedAt;

const LinearDateOrNull = LinearProjectDetails.fields.startDate;

const GithubDetailsBaseFields = {
  version: DetailsVersion,
  repositoryId: Schema.optional(Schema.String),
  repositoryFullName: Schema.optional(Schema.String),
};

export const ConnectorResourceGithubRepositoryDetailsSchema = Schema.TaggedStruct("github", {
  ...GithubDetailsBaseFields,
  kind: Schema.Literal("repository"),
  private: Schema.optional(Schema.Boolean),
  archived: Schema.optional(Schema.Boolean),
  defaultBranch: Schema.optional(Schema.NullOr(BoundedText)),
  language: Schema.optional(Schema.NullOr(BoundedText)),
  visibility: Schema.optional(Schema.NullOr(BoundedText)),
  htmlUrl: Schema.optional(Schema.NullOr(Schema.String)),
  topics: Schema.optional(Schema.Array(BoundedText).pipe(Schema.maxItems(50))),
  stargazers: Schema.optional(Schema.NullOr(DetailsCount)),
  openPrCount: Schema.optional(Schema.NullOr(DetailsCount)),
  readmeExcerpt: Schema.optional(Schema.NullOr(Schema.String)),
  pushedAt: Schema.optional(Schema.NullOr(TimestampText)),
  updatedAt: Schema.optional(Schema.NullOr(TimestampText)),
});

export type ConnectorResourceGithubRepositoryDetails =
  typeof ConnectorResourceGithubRepositoryDetailsSchema.Type;

export const ConnectorResourceGithubWorkflowDetailsSchema = Schema.TaggedStruct("github", {
  ...GithubDetailsBaseFields,
  kind: Schema.Literal("workflow"),
  workflowId: Schema.optional(Schema.String),
  path: Schema.optional(Schema.NullOr(Schema.String)),
});

export type ConnectorResourceGithubWorkflowDetails =
  typeof ConnectorResourceGithubWorkflowDetailsSchema.Type;

const GithubCheckFields = {
  status: Schema.optional(Schema.NullOr(BoundedText)),
  conclusion: Schema.optional(Schema.NullOr(BoundedText)),
  attempt: Schema.optional(Schema.NullOr(DetailsCount)),
  headSha: Schema.optional(Schema.NullOr(BoundedText)),
  headCommitMessage: Schema.optional(Schema.NullOr(ExcerptText)),
  workflowName: Schema.optional(Schema.NullOr(BoundedText)),
  workflowId: Schema.optional(Schema.String),
  runNumber: Schema.optional(Schema.NullOr(DetailsCount)),
  startedAt: Schema.optional(Schema.NullOr(TimestampText)),
  completedAt: Schema.optional(Schema.NullOr(TimestampText)),
  durationMs: Schema.optional(Schema.NullOr(DetailsCount)),
};

export const ConnectorResourceGithubRunDetailsSchema = Schema.TaggedStruct("github", {
  ...GithubDetailsBaseFields,
  ...GithubCheckFields,
  kind: Schema.Literal("run"),
  runId: Schema.optional(DetailsNumber),
  headBranch: Schema.optional(Schema.NullOr(BoundedText)),
  event: Schema.optional(Schema.NullOr(BoundedText)),
  actor: Schema.optional(Schema.NullOr(BoundedText)),
  pullRequest: Schema.optional(Schema.NullOr(DetailsNumber)),
  jobs: Schema.optional(GithubRunReferenceDetails.fields.jobs),
  totalJobs: Schema.optional(Schema.NullOr(DetailsCount)),
  jobsUnavailable: Schema.optional(Schema.Boolean),
  updatedAt: Schema.optional(Schema.NullOr(TimestampText)),
});

export type ConnectorResourceGithubRunDetails = typeof ConnectorResourceGithubRunDetailsSchema.Type;

export const ConnectorResourceGithubJobDetailsSchema = Schema.TaggedStruct("github", {
  ...GithubDetailsBaseFields,
  ...GithubCheckFields,
  kind: Schema.Literal("job"),
  runId: Schema.optional(DetailsNumber),
  jobId: Schema.optional(DetailsNumber),
  failedStep: Schema.optional(Schema.NullOr(Schema.String)),
  steps: Schema.optional(GithubJobReferenceDetails.fields.steps),
});

export type ConnectorResourceGithubJobDetails = typeof ConnectorResourceGithubJobDetailsSchema.Type;

export const ConnectorResourceGithubPullRequestDetailsSchema = Schema.TaggedStruct("github", {
  ...GithubDetailsBaseFields,
  kind: Schema.optionalWith(Schema.Literal("pull_request"), {
    default: () => "pull_request" as const,
  }),
  number: Schema.optional(DetailsNumber),
  draft: Schema.optional(Schema.Boolean),
  merged: Schema.optional(Schema.Boolean),
  baseRef: Schema.optional(Schema.String),
  headRef: Schema.optional(Schema.String),
  headSha: Schema.optional(Schema.NullOr(BoundedText)),
  additions: Schema.optional(Schema.NullOr(DetailsCount)),
  deletions: Schema.optional(Schema.NullOr(DetailsCount)),
  changedFiles: Schema.optional(Schema.NullOr(DetailsCount)),
  commentCount: Schema.optional(Schema.NullOr(DetailsCount)),
  checks: Schema.optional(GithubPullRequestReferenceDetails.fields.checks),
  reviewDecision: Schema.optional(Schema.NullOr(GithubReviewDecision)),
  reviewers: Schema.optional(Schema.Array(GithubPullRequestReviewer).pipe(Schema.maxItems(50))),
  requestedReviewers: Schema.optional(Schema.Array(BoundedText).pipe(Schema.maxItems(50))),
  labels: Schema.optional(Schema.Array(GithubPullRequestLabel).pipe(Schema.maxItems(50))),
  milestone: Schema.optional(Schema.NullOr(BoundedText)),
  mergeableState: Schema.optional(Schema.NullOr(BoundedText)),
  createdAt: Schema.optional(Schema.NullOr(TimestampText)),
  updatedAt: Schema.optional(Schema.NullOr(TimestampText)),
  mergedAt: Schema.optional(Schema.NullOr(TimestampText)),
  closedAt: Schema.optional(Schema.NullOr(TimestampText)),
});

export type ConnectorResourceGithubPullRequestDetails =
  typeof ConnectorResourceGithubPullRequestDetailsSchema.Type;

export const ConnectorResourceGithubIssueDetailsSchema = Schema.TaggedStruct("github", {
  ...GithubDetailsBaseFields,
  kind: Schema.Literal("issue"),
  number: Schema.optional(DetailsNumber),
  stateReason: Schema.optional(Schema.NullOr(GithubIssueStateReason)),
  commentCount: Schema.optional(Schema.NullOr(DetailsCount)),
  labels: Schema.optional(Schema.Array(GithubPullRequestLabel).pipe(Schema.maxItems(50))),
  assignees: Schema.optional(Schema.Array(BoundedText).pipe(Schema.maxItems(50))),
  milestone: Schema.optional(Schema.NullOr(BoundedText)),
  createdAt: Schema.optional(Schema.NullOr(TimestampText)),
  updatedAt: Schema.optional(Schema.NullOr(TimestampText)),
  closedAt: Schema.optional(Schema.NullOr(TimestampText)),
});

export type ConnectorResourceGithubIssueDetails =
  typeof ConnectorResourceGithubIssueDetailsSchema.Type;

export const ConnectorResourceGithubFileDetailsSchema = Schema.TaggedStruct("github", {
  ...GithubDetailsBaseFields,
  kind: Schema.Literal("file"),
  path: Schema.optional(Schema.String.pipe(Schema.maxLength(1024))),
  ref: Schema.optional(BoundedText),
  sha: Schema.optional(Schema.NullOr(BoundedText)),
  size: Schema.optional(Schema.NullOr(DetailsCount)),
  language: Schema.optional(Schema.NullOr(BoundedText)),
  htmlUrl: Schema.optional(Schema.NullOr(Schema.String)),
  lastCommitAt: Schema.optional(Schema.NullOr(TimestampText)),
});

export type ConnectorResourceGithubFileDetails =
  typeof ConnectorResourceGithubFileDetailsSchema.Type;

export const ConnectorResourceGithubDetailsSchema = Schema.Union(
  ConnectorResourceGithubRepositoryDetailsSchema,
  ConnectorResourceGithubIssueDetailsSchema,
  ConnectorResourceGithubFileDetailsSchema,
  ConnectorResourceGithubWorkflowDetailsSchema,
  ConnectorResourceGithubRunDetailsSchema,
  ConnectorResourceGithubJobDetailsSchema,
  ConnectorResourceGithubPullRequestDetailsSchema,
);

export type ConnectorResourceGithubDetails = typeof ConnectorResourceGithubDetailsSchema.Type;

const LinearDetailsBaseFields = {
  version: DetailsVersion,
  identifier: Schema.optional(Schema.String),
};

export const ConnectorResourceLinearProjectDetailsSchema = Schema.TaggedStruct("linear", {
  ...LinearDetailsBaseFields,
  kind: Schema.Literal("project"),
  projectId: Schema.optional(Schema.String),
  progress: Schema.optional(Schema.NullOr(DetailsNumber)),
  lead: Schema.optional(Schema.NullOr(BoundedText)),
  startDate: Schema.optional(LinearDateOrNull),
  targetDate: Schema.optional(LinearDateOrNull),
  teams: Schema.optional(Schema.Array(BoundedText).pipe(Schema.maxItems(20))),
  issueCount: Schema.optional(Schema.NullOr(DetailsCount)),
});

export type ConnectorResourceLinearProjectDetails =
  typeof ConnectorResourceLinearProjectDetailsSchema.Type;

export const ConnectorResourceLinearCycleDetailsSchema = Schema.TaggedStruct("linear", {
  ...LinearDetailsBaseFields,
  kind: Schema.Literal("cycle"),
  cycleId: Schema.optional(Schema.String),
  number: Schema.optional(DetailsCount),
  startsAt: Schema.optional(LinearTimestampOrNull),
  endsAt: Schema.optional(LinearTimestampOrNull),
  completedAt: Schema.optional(LinearTimestampOrNull),
  progress: Schema.optional(Schema.NullOr(DetailsNumber)),
  team: Schema.optional(Schema.NullOr(BoundedText)),
  issueCounts: Schema.optional(
    Schema.NullOr(Schema.Struct({ total: DetailsCount, completed: DetailsCount })),
  ),
});

export type ConnectorResourceLinearCycleDetails =
  typeof ConnectorResourceLinearCycleDetailsSchema.Type;

export const ConnectorResourceLinearCommentDetailsSchema = Schema.TaggedStruct("linear", {
  ...LinearDetailsBaseFields,
  kind: Schema.Literal("comment"),
  commentId: Schema.optional(Schema.String),
  body: Schema.optional(ExcerptText),
  authorName: Schema.optional(BoundedText),
});

export type ConnectorResourceLinearCommentDetails =
  typeof ConnectorResourceLinearCommentDetailsSchema.Type;

export const ConnectorResourceLinearIssueDetailsSchema = Schema.TaggedStruct("linear", {
  ...LinearDetailsBaseFields,
  kind: Schema.optionalWith(Schema.Literal("issue"), { default: () => "issue" as const }),
  issueId: Schema.optional(Schema.String),
  teamId: Schema.optional(Schema.String),
  teamKey: Schema.optional(Schema.String),
  teamName: Schema.optional(Schema.NullOr(BoundedText)),
  stateType: Schema.optional(Schema.String),
  stateColor: Schema.optional(LinearStateColorSchema),
  priority: Schema.optional(Schema.Number),
  priorityLabel: Schema.optional(Schema.NullOr(BoundedText)),
  labels: Schema.optional(Schema.Array(Schema.String)),
  issueLabels: Schema.optional(Schema.Array(LinearReferenceLabel).pipe(Schema.maxItems(50))),
  assigneeName: Schema.optional(Schema.String),
  assigneeId: Schema.optional(Schema.NullOr(Schema.String)),
  projectId: Schema.optional(Schema.NullOr(Schema.String)),
  projectName: Schema.optional(Schema.NullOr(BoundedText)),
  projectUrl: Schema.optional(Schema.NullOr(Schema.String)),
  cycle: Schema.optional(Schema.NullOr(LinearReferenceCycle)),
  estimate: Schema.optional(Schema.NullOr(DetailsNumber)),
  dueDate: Schema.optional(LinearDateOrNull),
  parentIdentifier: Schema.optional(Schema.NullOr(BoundedText)),
  previousIdentifiers: Schema.optional(Schema.Array(BoundedText).pipe(Schema.maxItems(20))),
  archivedAt: Schema.optional(LinearTimestampOrNull),
  trashed: Schema.optional(Schema.NullOr(Schema.Boolean)),
  createdAt: Schema.optional(LinearTimestampOrNull),
  updatedAt: Schema.optional(LinearTimestampOrNull),
  commentId: Schema.optional(Schema.String),
});

export type ConnectorResourceLinearIssueDetails =
  typeof ConnectorResourceLinearIssueDetailsSchema.Type;

export const ConnectorResourceLinearDetailsSchema = Schema.Union(
  ConnectorResourceLinearProjectDetailsSchema,
  ConnectorResourceLinearCycleDetailsSchema,
  ConnectorResourceLinearCommentDetailsSchema,
  ConnectorResourceLinearIssueDetailsSchema,
);

export type ConnectorResourceLinearDetails = typeof ConnectorResourceLinearDetailsSchema.Type;

export const ConnectorResourceGranolaDetailsSchema = Schema.TaggedStruct("granola", {
  version: DetailsVersion,
  ...GranolaMeetingFields,
  folderIds: Schema.Array(Schema.String),
});

export type ConnectorResourceGranolaDetails = typeof ConnectorResourceGranolaDetailsSchema.Type;

const WebDetailsText = Schema.String.pipe(Schema.maxLength(512));

const WebDetailsUrl = Schema.String.pipe(Schema.maxLength(LINK_URL_MAX_LENGTH));

export const ConnectorResourceWebDetailsSchema = Schema.TaggedStruct("web", {
  version: DetailsVersion,
  webPageId: BoundedText,
  host: BoundedText,
  crawlStatus: WebCrawlStatusSchema,
  siteName: Schema.optional(Schema.NullOr(WebDetailsText)),
  ogType: Schema.optional(Schema.NullOr(WebDetailsText)),
  lang: Schema.optional(Schema.NullOr(Schema.String.pipe(Schema.maxLength(64)))),
  contentType: Schema.optional(Schema.NullOr(BoundedText)),
  canonicalUrl: Schema.optional(Schema.NullOr(WebDetailsUrl)),
  finalUrl: Schema.optional(Schema.NullOr(WebDetailsUrl)),
  publishedAt: Schema.optional(Schema.NullOr(TimestampText)),
  image: Schema.optional(Schema.NullOr(WebReferenceImage)),
  favicon: Schema.optional(Schema.NullOr(WebReferenceFavicon)),
  failure: Schema.optional(Schema.NullOr(WebPageFailureSchema)),
  fetchedAt: Schema.optional(Schema.NullOr(TimestampText)),
});

export type ConnectorResourceWebDetails = typeof ConnectorResourceWebDetailsSchema.Type;

const ReintersectDetailsId = Schema.optional(BoundedText);

export const ReintersectReferenceKindSchema = Schema.Literal(
  "post",
  "message",
  "decision",
  "agent",
  "call",
  "story",
  "person",
  "circle",
);

export type ReintersectReferenceKind = typeof ReintersectReferenceKindSchema.Type;

export const ConnectorResourceReintersectDetailsSchema = Schema.TaggedStruct("reintersect", {
  version: DetailsVersion,
  kind: ReintersectReferenceKindSchema,
  postId: ReintersectDetailsId,
  messageId: ReintersectDetailsId,
  decisionId: ReintersectDetailsId,
  conversationId: ReintersectDetailsId,
  callId: ReintersectDetailsId,
  storyId: ReintersectDetailsId,
  memberId: ReintersectDetailsId,
  circleSlug: ReintersectDetailsId,
  circleId: ReintersectDetailsId,
});

export type ConnectorResourceReintersectDetails =
  typeof ConnectorResourceReintersectDetailsSchema.Type;

export const ConnectorResourceIntegrationDetailsSchema = Schema.TaggedStruct("integration", {
  version: DetailsVersion,
  access: Schema.optional(IntegrationReferenceAccessSchema),
  ...IntegrationReferencePresentationFields,
});

export type ConnectorResourceIntegrationDetails =
  typeof ConnectorResourceIntegrationDetailsSchema.Type;

export const ConnectorResourceDetailsSchema = Schema.Union(
  ConnectorResourceGithubDetailsSchema,
  ConnectorResourceLinearDetailsSchema,
  ConnectorResourceGranolaDetailsSchema,
  ConnectorResourceWebDetailsSchema,
  ConnectorResourceReintersectDetailsSchema,
  ConnectorResourceIntegrationDetailsSchema,
);

export type ConnectorResourceDetails = typeof ConnectorResourceDetailsSchema.Type;

const GRANOLA_MEETING_DAY = /^granola:meeting:[^:]+:(\d{4}-\d{2}-\d{2})$/u;

const granolaLabel = (externalRef: string) =>
  Option.match(Option.fromNullable(GRANOLA_MEETING_DAY.exec(externalRef)), {
    onNone: () => "Meeting notes",
    onSome: (match) => `Meeting on ${match[1]}`,
  });

export const REINTERSECT_REFERENCE_LABELS = {
  post: "Conversation",
  message: "Message",
  decision: "Decision",
  agent: "Agent chat",
  call: "Call",
  story: "Story",
  person: "Person",
  circle: "Circle",
} as const satisfies Record<ReintersectReferenceKind, string>;

const reintersectRefDetails = (externalRef: string) =>
  Option.firstSomeOf([
    Option.map(parseReintersectPostRef(externalRef), (postId) =>
      ConnectorResourceReintersectDetailsSchema.make({ kind: "post", postId }),
    ),
    Option.map(parseReintersectMessageRef(externalRef), (messageId) =>
      ConnectorResourceReintersectDetailsSchema.make({ kind: "message", messageId }),
    ),
    Option.map(parseReintersectDecisionRef(externalRef), (decisionId) =>
      ConnectorResourceReintersectDetailsSchema.make({ kind: "decision", decisionId }),
    ),
    Option.map(parseReintersectAgentRef(externalRef), (conversationId) =>
      ConnectorResourceReintersectDetailsSchema.make({ kind: "agent", conversationId }),
    ),
    Option.map(parseReintersectCallRef(externalRef), (callId) =>
      ConnectorResourceReintersectDetailsSchema.make({ kind: "call", callId }),
    ),
    Option.map(parseReintersectStoryRef(externalRef), (storyId) =>
      ConnectorResourceReintersectDetailsSchema.make({ kind: "story", storyId }),
    ),
    Option.map(parseReintersectPersonRef(externalRef), (memberId) =>
      ConnectorResourceReintersectDetailsSchema.make({ kind: "person", memberId }),
    ),
    Option.map(parseReintersectCircleRef(externalRef), (circleSlug) =>
      ConnectorResourceReintersectDetailsSchema.make({ kind: "circle", circleSlug }),
    ),
  ]);

const granolaRef = (externalRef: string) =>
  Option.firstSomeOf([
    parseGranolaNoteRef(externalRef),
    parseGranolaDocumentRef(externalRef),
    parseGranolaShareRef(externalRef),
  ]);

export const connectorResourceLabel = (externalRef: string) =>
  Option.getOrElse(
    Option.firstSomeOf([
      Option.map(
        parseGithubPullRequestRef(externalRef),
        ({ number, repositoryFullName }) => `Pull request ${repositoryFullName}#${number}`,
      ),
      Option.map(
        parseGithubIssueRef(externalRef),
        ({ number, repositoryFullName }) => `Issue ${repositoryFullName}#${number}`,
      ),
      Option.map(
        parseGithubFileRef(externalRef),
        ({ path, repositoryFullName }) => `File ${path} in ${repositoryFullName}`,
      ),
      Option.map(
        parseGithubRepositoryRef(externalRef),
        (repositoryFullName) => `Repository ${repositoryFullName}`,
      ),
      Option.map(
        parseGithubWorkflowRef(externalRef),
        ({ repositoryFullName, workflowId }) => `Workflow ${workflowId} in ${repositoryFullName}`,
      ),
      Option.map(
        parseGithubRunRef(externalRef),
        ({ attempt, repositoryFullName, runId }) =>
          `Run ${runId}${attempt === undefined ? "" : ` attempt ${attempt}`} in ${repositoryFullName}`,
      ),
      Option.map(
        parseGithubJobRef(externalRef),
        ({ jobId, repositoryFullName }) => `Job ${jobId} in ${repositoryFullName}`,
      ),
      Option.map(parseLinearIssueRef(externalRef), (identifier) => `Linear issue ${identifier}`),
      Option.map(parseLinearProjectRef(externalRef), (id) => `Linear project ${id}`),
      Option.map(parseLinearCycleRef(externalRef), (id) => `Linear cycle ${id}`),
      Option.map(
        parseLinearCommentRef(externalRef),
        ({ identifier }) => `Comment on ${identifier}`,
      ),
      Option.map(granolaRef(externalRef), () => granolaLabel(externalRef)),
      Option.map(parseWebRef(externalRef), linkHostname),
      Option.map(
        reintersectRefDetails(externalRef),
        ({ kind }) => REINTERSECT_REFERENCE_LABELS[kind],
      ),
      Option.map(
        parseIntegrationRef(externalRef),
        ({ externalId, kind }) => `${kind} ${externalId}`,
      ),
    ]),
    () => "Connector item",
  );

const githubRefDetails = (externalRef: string) => {
  const candidates: ReadonlyArray<Option.Option<ConnectorResourceGithubDetails>> = [
    Option.map(parseGithubPullRequestRef(externalRef), (reference) =>
      ConnectorResourceGithubPullRequestDetailsSchema.make(reference),
    ),
    Option.map(parseGithubIssueRef(externalRef), (reference) =>
      ConnectorResourceGithubIssueDetailsSchema.make({ kind: "issue", ...reference }),
    ),
    Option.map(parseGithubFileRef(externalRef), (reference) =>
      ConnectorResourceGithubFileDetailsSchema.make({ kind: "file", ...reference }),
    ),
    Option.map(parseGithubRepositoryRef(externalRef), (repositoryFullName) =>
      ConnectorResourceGithubRepositoryDetailsSchema.make({
        kind: "repository",
        repositoryFullName,
      }),
    ),
    Option.map(parseGithubWorkflowRef(externalRef), (reference) =>
      ConnectorResourceGithubWorkflowDetailsSchema.make({ kind: "workflow", ...reference }),
    ),
    Option.map(parseGithubRunRef(externalRef), (reference) =>
      ConnectorResourceGithubRunDetailsSchema.make({ kind: "run", ...reference }),
    ),
    Option.map(parseGithubJobRef(externalRef), (reference) =>
      ConnectorResourceGithubJobDetailsSchema.make({ kind: "job", ...reference }),
    ),
  ];

  return Option.getOrElse(Option.firstSomeOf(candidates), () =>
    ConnectorResourceGithubPullRequestDetailsSchema.make({}),
  );
};

const linearRefDetails = (externalRef: string) => {
  const candidates: ReadonlyArray<Option.Option<ConnectorResourceLinearDetails>> = [
    Option.map(parseLinearIssueRef(externalRef), (identifier) =>
      ConnectorResourceLinearIssueDetailsSchema.make({ identifier }),
    ),
    Option.map(parseLinearProjectRef(externalRef), (identifier) =>
      ConnectorResourceLinearProjectDetailsSchema.make({ kind: "project", identifier }),
    ),
    Option.map(parseLinearCycleRef(externalRef), (identifier) =>
      ConnectorResourceLinearCycleDetailsSchema.make({ kind: "cycle", identifier }),
    ),
    Option.map(parseLinearCommentRef(externalRef), ({ commentId, identifier }) =>
      ConnectorResourceLinearCommentDetailsSchema.make({
        kind: "comment",
        identifier,
        commentId,
      }),
    ),
  ];

  return Option.getOrElse(Option.firstSomeOf(candidates), () =>
    ConnectorResourceLinearIssueDetailsSchema.make({}),
  );
};

export const connectorResourceRefDetails = ({
  externalRef,
  provider,
  url,
}: ConnectorResourceLink): ConnectorResourceDetails =>
  Match.value(provider).pipe(
    Match.when("Github", () => githubRefDetails(externalRef)),
    Match.when("Linear", () => linearRefDetails(externalRef)),
    Match.when("Granola", () =>
      ConnectorResourceGranolaDetailsSchema.make({
        folderIds: [],
        ...Option.match(parseGranolaNoteRef(externalRef), {
          onNone: () => ({}),
          onSome: (noteId) => ({ noteId }),
        }),
      }),
    ),
    Match.when("Web", () =>
      ConnectorResourceWebDetailsSchema.make({
        webPageId: "",
        host: linkHostname(Option.getOrElse(parseWebRef(externalRef), () => url)),
        crawlStatus: "pending",
      }),
    ),
    Match.when("Reintersect", () =>
      Option.getOrElse(reintersectRefDetails(externalRef), () =>
        ConnectorResourceReintersectDetailsSchema.make({ kind: "post" }),
      ),
    ),
    Match.when("Integration", () => ConnectorResourceIntegrationDetailsSchema.make({})),
    Match.exhaustive,
  );

export interface ConnectorResourceSnapshot {
  readonly url: string;
  readonly title: string;
  readonly description: string;
  readonly state: string | null;
  readonly authorLogin: string | null;
  readonly authorName: string | null;
  readonly authorAvatarUrl: string | null;
  readonly externalCreatedAt: Date | null;
  readonly externalUpdatedAt: Date | null;
  readonly details: ConnectorResourceDetails;
}
