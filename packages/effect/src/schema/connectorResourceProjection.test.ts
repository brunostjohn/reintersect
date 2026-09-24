import type { ConnectorResourceRecord } from "./connectorResourceProjection";
import type { ExternalReferenceDetails } from "./externalReferences";
import type { IntegrationProviderValue } from "./integrations";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  connectorResourceStateOf,
  referenceDetailsOfRecord,
  snapshotOfReferenceDetails,
} from "./connectorResourceProjection";

const SYNCED_AT = new Date("2026-09-22T10:00:00.000Z");

const NOW = new Date("2026-09-22T10:00:00.000Z");

const SHA = "a".repeat(40);

const REPOSITORY = {
  provider: "github",
  kind: "repository",
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo",
  url: "https://github.com/acme/repo",
  title: "repo",
  description: "The repository under test",
  private: true,
  defaultBranch: "dev",
  language: "TypeScript",
  readmeExcerpt: "# repo",
  openPrCount: 3,
  pushedAt: "2026-09-20T00:00:00Z",
  updatedAt: "2026-09-21T00:00:00Z",
  archived: false,
  topics: ["effect", "svelte"],
  stargazers: 42,
  visibility: "private",
  htmlUrl: "https://github.com/acme/repo",
  ownerAvatarUrl: "https://avatars.githubusercontent.com/u/1",
} satisfies ExternalReferenceDetails;

const PULL_REQUEST = {
  provider: "github",
  kind: "pull_request",
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo#12",
  url: "https://github.com/acme/repo/pull/12",
  title: "Cap the memory window",
  description: "The extraction window now stops at 60000 characters.",
  number: 12,
  state: "merged",
  draft: false,
  author: "brunostjohn",
  baseBranch: "dev",
  headBranch: "memory-window",
  additions: 30,
  deletions: 2,
  changedFiles: 3,
  checks: {
    runUrl: "https://github.com/acme/repo/actions/runs/123",
    total: 4,
    failing: 1,
    running: 0,
  },
  updatedAt: "2026-09-21T00:00:00Z",
  createdAt: "2026-09-20T00:00:00Z",
  mergedAt: "2026-09-21T00:00:00Z",
  closedAt: "2026-09-21T00:00:00Z",
  labels: [
    { name: "bug", color: "eb5757" },
    { name: "chore", color: null },
  ],
  requestedReviewers: ["reviewer_pending"],
  reviewDecision: "approved",
  reviewers: [
    { login: "reviewer_a", state: "approved" },
    { login: "reviewer_c", state: "commented" },
  ],
  mergeableState: "clean",
  milestone: "Wave one",
  headSha: SHA,
  commentCount: 3,
  authorAvatarUrl: "https://avatars.githubusercontent.com/u/2",
} satisfies ExternalReferenceDetails;

const WORKFLOW = {
  provider: "github",
  kind: "workflow",
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo/actions/workflows/ci.yml",
  url: "https://github.com/acme/repo/actions/workflows/ci.yml",
  title: "CI",
  description: null,
  state: "active",
  path: ".github/workflows/ci.yml",
} satisfies ExternalReferenceDetails;

const RUN = {
  provider: "github",
  kind: "run",
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo/actions/runs/123/attempts/2",
  url: "https://github.com/acme/repo/actions/runs/123/attempts/2",
  title: "Custom run label",
  description: null,
  runId: 123,
  runNumber: 50,
  workflowName: "CI",
  status: "completed",
  conclusion: "failure",
  event: "push",
  actor: "brunostjohn",
  headBranch: "dev",
  headSha: SHA,
  startedAt: "2026-09-21T00:00:00Z",
  completedAt: "2026-09-21T00:01:00Z",
  durationMs: 60_000,
  pullRequest: 12,
  jobs: [
    {
      jobId: 456,
      name: "Test",
      status: "completed",
      conclusion: "failure",
      startedAt: "2026-09-21T00:00:00Z",
      completedAt: "2026-09-21T00:01:00Z",
      durationMs: 60_000,
      failedStep: "Unit tests",
    },
  ],
  totalJobs: 1,
  jobsUnavailable: false,
  updatedAt: "2026-09-21T00:01:00Z",
  attempt: 2,
  headCommitMessage: "Fix upload",
  actorAvatarUrl: "https://avatars.githubusercontent.com/u/3",
} satisfies ExternalReferenceDetails;

const JOB = {
  provider: "github",
  kind: "job",
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo/actions/runs/123/job/456",
  url: "https://github.com/acme/repo/actions/runs/123/job/456",
  title: "Test",
  description: null,
  workflowName: "CI",
  runNumber: 50,
  runId: 123,
  jobId: 456,
  status: "completed",
  conclusion: "failure",
  startedAt: "2026-09-21T00:00:00Z",
  completedAt: "2026-09-21T00:01:00Z",
  durationMs: 60_000,
  failedStep: "Unit tests",
  steps: [
    {
      number: 1,
      name: "Unit tests",
      status: "completed",
      conclusion: "failure",
      durationMs: 60_000,
    },
  ],
  attempt: 2,
  headCommitMessage: "Fix upload",
} satisfies ExternalReferenceDetails;

const RICH_ISSUE = {
  provider: "linear",
  identifier: "REI-123",
  url: "https://linear.app/reintersect/issue/REI-123",
  title: "Link Linear teams to circles",
  description: "One Linear team maps onto one circle.",
  status: "In Progress",
  assignee: "Bruno St John",
  priority: "High",
  project: "Wave one",
  statusType: "started",
  statusColor: "#abcdef",
  priorityValue: 2,
  teamName: "Reintersect",
  updatedAt: "2026-09-10T12:00:00.000Z",
  createdAt: "2026-09-01T08:00:00.000Z",
  archivedAt: null,
  trashed: false,
  estimate: 3,
  dueDate: "2026-10-01",
  parentIdentifier: "REI-100",
  previousIdentifiers: ["OLD-89"],
  projectId: "project_1",
  projectUrl: "https://linear.app/reintersect/project/p1",
  cycle: {
    id: "cycle_1",
    name: "Cycle 12",
    number: 12,
    startsAt: "2026-09-01T00:00:00.000Z",
    endsAt: "2026-09-15T00:00:00.000Z",
  },
  labels: [
    { id: "label_1", name: "bug", color: "#eb5757" },
    { id: "label_2", name: "chore", color: null },
  ],
  assigneeId: "user_1",
  creatorName: "Bruno St John",
  creatorAvatarUrl: "https://linear.app/avatars/u2.png",
} satisfies ExternalReferenceDetails;

const PROJECT = {
  provider: "linear",
  kind: "project",
  id: "project_1",
  name: "Wave one",
  url: "https://linear.app/reintersect/project/p1",
  description: "Ship the wave",
  state: "In Progress",
  progress: 0.42,
  lead: "Alex",
  startDate: "2026-09-01",
  targetDate: "2026-10-01",
  teams: ["Reintersect"],
  issueCount: 11,
  leadAvatarUrl: "https://linear.app/avatars/user_1.png",
} satisfies ExternalReferenceDetails;

const CYCLE = {
  provider: "linear",
  kind: "cycle",
  id: "cycle_1",
  name: "Cycle 12",
  number: 12,
  url: "https://linear.app/reintersect/team/REI/cycle/12",
  startsAt: "2026-09-01T00:00:00.000Z",
  endsAt: "2026-09-15T00:00:00.000Z",
  progress: 0.5,
  team: "Reintersect",
  issueCounts: { total: 9, completed: 5 },
} satisfies ExternalReferenceDetails;

const NOTE = {
  provider: "granola",
  identifier: "not_1d3tmYTlCICgjy",
  url: "https://notes.granola.ai/d/not_1d3tmYTlCICgjy",
  title: "Weekly sync",
  description: "We agreed to cap the window.",
  noteId: "not_1d3tmYTlCICgjy",
  documentId: "b383cc51-5acb-4218-81ce-b4ad668881e1",
  folderIds: ["folder_1"],
  folderNames: ["Team"],
  attendees: [{ name: "Bruno St John", email: "bruno@example.com" }, { name: null }],
  calendarTitle: "Weekly sync",
  startedAt: "2026-09-17T09:00:00Z",
  durationMinutes: 30,
  transcriptAvailable: true,
  ownerName: "Oat Benson",
} satisfies ExternalReferenceDetails;

const ISSUE = {
  provider: "github",
  kind: "issue",
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo#42",
  url: "https://github.com/acme/repo/issues/42",
  title: "Cap the extraction window",
  description: "The window should stop at 60000 characters.",
  number: 42,
  state: "closed",
  stateReason: "completed",
  author: "brunostjohn",
  createdAt: "2026-09-20T00:00:00Z",
  updatedAt: "2026-09-21T00:00:00Z",
  closedAt: "2026-09-21T00:00:00Z",
  commentCount: 4,
  labels: [{ name: "bug", color: "d73a4a" }],
  assignees: ["brunostjohn"],
  milestone: "v2",
  authorAvatarUrl: "https://avatars.githubusercontent.com/u/2",
} satisfies ExternalReferenceDetails;

const FILE = {
  provider: "github",
  kind: "file",
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo:src/index.ts",
  url: "https://github.com/acme/repo/blob/dev/src/index.ts",
  title: "index.ts",
  description: null,
  path: "src/index.ts",
  ref: "dev",
  sha: SHA,
  size: 2048,
  language: "TypeScript",
  htmlUrl: "https://github.com/acme/repo/blob/dev/src/index.ts",
  lastCommitAt: "2026-09-19T00:00:00Z",
} satisfies ExternalReferenceDetails;

interface RecordOptions {
  readonly details: ExternalReferenceDetails;
  readonly externalRef: string;
  readonly provider: IntegrationProviderValue;
}

const recordOf = ({ details, externalRef, provider }: RecordOptions): ConnectorResourceRecord => {
  const snapshot = snapshotOfReferenceDetails(details);

  return {
    ...snapshot,
    provider,
    externalRef,
    details: JSON.parse(JSON.stringify(snapshot.details)) as unknown,
    syncedAt: SYNCED_AT,
  };
};

const roundTrip = (options: RecordOptions) =>
  Option.getOrThrow(referenceDetailsOfRecord(recordOf(options)));

describe("referenceDetailsOfRecord", () => {
  it("never carries a typographic dash in a title, stored or read", () => {
    const details = roundTrip({
      details: { ...PULL_REQUEST, title: "feat \u2014 make agent conversations purple" },
      externalRef: "github:pr:acme/repo#12",
      provider: "Github",
    });

    expect(details).toMatchObject({ title: "feat - make agent conversations purple" });
  });

  it.each([
    { name: "a repository", details: REPOSITORY, externalRef: "github:repo:acme/repo" },
    { name: "a pull request", details: PULL_REQUEST, externalRef: "github:pr:acme/repo#12" },
    { name: "a workflow", details: WORKFLOW, externalRef: "github:workflow:acme/repo:ci.yml" },
    { name: "a run attempt", details: RUN, externalRef: "github:run:acme/repo:123:2" },
    { name: "a job", details: JOB, externalRef: "github:job:acme/repo:123:456" },
    { name: "an issue", details: ISSUE, externalRef: "github:issue:acme/repo#42" },
    { name: "a file", details: FILE, externalRef: "github:file:acme/repo:dev:src/index.ts" },
  ])("round trips $name through the record", ({ details, externalRef }) => {
    expect(roundTrip({ details, externalRef, provider: "Github" })).toStrictEqual(details);
  });

  it.each([
    { name: "an issue", details: RICH_ISSUE, externalRef: "linear:issue:REI-123" },
    { name: "a project", details: PROJECT, externalRef: "linear:project:p1" },
    { name: "a cycle", details: CYCLE, externalRef: "linear:cycle:REI-12" },
  ])("round trips $name through the record", ({ details, externalRef }) => {
    expect(roundTrip({ details, externalRef, provider: "Linear" })).toStrictEqual(details);
  });

  it("round trips a meeting note through the record", () => {
    expect(
      roundTrip({
        details: NOTE,
        externalRef: "granola:note:not_1d3tmYTlCICgjy",
        provider: "Granola",
      }),
    ).toStrictEqual(NOTE);
  });

  it("answers none for a placeholder that was never synced", () => {
    const record = recordOf({
      details: PULL_REQUEST,
      externalRef: "github:pr:acme/repo#12",
      provider: "Github",
    });

    expect(referenceDetailsOfRecord({ ...record, syncedAt: null })).toStrictEqual(Option.none());
  });

  it("answers none for details that do not decode and for a kind with no card", () => {
    const record = recordOf({
      details: PULL_REQUEST,
      externalRef: "github:pr:acme/repo#12",
      provider: "Github",
    });

    expect(referenceDetailsOfRecord({ ...record, details: { _tag: "unknown" } })).toStrictEqual(
      Option.none(),
    );
    expect(
      referenceDetailsOfRecord({
        ...record,
        externalRef: "linear:comment:REI-123:comment_1",
        provider: "Linear",
        details: { _tag: "linear", kind: "comment", commentId: "comment_1" },
      }),
    ).toStrictEqual(Option.none());
  });

  it("reads a row written before the kind existed as a pull request and an issue", () => {
    const pullRequest = referenceDetailsOfRecord({
      provider: "Github",
      externalRef: "github:pr:acme/repo#12",
      url: "https://github.com/acme/repo/pull/12",
      title: "Cap the memory window",
      description: "",
      state: "open",
      authorLogin: "brunostjohn",
      authorName: null,
      authorAvatarUrl: null,
      externalCreatedAt: null,
      externalUpdatedAt: new Date("2026-09-21T00:00:00.000Z"),
      details: { _tag: "github", repositoryFullName: "acme/repo", number: 12, draft: true },
      syncedAt: SYNCED_AT,
    });
    const issue = referenceDetailsOfRecord({
      provider: "Linear",
      externalRef: "linear:issue:REI-123",
      url: "https://linear.app/reintersect/issue/REI-123",
      title: "Link Linear teams to circles",
      description: "",
      state: "In Progress",
      authorLogin: null,
      authorName: "Bruno St John",
      authorAvatarUrl: null,
      externalCreatedAt: null,
      externalUpdatedAt: null,
      details: { _tag: "linear", issueId: "issue_1", identifier: "REI-123", stateType: "started" },
      syncedAt: SYNCED_AT,
    });

    expect(Option.getOrThrow(pullRequest)).toMatchObject({
      kind: "pull_request",
      number: 12,
      state: "open",
      draft: true,
      author: "brunostjohn",
      description: null,
      additions: 0,
      updatedAt: "2026-09-21T00:00:00.000Z",
    });
    expect(Option.getOrThrow(issue)).toMatchObject({
      provider: "linear",
      identifier: "REI-123",
      status: "In Progress",
      statusType: "started",
      statusColor: null,
      priorityValue: null,
    });
    expect(Option.getOrThrow(issue)).not.toHaveProperty("kind");
  });
});

describe("snapshotOfReferenceDetails", () => {
  it("mirrors the columns the adapters write today", () => {
    expect(snapshotOfReferenceDetails(PULL_REQUEST)).toMatchObject({
      url: PULL_REQUEST.url,
      title: PULL_REQUEST.title,
      description: PULL_REQUEST.description,
      state: "merged",
      authorLogin: "brunostjohn",
      authorName: null,
      externalCreatedAt: new Date("2026-09-20T00:00:00Z"),
      externalUpdatedAt: new Date("2026-09-21T00:00:00Z"),
    });
    expect(snapshotOfReferenceDetails(RICH_ISSUE)).toMatchObject({
      state: "In Progress",
      authorLogin: null,
      authorName: "Bruno St John",
      externalCreatedAt: new Date("2026-09-01T08:00:00.000Z"),
      externalUpdatedAt: new Date("2026-09-10T12:00:00.000Z"),
    });
    expect(snapshotOfReferenceDetails(NOTE)).toMatchObject({
      state: null,
      authorName: "Oat Benson",
    });
  });

  it("fills the author columns the ledger renders per kind", () => {
    expect(snapshotOfReferenceDetails(REPOSITORY)).toMatchObject({
      authorLogin: "acme",
      authorName: null,
      authorAvatarUrl: "https://avatars.githubusercontent.com/u/1",
    });
    expect(snapshotOfReferenceDetails(PULL_REQUEST)).toMatchObject({
      authorAvatarUrl: "https://avatars.githubusercontent.com/u/2",
    });
    expect(snapshotOfReferenceDetails(RUN)).toMatchObject({
      authorLogin: "brunostjohn",
      authorAvatarUrl: "https://avatars.githubusercontent.com/u/3",
    });
    expect(snapshotOfReferenceDetails(RICH_ISSUE)).toMatchObject({
      authorAvatarUrl: "https://linear.app/avatars/u2.png",
    });
    expect(snapshotOfReferenceDetails(PROJECT)).toMatchObject({
      authorLogin: null,
      authorName: "Alex",
      authorAvatarUrl: "https://linear.app/avatars/user_1.png",
    });
    expect(snapshotOfReferenceDetails(NOTE)).toMatchObject({
      authorLogin: null,
      authorAvatarUrl: null,
    });

    for (const details of [WORKFLOW, JOB, CYCLE])
      expect(snapshotOfReferenceDetails(details)).toMatchObject({
        authorLogin: null,
        authorName: null,
        authorAvatarUrl: null,
      });
  });

  it("stamps the details version and the kind on every member", () => {
    for (const details of [
      REPOSITORY,
      PULL_REQUEST,
      ISSUE,
      FILE,
      WORKFLOW,
      RUN,
      JOB,
      PROJECT,
      CYCLE,
      NOTE,
    ]) {
      expect(snapshotOfReferenceDetails(details).details).toMatchObject({ version: 2 });
    }
    expect(snapshotOfReferenceDetails(WORKFLOW).details).toMatchObject({ kind: "workflow" });
    expect(snapshotOfReferenceDetails(ISSUE).details).toMatchObject({ kind: "issue" });
    expect(snapshotOfReferenceDetails(FILE).details).toMatchObject({ kind: "file" });
    expect(snapshotOfReferenceDetails(RICH_ISSUE).details).toMatchObject({ kind: "issue" });
  });

  it("names the state column per kind", () => {
    expect(snapshotOfReferenceDetails(REPOSITORY).state).toBe("active");
    expect(snapshotOfReferenceDetails({ ...REPOSITORY, archived: true }).state).toBe("archived");
    expect(snapshotOfReferenceDetails(WORKFLOW).state).toBe("active");
    expect(snapshotOfReferenceDetails(RUN).state).toBe("failure");
    expect(snapshotOfReferenceDetails({ ...RUN, conclusion: null }).state).toBe("completed");
    expect(snapshotOfReferenceDetails(JOB).state).toBe("failure");
    expect(snapshotOfReferenceDetails(ISSUE).state).toBe("closed");
    expect(snapshotOfReferenceDetails(ISSUE)).toMatchObject({
      authorLogin: "brunostjohn",
      authorAvatarUrl: "https://avatars.githubusercontent.com/u/2",
      externalCreatedAt: new Date("2026-09-20T00:00:00Z"),
      externalUpdatedAt: new Date("2026-09-21T00:00:00Z"),
    });
    expect(snapshotOfReferenceDetails(FILE).state).toBeNull();
    expect(snapshotOfReferenceDetails(FILE)).toMatchObject({
      authorLogin: null,
      authorName: null,
      externalCreatedAt: null,
      externalUpdatedAt: new Date("2026-09-19T00:00:00Z"),
    });
    expect(snapshotOfReferenceDetails(PROJECT).state).toBe("In Progress");
    expect(snapshotOfReferenceDetails(CYCLE).state).toBeNull();
  });
});

const stateOf = (details: unknown, state: string | null = null) =>
  connectorResourceStateOf({ details, state }, NOW);

describe("connectorResourceStateOf", () => {
  it("reads the pull request lifecycle", () => {
    expect(stateOf({ _tag: "github", kind: "pull_request", draft: true }, "open")).toStrictEqual({
      tone: "muted",
      label: "Draft",
      terminal: false,
    });
    expect(stateOf({ _tag: "github", kind: "pull_request" }, "open")).toStrictEqual({
      tone: "success",
      label: "Open",
      terminal: false,
    });
    expect(stateOf({ _tag: "github", kind: "pull_request", merged: true }, null)).toStrictEqual({
      tone: "info",
      label: "Merged",
      terminal: true,
    });
    expect(stateOf({ _tag: "github", kind: "pull_request" }, "closed")).toStrictEqual({
      tone: "danger",
      label: "Closed",
      terminal: true,
    });
  });

  it("reads the issue lifecycle and the neutral file pill", () => {
    const issueDetails = snapshotOfReferenceDetails(ISSUE).details;

    expect(stateOf(issueDetails, "open")).toStrictEqual({
      tone: "success",
      label: "Open",
      terminal: false,
    });
    expect(stateOf(issueDetails, "closed")).toStrictEqual({
      tone: "info",
      label: "Closed",
      terminal: true,
    });
    expect(
      stateOf(
        snapshotOfReferenceDetails({ ...ISSUE, stateReason: "not_planned" }).details,
        "closed",
      ),
    ).toStrictEqual({ tone: "muted", label: "Not planned", terminal: true });
    expect(
      stateOf(snapshotOfReferenceDetails({ ...ISSUE, stateReason: "duplicate" }).details, "closed"),
    ).toStrictEqual({ tone: "muted", label: "Duplicate", terminal: true });
    expect(stateOf(snapshotOfReferenceDetails(FILE).details, null)).toStrictEqual({
      tone: "neutral",
      label: "File",
      terminal: false,
    });
  });

  it("reads repositories, workflows, runs and jobs", () => {
    expect(stateOf({ _tag: "github", kind: "repository" }, "active")).toMatchObject({
      label: "Active",
      terminal: false,
    });
    expect(stateOf({ _tag: "github", kind: "repository", archived: true }, null)).toMatchObject({
      label: "Archived",
      terminal: true,
    });
    expect(stateOf({ _tag: "github", kind: "workflow" }, "active")).toMatchObject({
      label: "Active",
      terminal: false,
    });
    expect(stateOf({ _tag: "github", kind: "workflow" }, "disabled_manually")).toMatchObject({
      label: "Disabled",
      terminal: false,
    });
    expect(stateOf({ _tag: "github", kind: "run", status: "queued" }, null)).toMatchObject({
      label: "Queued",
      terminal: false,
    });
    expect(stateOf({ _tag: "github", kind: "run", status: "in_progress" }, null)).toMatchObject({
      tone: "info",
      label: "In progress",
      terminal: false,
    });
    expect(
      stateOf({ _tag: "github", kind: "run", status: "completed", conclusion: "success" }, null),
    ).toStrictEqual({ tone: "success", label: "Succeeded", terminal: true });
    expect(
      stateOf({ _tag: "github", kind: "job", status: "completed", conclusion: "timed_out" }, null),
    ).toStrictEqual({ tone: "danger", label: "Timed out", terminal: true });
    expect(
      stateOf({ _tag: "github", kind: "job", status: "completed", conclusion: "cancelled" }, null),
    ).toStrictEqual({ tone: "muted", label: "Cancelled", terminal: true });
    expect(
      stateOf({ _tag: "github", kind: "job", status: "completed", conclusion: "skipped" }, null),
    ).toStrictEqual({ tone: "muted", label: "Skipped", terminal: true });
  });

  it("reads the Linear kinds", () => {
    expect(stateOf({ _tag: "linear", stateType: "started" }, "In Review")).toStrictEqual({
      tone: "info",
      label: "In Review",
      terminal: false,
    });
    expect(stateOf({ _tag: "linear", stateType: "completed" }, "Done")).toStrictEqual({
      tone: "success",
      label: "Done",
      terminal: true,
    });
    expect(stateOf({ _tag: "linear", stateType: "canceled" }, null)).toStrictEqual({
      tone: "muted",
      label: "Canceled",
      terminal: true,
    });
    expect(stateOf({ _tag: "linear" }, "Done")).toMatchObject({ terminal: true });
    expect(stateOf({ _tag: "linear", kind: "project" }, "Completed")).toMatchObject({
      tone: "success",
      terminal: true,
    });
    expect(stateOf({ _tag: "linear", kind: "project" }, "In Progress")).toMatchObject({
      tone: "info",
      terminal: false,
    });
    expect(
      stateOf({ _tag: "linear", kind: "cycle", endsAt: "2026-09-15T00:00:00.000Z" }, null),
    ).toStrictEqual({ tone: "success", label: "Completed", terminal: true });
    expect(
      stateOf(
        {
          _tag: "linear",
          kind: "cycle",
          startsAt: "2026-09-20T00:00:00.000Z",
          endsAt: "2026-10-04T00:00:00.000Z",
        },
        null,
      ),
    ).toStrictEqual({ tone: "info", label: "Active", terminal: false });
    expect(
      stateOf({ _tag: "linear", kind: "cycle", startsAt: "2026-10-04T00:00:00.000Z" }, null),
    ).toStrictEqual({ tone: "neutral", label: "Upcoming", terminal: false });
    expect(stateOf({ _tag: "linear", kind: "comment" }, null)).toStrictEqual({
      tone: "neutral",
      label: "Comment",
      terminal: false,
    });
  });

  it("falls back to the state column when the details do not decode", () => {
    expect(stateOf({ _tag: "granola", folderIds: [] }, null)).toStrictEqual({
      tone: "neutral",
      label: "Notes",
      terminal: false,
    });
    expect(stateOf(null, "merged")).toStrictEqual({
      tone: "info",
      label: "Merged",
      terminal: true,
    });
    expect(stateOf(null, null)).toStrictEqual({
      tone: "neutral",
      label: "Unknown",
      terminal: false,
    });
  });
});
