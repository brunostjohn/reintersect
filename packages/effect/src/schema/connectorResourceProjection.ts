import type {
  ConnectorResourceDetails,
  ConnectorResourceGithubDetails,
  ConnectorResourceGithubJobDetails,
  ConnectorResourceGithubRunDetails,
  ConnectorResourceGranolaDetails,
  ConnectorResourceLinearDetails,
  ConnectorResourceReintersectDetails,
  ConnectorResourceSnapshot,
  ConnectorResourceWebDetails,
} from "./connectorResources";
import type { ConnectorResourceProviderValue } from "./integrations";
import { Match, Option, Schema } from "effect";
import { GithubIssueState } from "#schema/externalReferences/github";
import {
  integrationCandidate,
  integrationSnapshot,
  integrationState,
} from "#schema/externalReferences/integrationProjection";
import { LinearReferenceColor, LinearStatusType } from "#schema/externalReferences/linear";
import {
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
import {
  CONNECTOR_RESOURCE_DETAILS_VERSION,
  ConnectorResourceDetailsSchema,
  ConnectorResourceGithubFileDetailsSchema,
  ConnectorResourceGithubIssueDetailsSchema,
  ConnectorResourceGithubJobDetailsSchema,
  ConnectorResourceGithubPullRequestDetailsSchema,
  ConnectorResourceGithubRepositoryDetailsSchema,
  ConnectorResourceGithubRunDetailsSchema,
  ConnectorResourceGithubWorkflowDetailsSchema,
  ConnectorResourceGranolaDetailsSchema,
  ConnectorResourceLinearCycleDetailsSchema,
  ConnectorResourceLinearIssueDetailsSchema,
  ConnectorResourceLinearProjectDetailsSchema,
  ConnectorResourceReintersectDetailsSchema,
  ConnectorResourceWebDetailsSchema,
  REINTERSECT_REFERENCE_LABELS,
} from "./connectorResources";
import { ExternalReferenceDetails } from "./externalReferences";
import { withoutTypographicDashes } from "./singleLineText";

export interface ConnectorResourceRecord {
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly url: string;
  readonly title: string;
  readonly description: string;
  readonly state: string | null;
  readonly authorLogin: string | null;
  readonly authorName: string | null;
  readonly authorAvatarUrl: string | null;
  readonly externalCreatedAt: Date | null;
  readonly externalUpdatedAt: Date | null;
  readonly details: unknown;
  readonly syncedAt: Date | null;
}

const field = <Key extends string, Value>(key: Key, value: Value | undefined) =>
  (value === undefined ? {} : { [key]: value }) as { readonly [P in Key]?: Value };

const textOrNull = (value: string) => (value.length === 0 ? null : value);

const dateOrNull = (value: string | null | undefined) => {
  if (value === null || value === undefined) return null;

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const isoOrNull = (value: Date | null) => (value === null ? null : value.toISOString());

const repoParts = (repositoryFullName: string) => {
  const [owner, repo, ...rest] = repositoryFullName.split("/");

  return owner === undefined || repo === undefined || rest.length > 0
    ? Option.none<{ readonly owner: string; readonly repo: string }>()
    : Option.some({ owner, repo });
};

const githubLocation = <Reference extends { readonly repositoryFullName: string }>(
  reference: Option.Option<Reference>,
) =>
  Option.flatMap(reference, (value) =>
    Option.map(repoParts(value.repositoryFullName), (parts) => ({ ...value, ...parts })),
  );

const repositoryIdentity = (externalRef: string) =>
  Option.map(parseGithubRepositoryRef(externalRef), (repositoryFullName) => ({
    repositoryFullName,
    identifier: repositoryFullName,
  }));

const pullRequestIdentity = (externalRef: string) =>
  Option.map(parseGithubPullRequestRef(externalRef), ({ number, repositoryFullName }) => ({
    repositoryFullName,
    number,
    identifier: `${repositoryFullName}#${number}`,
  }));

const issueIdentity = (externalRef: string) =>
  Option.map(parseGithubIssueRef(externalRef), ({ number, repositoryFullName }) => ({
    repositoryFullName,
    number,
    identifier: `${repositoryFullName}#${number}`,
  }));

const fileIdentity = (externalRef: string) =>
  Option.map(parseGithubFileRef(externalRef), ({ path, ref, repositoryFullName }) => ({
    repositoryFullName,
    ref,
    path,
    identifier: `${repositoryFullName}:${path}`,
  }));

const workflowIdentity = (externalRef: string) =>
  Option.map(parseGithubWorkflowRef(externalRef), ({ repositoryFullName, workflowId }) => ({
    repositoryFullName,
    workflowId,
    identifier: `${repositoryFullName}/actions/workflows/${workflowId}`,
  }));

const runIdentity = (externalRef: string) =>
  Option.map(parseGithubRunRef(externalRef), ({ attempt, repositoryFullName, runId }) => ({
    repositoryFullName,
    runId,
    identifier: `${repositoryFullName}/actions/runs/${runId}${
      attempt === undefined ? "" : `/attempts/${attempt}`
    }`,
  }));

const jobIdentity = (externalRef: string) =>
  Option.map(parseGithubJobRef(externalRef), ({ jobId, repositoryFullName, runId }) => ({
    repositoryFullName,
    runId,
    jobId,
    identifier: `${repositoryFullName}/actions/runs/${runId}/job/${jobId}`,
  }));

const granolaIdentity = (externalRef: string) =>
  Option.firstSomeOf([
    parseGranolaNoteRef(externalRef),
    parseGranolaDocumentRef(externalRef),
    parseGranolaShareRef(externalRef),
  ]);

const display = (record: ConnectorResourceRecord, identifier: string) => ({
  identifier,
  url: record.url,
  title: withoutTypographicDashes(record.title),
  description: textOrNull(record.description),
});

const decodeStatusType = Schema.decodeUnknownOption(LinearStatusType);

const decodeColor = Schema.decodeUnknownOption(LinearReferenceColor);

const decodePriority = Schema.decodeUnknownOption(Schema.Literal(0, 1, 2, 3, 4));

const decodePullRequestState = Schema.decodeUnknownOption(
  Schema.Literal("open", "closed", "merged"),
);

const decodeIssueState = Schema.decodeUnknownOption(GithubIssueState);

const issueState = (record: ConnectorResourceRecord) =>
  Option.getOrElse(decodeIssueState(record.state), () => "open" as const);

const pullRequestState = (
  record: ConnectorResourceRecord,
  details: { readonly merged?: boolean },
) =>
  Option.getOrElse(decodePullRequestState(record.state), () =>
    details.merged === true ? ("merged" as const) : ("open" as const),
  );

const checkFields = (
  details: ConnectorResourceGithubJobDetails | ConnectorResourceGithubRunDetails,
) => ({
  workflowName: details.workflowName ?? null,
  status: details.status ?? null,
  conclusion: details.conclusion ?? null,
  startedAt: details.startedAt ?? null,
  completedAt: details.completedAt ?? null,
  durationMs: details.durationMs ?? null,
  ...field("attempt", details.attempt),
  ...field("headCommitMessage", details.headCommitMessage),
});

const githubCandidate = (
  record: ConnectorResourceRecord,
  details: ConnectorResourceGithubDetails,
) =>
  Match.value(details).pipe(
    Match.discriminatorsExhaustive("kind")({
      repository: (repository) =>
        Option.map(
          githubLocation(repositoryIdentity(record.externalRef)),
          ({ identifier, owner, repo }) => ({
            provider: "github",
            kind: "repository",
            owner,
            repo,
            ...display(record, identifier),
            private: repository.private ?? false,
            archived: repository.archived ?? false,
            defaultBranch: repository.defaultBranch ?? null,
            language: repository.language ?? null,
            readmeExcerpt: repository.readmeExcerpt ?? null,
            openPrCount: repository.openPrCount ?? null,
            pushedAt: repository.pushedAt ?? null,
            updatedAt:
              repository.updatedAt ??
              isoOrNull(record.externalUpdatedAt) ??
              new Date(0).toISOString(),
            ...field("topics", repository.topics),
            ...field("stargazers", repository.stargazers),
            ...field("visibility", repository.visibility),
            ...field("htmlUrl", repository.htmlUrl),
            ...field("ownerAvatarUrl", record.authorAvatarUrl ?? undefined),
          }),
        ),
      pull_request: (pullRequest) =>
        Option.map(
          githubLocation(pullRequestIdentity(record.externalRef)),
          ({ identifier, number, owner, repo }) => ({
            provider: "github",
            kind: "pull_request",
            owner,
            repo,
            ...display(record, identifier),
            number,
            state: pullRequestState(record, pullRequest),
            draft: pullRequest.draft ?? null,
            author: record.authorLogin,
            baseBranch: pullRequest.baseRef ?? null,
            headBranch: pullRequest.headRef ?? null,
            additions: pullRequest.additions ?? 0,
            deletions: pullRequest.deletions ?? 0,
            changedFiles: pullRequest.changedFiles ?? 0,
            checks: pullRequest.checks ?? null,
            updatedAt: pullRequest.updatedAt ?? isoOrNull(record.externalUpdatedAt),
            ...field("createdAt", pullRequest.createdAt),
            ...field("mergedAt", pullRequest.mergedAt),
            ...field("closedAt", pullRequest.closedAt),
            ...field("labels", pullRequest.labels),
            ...field("requestedReviewers", pullRequest.requestedReviewers),
            ...field("reviewDecision", pullRequest.reviewDecision),
            ...field("reviewers", pullRequest.reviewers),
            ...field("mergeableState", pullRequest.mergeableState),
            ...field("milestone", pullRequest.milestone),
            ...field("headSha", pullRequest.headSha),
            ...field("commentCount", pullRequest.commentCount),
            ...field("authorAvatarUrl", record.authorAvatarUrl ?? undefined),
          }),
        ),
      issue: (issue) =>
        Option.map(
          githubLocation(issueIdentity(record.externalRef)),
          ({ identifier, number, owner, repo }) => ({
            provider: "github",
            kind: "issue",
            owner,
            repo,
            ...display(record, identifier),
            number,
            state: issueState(record),
            stateReason: issue.stateReason ?? null,
            author: record.authorLogin,
            createdAt: issue.createdAt ?? isoOrNull(record.externalCreatedAt),
            updatedAt: issue.updatedAt ?? isoOrNull(record.externalUpdatedAt),
            closedAt: issue.closedAt ?? null,
            commentCount: issue.commentCount ?? null,
            ...field("labels", issue.labels),
            ...field("assignees", issue.assignees),
            ...field("milestone", issue.milestone),
            ...field("authorAvatarUrl", record.authorAvatarUrl ?? undefined),
          }),
        ),
      file: (file) =>
        Option.map(
          githubLocation(fileIdentity(record.externalRef)),
          ({ identifier, owner, path, ref, repo }) => ({
            provider: "github",
            kind: "file",
            owner,
            repo,
            ...display(record, identifier),
            path,
            ref,
            sha: file.sha ?? null,
            size: file.size ?? null,
            language: file.language ?? null,
            htmlUrl: file.htmlUrl ?? null,
            ...field("lastCommitAt", file.lastCommitAt),
          }),
        ),
      workflow: (workflow) =>
        Option.map(
          githubLocation(workflowIdentity(record.externalRef)),
          ({ identifier, owner, repo }) => ({
            provider: "github",
            kind: "workflow",
            owner,
            repo,
            ...display(record, identifier),
            state: record.state,
            path: workflow.path ?? null,
          }),
        ),
      run: (run) =>
        Option.map(
          githubLocation(runIdentity(record.externalRef)),
          ({ identifier, owner, repo, runId }) => ({
            provider: "github",
            kind: "run",
            owner,
            repo,
            ...display(record, identifier),
            ...checkFields(run),
            runId,
            runNumber: run.runNumber ?? 0,
            event: run.event ?? null,
            actor: run.actor ?? record.authorLogin,
            ...field("actorAvatarUrl", record.authorAvatarUrl ?? undefined),
            headBranch: run.headBranch ?? null,
            headSha: run.headSha ?? null,
            pullRequest: run.pullRequest ?? null,
            jobs: run.jobs ?? [],
            totalJobs: run.totalJobs ?? null,
            jobsUnavailable: run.jobsUnavailable ?? false,
            updatedAt: run.updatedAt ?? null,
          }),
        ),
      job: (job) =>
        Option.map(
          githubLocation(jobIdentity(record.externalRef)),
          ({ identifier, jobId, owner, repo, runId }) => ({
            provider: "github",
            kind: "job",
            owner,
            repo,
            ...display(record, identifier),
            ...checkFields(job),
            runId,
            jobId,
            runNumber: job.runNumber ?? null,
            failedStep: job.failedStep ?? null,
            steps: job.steps ?? null,
          }),
        ),
    }),
  );

const linearCandidate = (
  record: ConnectorResourceRecord,
  details: ConnectorResourceLinearDetails,
) =>
  Match.value(details).pipe(
    Match.discriminatorsExhaustive("kind")({
      issue: (issue) =>
        Option.map(
          Option.orElse(parseLinearIssueRef(record.externalRef), () =>
            Option.fromNullable(issue.identifier),
          ),
          (identifier) => ({
            provider: "linear",
            ...display(record, identifier),
            status: record.state,
            assignee: issue.assigneeName ?? null,
            priority: issue.priorityLabel ?? null,
            project: issue.projectName ?? null,
            statusType: Option.getOrNull(decodeStatusType(issue.stateType)),
            statusColor: Option.getOrNull(decodeColor(issue.stateColor)),
            priorityValue: Option.getOrNull(decodePriority(issue.priority)),
            teamName: issue.teamName ?? null,
            updatedAt: issue.updatedAt ?? null,
            ...field("createdAt", issue.createdAt),
            ...field("archivedAt", issue.archivedAt),
            ...field("trashed", issue.trashed),
            ...field("estimate", issue.estimate),
            ...field("dueDate", issue.dueDate),
            ...field("parentIdentifier", issue.parentIdentifier),
            ...field("previousIdentifiers", issue.previousIdentifiers),
            ...field("projectId", issue.projectId),
            ...field("projectUrl", issue.projectUrl),
            ...field("cycle", issue.cycle),
            ...field("labels", issue.issueLabels),
            ...field("assigneeId", issue.assigneeId),
            ...field("creatorName", record.authorName ?? undefined),
            ...field("creatorAvatarUrl", record.authorAvatarUrl ?? undefined),
          }),
        ),
      project: (project) =>
        Option.map(
          Option.orElse(Option.fromNullable(project.projectId), () =>
            parseLinearProjectRef(record.externalRef),
          ),
          (id) => ({
            provider: "linear",
            kind: "project",
            id,
            name: record.title,
            url: record.url,
            description: textOrNull(record.description),
            state: record.state,
            progress: project.progress ?? null,
            lead: project.lead ?? record.authorName,
            startDate: project.startDate ?? null,
            targetDate: project.targetDate ?? null,
            teams: project.teams ?? [],
            issueCount: project.issueCount ?? null,
            ...field("leadAvatarUrl", record.authorAvatarUrl ?? undefined),
          }),
        ),
      cycle: (cycle) =>
        Option.map(
          Option.orElse(Option.fromNullable(cycle.cycleId), () =>
            parseLinearCycleRef(record.externalRef),
          ),
          (id) => ({
            provider: "linear",
            kind: "cycle",
            id,
            name: textOrNull(record.title),
            number: cycle.number ?? 0,
            url: textOrNull(record.url),
            startsAt: cycle.startsAt ?? null,
            endsAt: cycle.endsAt ?? null,
            progress: cycle.progress ?? null,
            team: cycle.team ?? null,
            issueCounts: cycle.issueCounts ?? null,
          }),
        ),
      comment: () => Option.none<unknown>(),
    }),
  );

const granolaCandidate = (
  record: ConnectorResourceRecord,
  details: ConnectorResourceGranolaDetails,
) =>
  Option.map(
    Option.orElse(granolaIdentity(record.externalRef), () => Option.fromNullable(details.noteId)),
    (identifier) => ({
      provider: "granola",
      ...display(record, identifier),
      folderIds: details.folderIds,
      ...field("noteId", details.noteId),
      ...field("documentId", details.documentId),
      ...field("folderNames", details.folderNames),
      ...field("attendees", details.attendees),
      ...field("calendarTitle", details.calendarTitle),
      ...field("startedAt", details.startedAt),
      ...field("durationMinutes", details.durationMinutes),
      ...field("transcriptAvailable", details.transcriptAvailable),
      ...field("ownerName", record.authorName ?? undefined),
    }),
  );

const webCandidate = (record: ConnectorResourceRecord, details: ConnectorResourceWebDetails) =>
  Option.map(parseWebRef(record.externalRef), (identifier) => ({
    provider: "web",
    kind: "page",
    ...display(record, identifier),
    webPageId: details.webPageId,
    host: details.host,
    siteName: details.siteName ?? null,
    ogType: details.ogType ?? null,
    publishedAt: details.publishedAt ?? isoOrNull(record.externalCreatedAt),
    author: record.authorName,
    lang: details.lang ?? null,
    contentType: details.contentType ?? null,
    canonicalUrl: details.canonicalUrl ?? null,
    finalUrl: details.finalUrl ?? null,
    image: details.image ?? null,
    favicon: details.favicon ?? null,
    crawlStatus: details.crawlStatus,
    failure: details.failure ?? null,
    fetchedAt: details.fetchedAt ?? null,
  }));

const reintersectIdentity = (externalRef: string, details: ConnectorResourceReintersectDetails) =>
  Match.value(details.kind).pipe(
    Match.when("post", () =>
      Option.orElse(parseReintersectPostRef(externalRef), () =>
        Option.fromNullable(details.postId),
      ),
    ),
    Match.when("decision", () =>
      Option.orElse(parseReintersectDecisionRef(externalRef), () =>
        Option.fromNullable(details.decisionId),
      ),
    ),
    Match.when("agent", () =>
      Option.orElse(parseReintersectAgentRef(externalRef), () =>
        Option.fromNullable(details.conversationId),
      ),
    ),
    Match.when("call", () =>
      Option.orElse(parseReintersectCallRef(externalRef), () =>
        Option.fromNullable(details.callId),
      ),
    ),
    Match.when("message", () =>
      Option.orElse(parseReintersectMessageRef(externalRef), () =>
        Option.fromNullable(details.messageId),
      ),
    ),
    Match.when("story", () =>
      Option.orElse(parseReintersectStoryRef(externalRef), () =>
        Option.fromNullable(details.storyId),
      ),
    ),
    Match.when("person", () =>
      Option.orElse(parseReintersectPersonRef(externalRef), () =>
        Option.fromNullable(details.memberId),
      ),
    ),
    Match.when("circle", () =>
      Option.orElse(parseReintersectCircleRef(externalRef), () =>
        Option.fromNullable(details.circleSlug),
      ),
    ),
    Match.exhaustive,
  );

const reintersectCandidate = (
  record: ConnectorResourceRecord,
  details: ConnectorResourceReintersectDetails,
) =>
  Option.map(reintersectIdentity(record.externalRef, details), (identifier) => ({
    provider: "reintersect",
    kind: details.kind,
    access: "restricted",
    identifier,
    url: record.url,
    title: REINTERSECT_REFERENCE_LABELS[details.kind],
    description: null,
  }));

const referenceCandidate = (record: ConnectorResourceRecord, details: ConnectorResourceDetails) =>
  Match.value(details).pipe(
    Match.tag("github", (github) => githubCandidate(record, github)),
    Match.tag("linear", (linear) => linearCandidate(record, linear)),
    Match.tag("granola", (granola) => granolaCandidate(record, granola)),
    Match.tag("web", (web) => webCandidate(record, web)),
    Match.tag("reintersect", (reintersect) => reintersectCandidate(record, reintersect)),
    Match.tag("integration", (integration) => integrationCandidate(record, integration)),
    Match.exhaustive,
  );

const decodeReferenceDetails = Schema.decodeUnknownOption(ExternalReferenceDetails);

export const connectorResourceDetailsOf = (details: unknown) =>
  Schema.decodeUnknownOption(ConnectorResourceDetailsSchema)(details);

export const referenceDetailsOfRecord = (
  record: ConnectorResourceRecord,
): Option.Option<ExternalReferenceDetails> =>
  record.syncedAt === null
    ? Option.none()
    : Option.flatMap(connectorResourceDetailsOf(record.details), (details) =>
        Option.flatMap(referenceCandidate(record, details), decodeReferenceDetails),
      );

const githubAuthorColumns = (
  details: Extract<ExternalReferenceDetails, { provider: "github" }>,
) => {
  if (details.kind === "repository")
    return { authorLogin: details.owner, authorAvatarUrl: details.ownerAvatarUrl ?? null };
  if (details.kind === "pull_request" || details.kind === "issue")
    return { authorLogin: details.author, authorAvatarUrl: details.authorAvatarUrl ?? null };
  if (details.kind === "run")
    return { authorLogin: details.actor, authorAvatarUrl: details.actorAvatarUrl ?? null };

  return { authorLogin: null, authorAvatarUrl: null };
};

const githubSnapshot = (details: Extract<ExternalReferenceDetails, { provider: "github" }>) => {
  const repositoryFullName = `${details.owner}/${details.repo}`;
  const base = {
    url: details.url,
    title: withoutTypographicDashes(details.title),
    description: details.description ?? "",
    authorName: null,
    ...githubAuthorColumns(details),
    externalCreatedAt: null,
    externalUpdatedAt: null,
  };

  if (details.kind === "repository") {
    return {
      ...base,
      state: details.archived ? "archived" : "active",
      externalUpdatedAt: dateOrNull(details.updatedAt),
      details: ConnectorResourceGithubRepositoryDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "repository",
        repositoryFullName,
        private: details.private,
        archived: details.archived,
        defaultBranch: details.defaultBranch,
        language: details.language,
        readmeExcerpt: details.readmeExcerpt,
        openPrCount: details.openPrCount,
        pushedAt: details.pushedAt,
        updatedAt: details.updatedAt,
        ...field("topics", details.topics),
        ...field("stargazers", details.stargazers),
        ...field("visibility", details.visibility),
        ...field("htmlUrl", details.htmlUrl),
      }),
    };
  }

  if (details.kind === "pull_request") {
    return {
      ...base,
      state: details.state,
      externalCreatedAt: dateOrNull(details.createdAt),
      externalUpdatedAt: dateOrNull(details.updatedAt),
      details: ConnectorResourceGithubPullRequestDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "pull_request",
        repositoryFullName,
        number: details.number,
        merged: details.state === "merged",
        ...field("draft", details.draft ?? undefined),
        ...field("baseRef", details.baseBranch ?? undefined),
        ...field("headRef", details.headBranch ?? undefined),
        additions: details.additions,
        deletions: details.deletions,
        changedFiles: details.changedFiles,
        checks: details.checks,
        updatedAt: details.updatedAt,
        ...field("createdAt", details.createdAt),
        ...field("mergedAt", details.mergedAt),
        ...field("closedAt", details.closedAt),
        ...field("labels", details.labels),
        ...field("requestedReviewers", details.requestedReviewers),
        ...field("reviewDecision", details.reviewDecision),
        ...field("reviewers", details.reviewers),
        ...field("mergeableState", details.mergeableState),
        ...field("milestone", details.milestone),
        ...field("headSha", details.headSha),
        ...field("commentCount", details.commentCount),
      }),
    };
  }

  if (details.kind === "issue") {
    return {
      ...base,
      state: details.state,
      externalCreatedAt: dateOrNull(details.createdAt),
      externalUpdatedAt: dateOrNull(details.updatedAt),
      details: ConnectorResourceGithubIssueDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "issue",
        repositoryFullName,
        number: details.number,
        stateReason: details.stateReason,
        commentCount: details.commentCount,
        createdAt: details.createdAt,
        updatedAt: details.updatedAt,
        closedAt: details.closedAt,
        ...field("labels", details.labels),
        ...field("assignees", details.assignees),
        ...field("milestone", details.milestone),
      }),
    };
  }

  if (details.kind === "file") {
    return {
      ...base,
      state: null,
      externalUpdatedAt: dateOrNull(details.lastCommitAt),
      details: ConnectorResourceGithubFileDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "file",
        repositoryFullName,
        path: details.path,
        ref: details.ref,
        sha: details.sha,
        size: details.size,
        language: details.language,
        htmlUrl: details.htmlUrl,
        ...field("lastCommitAt", details.lastCommitAt),
      }),
    };
  }

  if (details.kind === "workflow") {
    return {
      ...base,
      state: details.state,
      details: ConnectorResourceGithubWorkflowDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "workflow",
        repositoryFullName,
        path: details.path,
      }),
    };
  }

  if (details.kind === "run") {
    return {
      ...base,
      state: details.conclusion ?? details.status,
      externalCreatedAt: dateOrNull(details.startedAt),
      externalUpdatedAt: dateOrNull(details.updatedAt ?? details.completedAt),
      details: ConnectorResourceGithubRunDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "run",
        repositoryFullName,
        runId: details.runId,
        runNumber: details.runNumber,
        workflowName: details.workflowName,
        status: details.status,
        conclusion: details.conclusion,
        event: details.event,
        actor: details.actor,
        headBranch: details.headBranch,
        headSha: details.headSha,
        startedAt: details.startedAt,
        completedAt: details.completedAt,
        durationMs: details.durationMs,
        pullRequest: details.pullRequest,
        jobs: details.jobs,
        totalJobs: details.totalJobs,
        jobsUnavailable: details.jobsUnavailable,
        updatedAt: details.updatedAt,
        ...field("attempt", details.attempt),
        ...field("headCommitMessage", details.headCommitMessage),
      }),
    };
  }

  return {
    ...base,
    state: details.conclusion ?? details.status,
    externalCreatedAt: dateOrNull(details.startedAt),
    externalUpdatedAt: dateOrNull(details.completedAt),
    details: ConnectorResourceGithubJobDetailsSchema.make({
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      kind: "job",
      repositoryFullName,
      runId: details.runId,
      jobId: details.jobId,
      workflowName: details.workflowName,
      runNumber: details.runNumber,
      status: details.status,
      conclusion: details.conclusion,
      startedAt: details.startedAt,
      completedAt: details.completedAt,
      durationMs: details.durationMs,
      failedStep: details.failedStep,
      steps: details.steps,
      ...field("attempt", details.attempt),
      ...field("headCommitMessage", details.headCommitMessage),
    }),
  };
};

const linearSnapshot = (details: Extract<ExternalReferenceDetails, { provider: "linear" }>) => {
  const base = {
    authorLogin: null,
    authorName: null,
    authorAvatarUrl: null,
    externalCreatedAt: null,
    externalUpdatedAt: null,
  };

  if (details.kind === "project") {
    return {
      ...base,
      url: details.url,
      title: withoutTypographicDashes(details.name),
      description: details.description ?? "",
      state: details.state,
      authorName: details.lead,
      authorAvatarUrl: details.leadAvatarUrl ?? null,
      details: ConnectorResourceLinearProjectDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "project",
        projectId: details.id,
        progress: details.progress,
        lead: details.lead,
        startDate: details.startDate,
        targetDate: details.targetDate,
        teams: details.teams,
        issueCount: details.issueCount,
      }),
    };
  }

  if (details.kind === "cycle") {
    return {
      ...base,
      url: details.url ?? "",
      title: withoutTypographicDashes(details.name ?? ""),
      description: "",
      state: null,
      externalCreatedAt: dateOrNull(details.startsAt),
      externalUpdatedAt: dateOrNull(details.endsAt),
      details: ConnectorResourceLinearCycleDetailsSchema.make({
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
        kind: "cycle",
        cycleId: details.id,
        number: details.number,
        startsAt: details.startsAt,
        endsAt: details.endsAt,
        progress: details.progress,
        team: details.team,
        issueCounts: details.issueCounts,
      }),
    };
  }

  return {
    ...base,
    url: details.url,
    title: withoutTypographicDashes(details.title),
    description: details.description ?? "",
    state: details.status,
    authorName: details.creatorName ?? null,
    authorAvatarUrl: details.creatorAvatarUrl ?? null,
    externalCreatedAt: dateOrNull(details.createdAt),
    externalUpdatedAt: dateOrNull(details.updatedAt),
    details: ConnectorResourceLinearIssueDetailsSchema.make({
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      kind: "issue",
      identifier: details.identifier,
      stateColor: details.statusColor ?? undefined,
      teamName: details.teamName,
      priorityLabel: details.priority,
      projectName: details.project,
      updatedAt: details.updatedAt,
      ...field("stateType", details.statusType ?? undefined),
      ...field("priority", details.priorityValue ?? undefined),
      ...field("assigneeName", details.assignee ?? undefined),
      ...field("createdAt", details.createdAt),
      ...field("archivedAt", details.archivedAt),
      ...field("trashed", details.trashed),
      ...field("estimate", details.estimate),
      ...field("dueDate", details.dueDate),
      ...field("parentIdentifier", details.parentIdentifier),
      ...field("previousIdentifiers", details.previousIdentifiers),
      ...field("projectId", details.projectId),
      ...field("projectUrl", details.projectUrl),
      ...field("cycle", details.cycle),
      ...field("issueLabels", details.labels),
      ...field("assigneeId", details.assigneeId),
    }),
  };
};

const granolaSnapshot = (details: Extract<ExternalReferenceDetails, { provider: "granola" }>) => ({
  url: details.url,
  title: details.title,
  description: details.description ?? "",
  state: null,
  authorLogin: null,
  authorName: details.ownerName ?? null,
  authorAvatarUrl: null,
  externalCreatedAt: dateOrNull(details.startedAt),
  externalUpdatedAt: null,
  details: ConnectorResourceGranolaDetailsSchema.make({
    version: CONNECTOR_RESOURCE_DETAILS_VERSION,
    folderIds: details.folderIds ?? [],
    ...field("noteId", details.noteId),
    ...field("documentId", details.documentId),
    ...field("folderNames", details.folderNames),
    ...field("attendees", details.attendees),
    ...field("calendarTitle", details.calendarTitle),
    ...field("startedAt", details.startedAt),
    ...field("durationMinutes", details.durationMinutes),
    ...field("transcriptAvailable", details.transcriptAvailable),
  }),
});

const webSnapshot = (details: Extract<ExternalReferenceDetails, { provider: "web" }>) => ({
  url: details.identifier,
  title: withoutTypographicDashes(textOrNull(details.title) ?? details.host),
  description: details.description ?? "",
  state: null,
  authorLogin: null,
  authorName: details.author,
  authorAvatarUrl: null,
  externalCreatedAt: dateOrNull(details.publishedAt),
  externalUpdatedAt: null,
  details: ConnectorResourceWebDetailsSchema.make({
    version: CONNECTOR_RESOURCE_DETAILS_VERSION,
    webPageId: details.webPageId,
    host: details.host,
    crawlStatus: details.crawlStatus,
    siteName: details.siteName,
    ogType: details.ogType,
    lang: details.lang,
    contentType: details.contentType,
    canonicalUrl: details.canonicalUrl,
    finalUrl: details.finalUrl,
    publishedAt: details.publishedAt,
    image: details.image,
    favicon: details.favicon,
    failure: details.failure,
    fetchedAt: details.fetchedAt,
  }),
});

type ReintersectDetails = Extract<ExternalReferenceDetails, { provider: "reintersect" }>;

const reintersectOwnId = ({ identifier, kind }: ReintersectDetails) =>
  Match.value(kind).pipe(
    Match.when("post", () => ({ postId: identifier })),
    Match.when("message", () => ({ messageId: identifier })),
    Match.when("decision", () => ({ decisionId: identifier })),
    Match.when("agent", () => ({ conversationId: identifier })),
    Match.when("call", () => ({ callId: identifier })),
    Match.when("story", () => ({ storyId: identifier })),
    Match.when("person", () => ({ memberId: identifier })),
    Match.when("circle", () => ({ circleSlug: identifier })),
    Match.exhaustive,
  );

const reintersectContextIds = (details: ReintersectDetails) =>
  Match.value(details).pipe(
    Match.when({ access: "restricted" }, () => ({})),
    Match.discriminatorsExhaustive("kind")({
      post: ({ circleId, decision }) => ({
        circleId,
        ...field("decisionId", decision?.decisionId),
      }),
      message: ({ circleId }) => ({ circleId }),
      decision: ({ circleId, postId }) => ({ circleId, postId }),
      agent: () => ({}),
      call: ({ circleId, postId }) => ({ circleId, postId }),
      story: () => ({}),
      person: () => ({}),
      circle: ({ circleId }) => ({ circleId }),
    }),
  );

const reintersectState = (details: ReintersectDetails) =>
  details.access === "full" && details.kind === "decision" ? details.status : null;

const reintersectSnapshot = (details: ReintersectDetails) => ({
  url: details.url,
  title: REINTERSECT_REFERENCE_LABELS[details.kind],
  description: "",
  state: reintersectState(details),
  authorLogin: null,
  authorName: null,
  authorAvatarUrl: null,
  externalCreatedAt: null,
  externalUpdatedAt: null,
  details: ConnectorResourceReintersectDetailsSchema.make({
    version: CONNECTOR_RESOURCE_DETAILS_VERSION,
    kind: details.kind,
    ...reintersectContextIds(details),
    ...reintersectOwnId(details),
  }),
});

export const snapshotOfReferenceDetails = (
  details: ExternalReferenceDetails,
): ConnectorResourceSnapshot =>
  Match.value(details).pipe(
    Match.discriminatorsExhaustive("provider")({
      github: githubSnapshot,
      linear: linearSnapshot,
      granola: granolaSnapshot,
      web: webSnapshot,
      reintersect: reintersectSnapshot,
      integration: integrationSnapshot,
    }),
  );

export type ConnectorResourceTone = "neutral" | "info" | "success" | "warning" | "danger" | "muted";

export interface ConnectorResourceState {
  readonly tone: ConnectorResourceTone;
  readonly label: string;
  readonly terminal: boolean;
}

export type ConnectorResourceStateSource = Pick<ConnectorResourceRecord, "details" | "state">;

const TERMINAL_STATE_WORDS = ["merged", "closed", "completed", "done", "canceled", "cancelled"];

const STATE_WORD_TONES: Record<string, ConnectorResourceTone> = {
  active: "neutral",
  archived: "muted",
  canceled: "muted",
  cancelled: "muted",
  closed: "danger",
  completed: "success",
  done: "success",
  failure: "danger",
  merged: "info",
  open: "success",
  success: "success",
};

const CHECK_CONCLUSION_TONES: Record<string, ConnectorResourceTone> = {
  action_required: "warning",
  canceled: "muted",
  cancelled: "muted",
  failure: "danger",
  neutral: "neutral",
  skipped: "muted",
  stale: "muted",
  startup_failure: "danger",
  success: "success",
  timed_out: "danger",
};

const CHECK_STATUS_LABELS: Record<string, string> = {
  completed: "Completed",
  in_progress: "In progress",
  pending: "Queued",
  queued: "Queued",
  requested: "Queued",
  waiting: "Queued",
};

const CHECK_CONCLUSION_LABELS: Record<string, string> = {
  success: "Succeeded",
  failure: "Failed",
};

const LINEAR_STATE_TYPES: Record<string, ConnectorResourceState> = {
  triage: { tone: "warning", label: "Triage", terminal: false },
  backlog: { tone: "muted", label: "Backlog", terminal: false },
  unstarted: { tone: "neutral", label: "Todo", terminal: false },
  started: { tone: "info", label: "In progress", terminal: false },
  completed: { tone: "success", label: "Done", terminal: true },
  canceled: { tone: "muted", label: "Canceled", terminal: true },
  duplicate: { tone: "muted", label: "Duplicate", terminal: false },
};

const titleLabel = (value: string) =>
  `${value.charAt(0).toUpperCase()}${value.slice(1).replace(/_/gu, " ")}`;

const lower = (value: string | null | undefined) => (value ?? "").toLowerCase();

const stateWordState = (state: string | null): ConnectorResourceState => ({
  tone: STATE_WORD_TONES[lower(state)] ?? "neutral",
  label: state === null || state.length === 0 ? "Unknown" : titleLabel(state),
  terminal: TERMINAL_STATE_WORDS.includes(lower(state)),
});

interface CheckStateOptions {
  readonly conclusion: string | null | undefined;
  readonly fallback: string;
  readonly status: string | null | undefined;
}

const checkState = ({
  conclusion,
  fallback,
  status,
}: CheckStateOptions): ConnectorResourceState => {
  if (conclusion !== null && conclusion !== undefined && conclusion.length > 0) {
    return {
      tone: CHECK_CONCLUSION_TONES[lower(conclusion)] ?? "neutral",
      label: CHECK_CONCLUSION_LABELS[lower(conclusion)] ?? titleLabel(conclusion),
      terminal: true,
    };
  }
  if (status === null || status === undefined || status.length === 0) {
    return { tone: "neutral", label: fallback, terminal: false };
  }

  return {
    tone: lower(status) === "in_progress" ? "info" : "neutral",
    label: CHECK_STATUS_LABELS[lower(status)] ?? titleLabel(status),
    terminal: false,
  };
};

const pullRequestStateOf = (
  state: ConnectorResourceStateSource,
  details: { readonly draft?: boolean; readonly merged?: boolean },
): ConnectorResourceState => {
  const word = lower(state.state);

  if (word === "merged" || details.merged === true)
    return { tone: "info", label: "Merged", terminal: true };
  if (word === "closed") return { tone: "danger", label: "Closed", terminal: true };
  if (details.draft === true) return { tone: "muted", label: "Draft", terminal: false };

  return { tone: "success", label: "Open", terminal: false };
};

const ISSUE_CLOSED_REASONS: Record<string, ConnectorResourceState> = {
  not_planned: { tone: "muted", label: "Not planned", terminal: true },
  duplicate: { tone: "muted", label: "Duplicate", terminal: true },
};

const issueStateOf = (
  state: ConnectorResourceStateSource,
  details: { readonly stateReason?: string | null },
): ConnectorResourceState => {
  if (lower(state.state) !== "closed") return { tone: "success", label: "Open", terminal: false };

  return (
    ISSUE_CLOSED_REASONS[lower(details.stateReason)] ?? {
      tone: "info",
      label: "Closed",
      terminal: true,
    }
  );
};

const githubState = (
  record: ConnectorResourceStateSource,
  details: ConnectorResourceGithubDetails,
): ConnectorResourceState =>
  Match.value(details).pipe(
    Match.discriminatorsExhaustive("kind")({
      repository: (repository) =>
        repository.archived === true || lower(record.state) === "archived"
          ? { tone: "muted" as const, label: "Archived", terminal: true }
          : { tone: "neutral" as const, label: "Active", terminal: false },
      pull_request: (pullRequest) => pullRequestStateOf(record, pullRequest),
      issue: (issue) => issueStateOf(record, issue),
      file: () => ({ tone: "neutral" as const, label: "File", terminal: false }),
      workflow: () =>
        record.state === null || lower(record.state) === "active"
          ? { tone: "neutral" as const, label: "Active", terminal: false }
          : { tone: "muted" as const, label: "Disabled", terminal: false },
      run: (run) => checkState({ conclusion: run.conclusion, fallback: "Run", status: run.status }),
      job: (job) => checkState({ conclusion: job.conclusion, fallback: "Job", status: job.status }),
    }),
  );

const cycleState = (
  details: {
    readonly completedAt?: string | null;
    readonly endsAt?: string | null;
    readonly startsAt?: string | null;
  },
  now: Date,
): ConnectorResourceState => {
  const ends = dateOrNull(details.endsAt);
  const starts = dateOrNull(details.startsAt);

  if (dateOrNull(details.completedAt) !== null || (ends !== null && ends.getTime() < now.getTime()))
    return { tone: "success", label: "Completed", terminal: true };
  if (starts !== null && starts.getTime() > now.getTime())
    return { tone: "neutral", label: "Upcoming", terminal: false };

  return ends === null && starts === null
    ? { tone: "neutral", label: "Cycle", terminal: false }
    : { tone: "info", label: "Active", terminal: false };
};

const projectState = (state: string | null): ConnectorResourceState => {
  const word = lower(state);
  const label = state === null || state.length === 0 ? "Project" : state;

  if (word.includes("complete")) return { tone: "success", label, terminal: true };
  if (word.includes("cancel")) return { tone: "muted", label, terminal: true };
  if (word.includes("pause")) return { tone: "warning", label, terminal: false };
  if (word.includes("progress") || word.includes("started"))
    return { tone: "info", label, terminal: false };

  return { tone: "neutral", label, terminal: false };
};

const linearState = (
  record: ConnectorResourceStateSource,
  details: ConnectorResourceLinearDetails,
  now: Date,
): ConnectorResourceState =>
  Match.value(details).pipe(
    Match.discriminatorsExhaustive("kind")({
      issue: (issue) =>
        Option.match(Option.fromNullable(LINEAR_STATE_TYPES[lower(issue.stateType)]), {
          onNone: () => stateWordState(record.state),
          onSome: (state) => ({
            ...state,
            label: record.state === null || record.state.length === 0 ? state.label : record.state,
          }),
        }),
      project: () => projectState(record.state),
      cycle: (cycle) => cycleState(cycle, now),
      comment: () => ({ tone: "neutral" as const, label: "Comment", terminal: false }),
    }),
  );

const webState = ({
  crawlStatus,
  host,
  siteName,
}: ConnectorResourceWebDetails): ConnectorResourceState =>
  crawlStatus === "failed"
    ? { tone: "muted", label: "Unavailable", terminal: true }
    : {
        tone: "neutral",
        label: textOrNull(siteName ?? "") ?? host,
        terminal: crawlStatus !== "pending",
      };

export const connectorResourceStateOf = (
  record: ConnectorResourceStateSource,
  now: Date = new Date(),
): ConnectorResourceState =>
  Option.match(connectorResourceDetailsOf(record.details), {
    onNone: () => stateWordState(record.state),
    onSome: (details) =>
      Match.value(details).pipe(
        Match.tag("github", (github) => githubState(record, github)),
        Match.tag("linear", (linear) => linearState(record, linear, now)),
        Match.tag("granola", () => ({
          tone: "neutral" as const,
          label: "Notes",
          terminal: false,
        })),
        Match.tag("web", webState),
        Match.tag("reintersect", ({ kind }) => ({
          tone: "neutral" as const,
          label: REINTERSECT_REFERENCE_LABELS[kind],
          terminal: true,
        })),
        Match.tag("integration", integrationState),
        Match.exhaustive,
      ),
  });
