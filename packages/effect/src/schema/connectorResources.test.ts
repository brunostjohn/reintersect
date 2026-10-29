import { Array, Either, Order, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { linearStateColor } from "./connectorEvents";
import {
  CONNECTOR_RESOURCE_DETAILS_VERSION,
  ConnectorResourceDetailsSchema,
  ConnectorResourceGithubPullRequestDetailsSchema,
  ConnectorResourceLinearIssueDetailsSchema,
  connectorResourceLabel,
  connectorResourceRefDetails,
  REINTERSECT_REFERENCE_LABELS,
  ReintersectReferenceKindSchema,
} from "./connectorResources";

const decode = Schema.decodeUnknownEither(ConnectorResourceDetailsSchema);

describe("ConnectorResourceLinearDetailsSchema", () => {
  it("keeps the workflow state type and the colour Linear paints it", () => {
    const decoded = decode({
      _tag: "linear",
      issueId: "issue-1",
      identifier: "REI-584",
      stateType: "triage",
      stateColor: "#FC7840",
    });

    expect(Either.getOrThrow(decoded)).toStrictEqual({
      _tag: "linear",
      kind: "issue",
      issueId: "issue-1",
      identifier: "REI-584",
      stateType: "triage",
      stateColor: "#FC7840",
    });
  });

  it("decodes a row stored before the colour existed", () => {
    expect(decode({ _tag: "linear", stateType: "backlog" })._tag).toBe("Right");
  });

  it("refuses a colour that is not a hex string", () => {
    expect(decode({ _tag: "linear", stateType: "started", stateColor: "orange" })._tag).toBe(
      "Left",
    );
    expect(decode({ _tag: "linear", stateType: "started", stateColor: "#ff88" })._tag).toBe("Left");
  });

  it("builds details with a colour", () => {
    expect(
      ConnectorResourceLinearIssueDetailsSchema.make({
        stateType: "completed",
        stateColor: "#5e6ad2",
      }),
    ).toStrictEqual({
      _tag: "linear",
      kind: "issue",
      stateType: "completed",
      stateColor: "#5e6ad2",
    });
  });

  it("keeps the planning fields a synced issue carries", () => {
    const decoded = decode({
      _tag: "linear",
      kind: "issue",
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      identifier: "REI-584",
      teamName: "Reintersect",
      priorityLabel: "High",
      projectId: "project_1",
      projectName: "Wave one",
      projectUrl: "https://linear.app/reintersect/project/p1",
      cycle: {
        id: "cycle_1",
        name: "Cycle 12",
        number: 12,
        startsAt: "2026-09-01T00:00:00.000Z",
        endsAt: "2026-09-15T00:00:00.000Z",
      },
      labels: ["bug"],
      issueLabels: [{ id: "label_1", name: "bug", color: "#eb5757" }],
      assigneeId: "user_1",
      estimate: 3,
      dueDate: "2026-10-01",
      parentIdentifier: "REI-100",
      previousIdentifiers: ["OLD-89"],
      archivedAt: null,
      trashed: false,
      createdAt: "2026-09-01T08:00:00.000Z",
      updatedAt: "2026-09-10T12:00:00.000Z",
    });

    expect(Either.getOrThrow(decoded)).toMatchObject({
      kind: "issue",
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      issueLabels: [{ id: "label_1", name: "bug", color: "#eb5757" }],
      labels: ["bug"],
    });
  });

  it("reads the project, cycle and comment kinds back", () => {
    expect(
      Either.getOrThrow(
        decode({ _tag: "linear", kind: "project", projectId: "project_1", teams: ["Reintersect"] }),
      ),
    ).toMatchObject({ kind: "project", projectId: "project_1" });
    expect(
      Either.getOrThrow(decode({ _tag: "linear", kind: "cycle", cycleId: "cycle_1", number: 12 })),
    ).toMatchObject({ kind: "cycle", number: 12 });
    expect(
      Either.getOrThrow(
        decode({ _tag: "linear", kind: "comment", commentId: "comment_1", body: "Looks good" }),
      ),
    ).toMatchObject({ kind: "comment", commentId: "comment_1" });
  });
});

describe("ConnectorResourceGithubDetailsSchema", () => {
  it("reads a row written before the kind existed as a pull request", () => {
    expect(
      Either.getOrThrow(
        decode({ _tag: "github", repositoryFullName: "acme/repo", number: 12, merged: true }),
      ),
    ).toStrictEqual({
      _tag: "github",
      kind: "pull_request",
      repositoryFullName: "acme/repo",
      number: 12,
      merged: true,
    });
  });

  it("keeps every other kind out of the pull request member", () => {
    expect(
      Either.getOrThrow(decode({ _tag: "github", kind: "run", runId: 123, attempt: 2 })),
    ).toMatchObject({ kind: "run", runId: 123 });
    expect(
      Either.getOrThrow(decode({ _tag: "github", kind: "job", runId: 123, jobId: 456 })),
    ).toMatchObject({ kind: "job", jobId: 456 });
    expect(
      Either.getOrThrow(decode({ _tag: "github", kind: "repository", archived: true })),
    ).toMatchObject({ kind: "repository", archived: true });
    expect(
      Either.getOrThrow(decode({ _tag: "github", kind: "workflow", workflowId: "ci.yml" })),
    ).toMatchObject({ kind: "workflow", workflowId: "ci.yml" });
    expect(decode({ _tag: "github", kind: "milestone" })._tag).toBe("Left");
  });

  it("keeps the review and diff fields a synced pull request carries", () => {
    const decoded = decode({
      _tag: "github",
      kind: "pull_request",
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      additions: 30,
      deletions: 2,
      changedFiles: 3,
      checks: { runUrl: null, total: 4, failing: 1, running: 0 },
      reviewDecision: "approved",
      reviewers: [{ login: "reviewer_a", state: "approved" }],
      requestedReviewers: ["reviewer_pending"],
      labels: [{ name: "bug", color: "eb5757" }],
      milestone: "Wave one",
      mergeableState: "clean",
      headSha: "a".repeat(40),
      commentCount: 3,
    });

    expect(Either.getOrThrow(decoded)).toMatchObject({
      kind: "pull_request",
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
    });
    expect(decode({ _tag: "github", kind: "pull_request", reviewDecision: "vibes" })._tag).toBe(
      "Left",
    );
  });

  it("builds pull request details without a kind of its own", () => {
    expect(
      ConnectorResourceGithubPullRequestDetailsSchema.make({ repositoryFullName: "acme/repo" }),
    ).toStrictEqual({
      _tag: "github",
      kind: "pull_request",
      repositoryFullName: "acme/repo",
    });
  });
});

describe("ConnectorResourceGranolaDetailsSchema", () => {
  it("keeps the meeting fields and still reads a row without them", () => {
    expect(
      Either.getOrThrow(
        decode({
          _tag: "granola",
          version: CONNECTOR_RESOURCE_DETAILS_VERSION,
          noteId: "not_1d3tmYTlCICgjy",
          documentId: "b383cc51-5acb-4218-81ce-b4ad668881e1",
          folderIds: ["folder_1"],
          folderNames: ["Team"],
          attendees: [{ name: "Bruno St John", email: "bruno@example.com" }, { name: null }],
          calendarTitle: "Weekly sync",
          startedAt: "2026-09-17T09:00:00Z",
          durationMinutes: 30,
          transcriptAvailable: true,
        }),
      ),
    ).toMatchObject({
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      durationMinutes: 30,
      transcriptAvailable: true,
    });
    expect(
      Either.getOrThrow(decode({ _tag: "granola", noteId: "not_1d3tmYTlCICgjy", folderIds: [] })),
    ).toStrictEqual({ _tag: "granola", noteId: "not_1d3tmYTlCICgjy", folderIds: [] });
  });
});

describe("linearStateColor", () => {
  it("passes a three or six digit hex through in either case", () => {
    expect(linearStateColor("#5e6ad2")).toBe("#5e6ad2");
    expect(linearStateColor("#5E6AD2")).toBe("#5E6AD2");
    expect(linearStateColor("#abc")).toBe("#abc");
  });

  it("drops anything Linear sends that is not a hex colour", () => {
    expect(linearStateColor("rgb(94, 106, 210)")).toBeUndefined();
    expect(linearStateColor("5e6ad2")).toBeUndefined();
    expect(linearStateColor("")).toBeUndefined();
    expect(linearStateColor(null)).toBeUndefined();
    expect(linearStateColor(undefined)).toBeUndefined();
  });
});

describe("ConnectorResourceWebDetailsSchema", () => {
  it("keeps the crawl fields and reads a pending row with only the identity", () => {
    const stored = {
      _tag: "web",
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      webPageId: "web_page_1",
      host: "example.com",
      crawlStatus: "ready",
      siteName: "Example",
      ogType: "article",
      lang: "en",
      contentType: "text/html",
      canonicalUrl: "https://example.com/a",
      finalUrl: "https://example.com/a",
      publishedAt: "2026-09-20T00:00:00.000Z",
      image: { key: "links/images/abc", width: 1200, height: 630 },
      favicon: { id: "favicon_1", key: "links/favicons/example.com" },
      failure: null,
      fetchedAt: "2026-09-21T00:00:00.000Z",
    };

    expect(Either.getOrThrow(decode(stored))).toStrictEqual(stored);
    expect(
      Either.getOrThrow(
        decode({
          _tag: "web",
          webPageId: "web_page_1",
          host: "example.com",
          crawlStatus: "pending",
        }),
      ),
    ).toStrictEqual({
      _tag: "web",
      webPageId: "web_page_1",
      host: "example.com",
      crawlStatus: "pending",
    });
  });

  it("refuses a row without a crawl status or with an unknown failure", () => {
    expect(decode({ _tag: "web", webPageId: "web_page_1", host: "example.com" })._tag).toBe("Left");
    expect(
      decode({
        _tag: "web",
        webPageId: "web_page_1",
        host: "example.com",
        crawlStatus: "failed",
        failure: "exploded",
      })._tag,
    ).toBe("Left");
  });
});

describe("ConnectorResourceReintersectDetailsSchema", () => {
  it("keeps ids only", () => {
    expect(
      Either.getOrThrow(
        decode({
          _tag: "reintersect",
          kind: "decision",
          decisionId: "decision_1",
          postId: "post_1",
          circleId: "circle_1",
        }),
      ),
    ).toStrictEqual({
      _tag: "reintersect",
      kind: "decision",
      decisionId: "decision_1",
      postId: "post_1",
      circleId: "circle_1",
    });
    expect(decode({ _tag: "reintersect", kind: "team" })._tag).toBe("Left");
  });

  it("keeps a circle's slug and id", () => {
    expect(
      Either.getOrThrow(
        decode({ _tag: "reintersect", kind: "circle", circleSlug: "eng", circleId: "circle_1" }),
      ),
    ).toStrictEqual({
      _tag: "reintersect",
      kind: "circle",
      circleSlug: "eng",
      circleId: "circle_1",
    });
  });

  it("keeps a call's ids", () => {
    expect(
      Either.getOrThrow(
        decode({
          _tag: "reintersect",
          kind: "call",
          callId: "call_1",
          postId: "post_1",
          circleId: "circle_1",
        }),
      ),
    ).toStrictEqual({
      _tag: "reintersect",
      kind: "call",
      callId: "call_1",
      postId: "post_1",
      circleId: "circle_1",
    });
  });
});

describe("connectorResourceRefDetails", () => {
  it("seeds a pending web row with the host of the normalized url", () => {
    expect(
      connectorResourceRefDetails({
        provider: "Web",
        externalRef: "web:https://www.example.com/articles/links",
        url: "https://www.example.com/articles/links",
      }),
    ).toStrictEqual({ _tag: "web", webPageId: "", host: "example.com", crawlStatus: "pending" });
  });

  it.each([
    { ref: "reintersect:post:post_1", details: { kind: "post", postId: "post_1" } },
    {
      ref: "reintersect:decision:decision_1",
      details: { kind: "decision", decisionId: "decision_1" },
    },
    {
      ref: "reintersect:agent:conversation_1",
      details: { kind: "agent", conversationId: "conversation_1" },
    },
    { ref: "reintersect:call:call_1", details: { kind: "call", callId: "call_1" } },
    { ref: "reintersect:story:story_1", details: { kind: "story", storyId: "story_1" } },
    { ref: "reintersect:person:member_1", details: { kind: "person", memberId: "member_1" } },
    { ref: "reintersect:circle:eng", details: { kind: "circle", circleSlug: "eng" } },
  ])("seeds $ref with its id", ({ details, ref }) => {
    expect(
      connectorResourceRefDetails({
        provider: "Reintersect",
        externalRef: ref,
        url: "https://app.reintersect.com/acme/c/post_1",
      }),
    ).toStrictEqual({ _tag: "reintersect", ...details });
  });
});

describe("REINTERSECT_REFERENCE_LABELS", () => {
  it("names every Reintersect kind", () => {
    expect(Array.sort(Object.keys(REINTERSECT_REFERENCE_LABELS), Order.string)).toStrictEqual(
      Array.sort(ReintersectReferenceKindSchema.literals, Order.string),
    );
  });
});

describe("connectorResourceLabel", () => {
  it.each([
    { ref: "web:https://www.example.com/articles/links", label: "example.com" },
    { ref: "reintersect:post:post_1", label: "Conversation" },
    { ref: "reintersect:decision:decision_1", label: "Decision" },
    { ref: "reintersect:agent:conversation_1", label: "Agent chat" },
    { ref: "reintersect:call:call_1", label: "Call" },
    { ref: "reintersect:story:story_1", label: "Story" },
    { ref: "reintersect:person:member_1", label: "Person" },
    { ref: "reintersect:circle:eng", label: "Circle" },
  ])("names $ref $label", ({ label, ref }) => {
    expect(connectorResourceLabel(ref)).toBe(label);
  });
});
