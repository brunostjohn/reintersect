import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { WebhookPayload } from "#schema/linear/index";
import {
  CONNECTOR_RESOURCE_SIGNAL_LIMIT,
  connectorResourcePrefixMatches,
  connectorResourceRewritePrefix,
  githubResourceSignals,
  linearResourceSignals,
} from "./resourceSignals";

const REPOSITORY = { id: 8814, full_name: "reintersect/reintersect" };

const HEAD_SHA = "a".repeat(40);

const decodeLinear = Schema.decodeUnknownSync(WebhookPayload);

const ISSUE_REFRESH_ACTIONS = [
  "opened",
  "edited",
  "closed",
  "reopened",
  "labeled",
  "unlabeled",
  "assigned",
  "unassigned",
  "milestoned",
  "demilestoned",
  "locked",
  "unlocked",
  "pinned",
  "unpinned",
  "typed",
  "untyped",
];

const issueDelivery = (action: string) => ({
  action,
  repository: REPOSITORY,
  issue: { number: 42, title: "Cap the extraction window" },
});

const pullRequestDelivery = (action: string) => ({
  action,
  repository: REPOSITORY,
  pull_request: { number: 12, title: "Cap the memory window" },
});

const linearEnvelope = {
  createdAt: "2026-09-22T10:00:00.000Z",
  organizationId: "linear-org-1",
  webhookId: "hook_1",
  webhookTimestamp: 1_789_000_000_000,
};

const linearIssue = {
  createdAt: "2026-09-16T10:00:00.000Z",
  id: "issue_1",
  identifier: "ABC-123",
  labelIds: [],
  labels: [],
  number: 123,
  previousIdentifiers: [],
  priority: 2,
  priorityLabel: "High",
  prioritySortOrder: 1,
  reactionData: {},
  sortOrder: 1,
  state: { color: "#fff", id: "state_1", name: "In Progress", type: "started" },
  stateId: "state_1",
  team: { id: "team_1", key: "ABC", name: "Platform" },
  teamId: "team_1",
  title: "Connector memories",
  subscriberIds: [],
  updatedAt: "2026-09-22T10:00:00.000Z",
  url: "https://linear.app/reintersect/issue/ABC-123/connector-memories",
};

const linearProject = {
  color: "#5e6ad2",
  completedIssueCountHistory: [],
  completedScopeHistory: [],
  createdAt: "2026-09-01T10:00:00.000Z",
  description: "Everything memory extras",
  id: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  inProgressScopeHistory: [],
  issueCountHistory: [],
  labelIds: [],
  memberIds: [],
  name: "Memory extras",
  priority: 1,
  prioritySortOrder: 1,
  scopeHistory: [],
  slugId: "8ab4c19fd2e1",
  sortOrder: 1,
  statusId: "status_1",
  teamIds: ["team_1"],
  updatedAt: "2026-09-22T10:00:00.000Z",
  url: "https://linear.app/reintersect/project/memory-extras-8ab4c19fd2e1",
};

const linearCycle = {
  completedIssueCountHistory: [],
  completedScopeHistory: [],
  createdAt: "2026-09-01T10:00:00.000Z",
  endsAt: "2026-09-29T10:00:00.000Z",
  id: "9c858901-8a57-4791-81fe-4c455b099bc9",
  inProgressScopeHistory: [],
  issueCountHistory: [],
  number: 7,
  scopeHistory: [],
  startsAt: "2026-09-15T10:00:00.000Z",
  teamId: "team_1",
  uncompletedIssuesUponCloseIds: [],
  updatedAt: "2026-09-22T10:00:00.000Z",
};

const linearLabel = {
  color: "#bec2c8",
  createdAt: "2026-09-01T10:00:00.000Z",
  id: "label_1",
  isGroup: false,
  name: "memory",
  updatedAt: "2026-09-22T10:00:00.000Z",
};

const linearComment = {
  body: "Shipping this behind the flag.",
  createdAt: "2026-09-22T09:00:00.000Z",
  id: "comment_1",
  issue: {
    id: "issue_1",
    identifier: "ABC-123",
    team: { id: "team_1", key: "ABC", name: "Platform" },
    teamId: "team_1",
    title: "Connector memories",
    url: "https://linear.app/reintersect/issue/ABC-123/connector-memories",
  },
  reactionData: {},
  updatedAt: "2026-09-22T09:00:00.000Z",
};

const linearDelivery = (type: string, action: string, data: unknown) =>
  decodeLinear({ ...linearEnvelope, type, action, data });

const PULL_REQUEST_ACTIONS = [
  "opened",
  "edited",
  "closed",
  "reopened",
  "synchronize",
  "ready_for_review",
  "converted_to_draft",
  "labeled",
  "unlabeled",
  "review_requested",
  "review_request_removed",
  "assigned",
  "unassigned",
  "milestoned",
  "demilestoned",
  "locked",
  "unlocked",
];

describe("githubResourceSignals", () => {
  it("refreshes the pull request behind every pull request action", () => {
    const refreshed = PULL_REQUEST_ACTIONS.map((action) =>
      githubResourceSignals({ event: "pull_request", payload: pullRequestDelivery(action) }),
    );

    expect(refreshed).toHaveLength(PULL_REQUEST_ACTIONS.length);
    for (const signals of refreshed) {
      expect(signals).toStrictEqual([
        { _tag: "refresh", externalRef: "github:pr:reintersect/reintersect#12" },
      ]);
    }
  });

  it("refreshes the pull request behind a review and a review comment", () => {
    const review = githubResourceSignals({
      event: "pull_request_review",
      payload: { ...pullRequestDelivery("submitted"), review: { id: 5, state: "approved" } },
    });
    const comment = githubResourceSignals({
      event: "pull_request_review_comment",
      payload: { ...pullRequestDelivery("created"), comment: { id: 7, body: "nit" } },
    });

    expect(review).toStrictEqual([
      { _tag: "refresh", externalRef: "github:pr:reintersect/reintersect#12" },
    ]);
    expect(comment).toStrictEqual(review);
  });

  it("refreshes the issue behind every issues action", () => {
    for (const action of ISSUE_REFRESH_ACTIONS) {
      expect(
        githubResourceSignals({ event: "issues", payload: issueDelivery(action) }),
      ).toStrictEqual([
        { _tag: "refresh", externalRef: "github:issue:reintersect/reintersect#42" },
      ]);
    }
  });

  it("tombstones the issue a delivery deletes or transfers away", () => {
    for (const action of ["deleted", "transferred"]) {
      expect(
        githubResourceSignals({ event: "issues", payload: issueDelivery(action) }),
      ).toStrictEqual([
        { _tag: "tombstone", externalRef: "github:issue:reintersect/reintersect#42" },
      ]);
    }
  });

  it("refreshes the issue or the pull request an issue comment belongs to", () => {
    expect(
      githubResourceSignals({ event: "issue_comment", payload: issueDelivery("created") }),
    ).toStrictEqual([{ _tag: "refresh", externalRef: "github:issue:reintersect/reintersect#42" }]);
    expect(
      githubResourceSignals({
        event: "issue_comment",
        payload: {
          action: "edited",
          repository: REPOSITORY,
          issue: {
            number: 42,
            pull_request: { url: "https://api.github.com/repos/reintersect/reintersect/pulls/42" },
          },
        },
      }),
    ).toStrictEqual([{ _tag: "refresh", externalRef: "github:pr:reintersect/reintersect#42" }]);
  });

  it("names no issue when the delivery is malformed", () => {
    expect(
      githubResourceSignals({
        event: "issues",
        payload: { action: "opened", repository: REPOSITORY, issue: { number: 0 } },
      }),
    ).toStrictEqual([]);
    expect(
      githubResourceSignals({
        event: "issues",
        payload: { action: "opened", repository: { full_name: "rei" }, issue: { number: 42 } },
      }),
    ).toStrictEqual([]);
  });

  it("refreshes the attempt, the run and the workflow behind a workflow run", () => {
    const signals = githubResourceSignals({
      event: "workflow_run",
      payload: {
        action: "completed",
        repository: REPOSITORY,
        workflow: { id: 42, name: "CI" },
        workflow_run: { id: 990, run_attempt: 2, workflow_id: 42, head_sha: HEAD_SHA },
      },
    });

    expect(signals).toStrictEqual([
      { _tag: "refresh", externalRef: "github:run:reintersect/reintersect:990:2" },
      { _tag: "refresh", externalRef: "github:run:reintersect/reintersect:990" },
      { _tag: "refresh", externalRef: "github:workflow:reintersect/reintersect:42" },
    ]);
  });

  it("falls back to the workflow object when a run names no workflow id", () => {
    const signals = githubResourceSignals({
      event: "workflow_run",
      payload: {
        action: "requested",
        repository: REPOSITORY,
        workflow: { id: 42 },
        workflow_run: { id: 990 },
      },
    });

    expect(signals).toStrictEqual([
      { _tag: "refresh", externalRef: "github:run:reintersect/reintersect:990" },
      { _tag: "refresh", externalRef: "github:workflow:reintersect/reintersect:42" },
    ]);
  });

  it("refreshes the job and its run behind a workflow job", () => {
    const signals = githubResourceSignals({
      event: "workflow_job",
      payload: {
        action: "in_progress",
        repository: REPOSITORY,
        workflow_job: { id: 771, run_id: 990, run_attempt: 2, head_sha: HEAD_SHA },
      },
    });

    expect(signals).toStrictEqual([
      { _tag: "refresh", externalRef: "github:job:reintersect/reintersect:990:771" },
      { _tag: "refresh", externalRef: "github:run:reintersect/reintersect:990" },
    ]);
  });

  it("names the head sha a check run and a check suite report on", () => {
    const run = githubResourceSignals({
      event: "check_run",
      payload: { action: "completed", repository: REPOSITORY, check_run: { head_sha: HEAD_SHA } },
    });
    const suite = githubResourceSignals({
      event: "check_suite",
      payload: { action: "completed", repository: REPOSITORY, check_suite: { head_sha: HEAD_SHA } },
    });

    expect(run).toStrictEqual([
      {
        _tag: "refreshByHeadSha",
        repositoryFullName: "reintersect/reintersect",
        headSha: HEAD_SHA,
      },
    ]);
    expect(suite).toStrictEqual(run);
  });

  it("tombstones every record a deleted repository owned", () => {
    const signals = githubResourceSignals({
      event: "repository",
      payload: { action: "deleted", repository: REPOSITORY },
    });

    expect(signals).toStrictEqual([
      {
        _tag: "tombstonePrefix",
        provider: "github",
        refPrefix: "github:repo:reintersect/reintersect",
        urlPrefix: "https://github.com/reintersect/reintersect",
      },
    ]);
  });

  it("refreshes a repository that was archived, unarchived or edited", () => {
    const actions = ["archived", "unarchived", "edited"];

    for (const action of actions) {
      expect(
        githubResourceSignals({ event: "repository", payload: { action, repository: REPOSITORY } }),
      ).toStrictEqual([{ _tag: "refresh", externalRef: "github:repo:reintersect/reintersect" }]);
    }
  });

  it("renames every reference kind when a repository is renamed", () => {
    const signals = githubResourceSignals({
      event: "repository",
      payload: {
        action: "renamed",
        repository: REPOSITORY,
        changes: { repository: { name: { from: "rei" } } },
      },
    });

    expect(signals).toHaveLength(7);
    expect(signals[0]).toStrictEqual({
      _tag: "rename",
      provider: "github",
      fromRefPrefix: "github:pr:reintersect/rei",
      toRefPrefix: "github:pr:reintersect/reintersect",
      fromUrlPrefix: "https://github.com/reintersect/rei",
      toUrlPrefix: "https://github.com/reintersect/reintersect",
    });
    expect(
      signals.map((signal) => (signal._tag === "rename" ? signal.fromRefPrefix : "")),
    ).toStrictEqual([
      "github:pr:reintersect/rei",
      "github:issue:reintersect/rei",
      "github:file:reintersect/rei",
      "github:workflow:reintersect/rei",
      "github:run:reintersect/rei",
      "github:job:reintersect/rei",
      "github:repo:reintersect/rei",
    ]);
  });

  it("renames from the previous owner when a repository is transferred", () => {
    const organization = githubResourceSignals({
      event: "repository",
      payload: {
        action: "transferred",
        repository: REPOSITORY,
        changes: { owner: { from: { organization: { login: "brunostjohn" } } } },
      },
    });
    const user = githubResourceSignals({
      event: "repository",
      payload: {
        action: "transferred",
        repository: REPOSITORY,
        changes: { owner: { from: { user: { login: "brunostjohn" } } } },
      },
    });

    expect(organization[0]).toMatchObject({
      _tag: "rename",
      fromRefPrefix: "github:pr:brunostjohn/reintersect",
      fromUrlPrefix: "https://github.com/brunostjohn/reintersect",
    });
    expect(user).toStrictEqual(organization);
  });

  it("queues nothing for a rename that names the repository it already has", () => {
    const signals = githubResourceSignals({
      event: "repository",
      payload: {
        action: "renamed",
        repository: REPOSITORY,
        changes: { repository: { name: { from: "reintersect" } } },
      },
    });

    expect(signals).toStrictEqual([]);
  });

  it("tombstones each repository an installation delivery removed", () => {
    const removed = githubResourceSignals({
      event: "installation_repositories",
      payload: {
        action: "removed",
        repositories_added: [],
        repositories_removed: [
          { full_name: "reintersect/reintersect" },
          { full_name: "reintersect/docs" },
        ],
      },
    });
    const deleted = githubResourceSignals({
      event: "installation",
      payload: { action: "deleted", repositories: [{ full_name: "reintersect/docs" }] },
    });

    expect(removed).toStrictEqual([
      {
        _tag: "tombstonePrefix",
        provider: "github",
        refPrefix: "github:repo:reintersect/reintersect",
        urlPrefix: "https://github.com/reintersect/reintersect",
      },
      {
        _tag: "tombstonePrefix",
        provider: "github",
        refPrefix: "github:repo:reintersect/docs",
        urlPrefix: "https://github.com/reintersect/docs",
      },
    ]);
    expect(deleted).toStrictEqual([removed[1]]);
  });

  it("keeps an installation that added repositories from tombstoning anything", () => {
    const signals = githubResourceSignals({
      event: "installation",
      payload: { action: "created", repositories: [{ full_name: "reintersect/reintersect" }] },
    });

    expect(signals).toStrictEqual([]);
  });

  it("refuses a payload whose repository name is not a repository name", () => {
    const injected = githubResourceSignals({
      event: "pull_request",
      payload: {
        action: "opened",
        repository: { full_name: "reintersect/reintersect#evil" },
        pull_request: { number: 12 },
      },
    });
    const traversed = githubResourceSignals({
      event: "repository",
      payload: { action: "deleted", repository: { full_name: "../../etc" } },
    });

    expect(injected).toStrictEqual([]);
    expect(traversed).toStrictEqual([]);
  });

  it("refuses a check delivery whose head sha is not a sha", () => {
    const signals = githubResourceSignals({
      event: "check_run",
      payload: { action: "completed", repository: REPOSITORY, check_run: { head_sha: "' OR 1=1" } },
    });

    expect(signals).toStrictEqual([]);
  });

  it("stays quiet for an event the ledger does not read", () => {
    expect(
      githubResourceSignals({ event: "push", payload: pullRequestDelivery("opened") }),
    ).toStrictEqual([]);
  });

  it("caps one delivery at twenty signals", () => {
    const repositories = Array.from({ length: 30 }, (_unused, index) => ({
      full_name: `reintersect/repo-${index}`,
    }));

    const signals = githubResourceSignals({
      event: "installation_repositories",
      payload: { action: "removed", repositories_removed: repositories },
    });

    expect(signals).toHaveLength(CONNECTOR_RESOURCE_SIGNAL_LIMIT);
  });
});

describe("linearResourceSignals", () => {
  it("refreshes an issue a create or an update names", () => {
    const created = linearResourceSignals(linearDelivery("Issue", "create", linearIssue));
    const updated = linearResourceSignals(linearDelivery("Issue", "update", linearIssue));

    expect(created).toStrictEqual([{ _tag: "refresh", externalRef: "linear:issue:ABC-123" }]);
    expect(updated).toStrictEqual(created);
  });

  it("tombstones an issue that was removed or trashed", () => {
    const removed = linearResourceSignals(linearDelivery("Issue", "remove", linearIssue));
    const trashed = linearResourceSignals(
      linearDelivery("Issue", "update", { ...linearIssue, trashed: true }),
    );

    expect(removed).toStrictEqual([{ _tag: "tombstone", externalRef: "linear:issue:ABC-123" }]);
    expect(trashed).toStrictEqual(removed);
  });

  it("refreshes an issue whose trashed flag was cleared", () => {
    const signals = linearResourceSignals(
      linearDelivery("Issue", "update", { ...linearIssue, trashed: false }),
    );

    expect(signals).toStrictEqual([{ _tag: "refresh", externalRef: "linear:issue:ABC-123" }]);
  });

  it("refreshes a project and everything filed under it", () => {
    const updated = linearResourceSignals(linearDelivery("Project", "update", linearProject));
    const removed = linearResourceSignals(linearDelivery("Project", "remove", linearProject));

    expect(updated).toStrictEqual([
      { _tag: "refresh", externalRef: "linear:project:8ab4c19fd2e1" },
      { _tag: "refreshByLinearProject", projectId: linearProject.id },
    ]);
    expect(removed).toStrictEqual([
      { _tag: "tombstone", externalRef: "linear:project:8ab4c19fd2e1" },
      { _tag: "refreshByLinearProject", projectId: linearProject.id },
    ]);
  });

  it("refreshes everything a cycle delivery touches", () => {
    const updated = linearResourceSignals(linearDelivery("Cycle", "update", linearCycle));
    const removed = linearResourceSignals(linearDelivery("Cycle", "remove", linearCycle));

    expect(updated).toStrictEqual([{ _tag: "refreshByLinearCycle", cycleId: linearCycle.id }]);
    expect(removed).toStrictEqual(updated);
  });

  it("refreshes the issues a changed label is on", () => {
    const updated = linearResourceSignals(linearDelivery("IssueLabel", "update", linearLabel));
    const removed = linearResourceSignals(linearDelivery("IssueLabel", "remove", linearLabel));
    const created = linearResourceSignals(linearDelivery("IssueLabel", "create", linearLabel));

    expect(updated).toStrictEqual([{ _tag: "refreshByLinearLabel", labelId: "label_1" }]);
    expect(removed).toStrictEqual(updated);
    expect(created).toStrictEqual([]);
  });

  it("refreshes the issue a comment was left on", () => {
    const signals = linearResourceSignals(linearDelivery("Comment", "create", linearComment));

    expect(signals).toStrictEqual([{ _tag: "refresh", externalRef: "linear:issue:ABC-123" }]);
  });

  it("stays quiet for a comment with no parent issue and for a type it does not read", () => {
    const orphan = linearResourceSignals(
      linearDelivery("Comment", "create", { ...linearComment, issue: null }),
    );
    const document = linearResourceSignals(
      decodeLinear({
        ...linearEnvelope,
        type: "Reaction",
        action: "create",
        data: {
          createdAt: "2026-09-22T09:00:00.000Z",
          emoji: "+1",
          id: "reaction_1",
          updatedAt: "2026-09-22T09:00:00.000Z",
        },
      }),
    );

    expect(orphan).toStrictEqual([]);
    expect(document).toStrictEqual([]);
  });

  it("stays quiet for a Linear type this build does not model", () => {
    const signals = linearResourceSignals(
      decodeLinear({ type: "Sprint", action: "create" }) as never,
    );

    expect(signals).toStrictEqual([]);
  });
});

describe("connectorResourcePrefixMatches", () => {
  it("matches only at a reference boundary", () => {
    expect(
      connectorResourcePrefixMatches(
        "github:repo:reintersect/reintersect",
        "github:repo:reintersect/reintersect",
      ),
    ).toBe(true);
    expect(
      connectorResourcePrefixMatches(
        "github:repo:reintersect/reintersect-agent-plugins",
        "github:repo:reintersect/reintersect",
      ),
    ).toBe(false);
    expect(
      connectorResourcePrefixMatches(
        "https://github.com/reintersect/reintersect/pull/12",
        "https://github.com/reintersect/reintersect",
      ),
    ).toBe(true);
    expect(
      connectorResourcePrefixMatches(
        "https://github.com/reintersect/reintersect2/pull/12",
        "https://github.com/reintersect/reintersect",
      ),
    ).toBe(false);
  });
});

describe("connectorResourceRewritePrefix", () => {
  it("rewrites a boundary match and leaves everything else alone", () => {
    expect(
      connectorResourceRewritePrefix({
        from: "github:pr:reintersect/rei",
        to: "github:pr:reintersect/reintersect",
        value: "github:pr:reintersect/rei#12",
      }),
    ).toBe("github:pr:reintersect/reintersect#12");
    expect(
      connectorResourceRewritePrefix({
        from: "github:pr:reintersect/rei",
        to: "github:pr:reintersect/reintersect",
        value: "github:pr:reintersect/reindeer#12",
      }),
    ).toBe("github:pr:reintersect/reindeer#12");
  });
});
