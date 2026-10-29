import type { ConnectorResourceRecord } from "@reintersect/effect/schema";
import type { ReferenceContextRecordInput } from "#referenceContext/types";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { ExternalReferenceDetails } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";
import { REFERENCE_CONTEXT_ITEM_TEXT_MAX_CHARS } from "#referenceContext/config";
import { kindLabelOf, recordProjectionOf, referenceKindOf } from "#referenceContext/projection";

const EXCERPT_MAX_CHARS = 1200;
const HOST_TEAM = "team-product";
const FIXTURES = join(
  dirname(createRequire(import.meta.url).resolve("@reintersect/effect/referenceLines")),
  "fixtures",
);

const decodeDetails = Schema.decodeUnknownSync(ExternalReferenceDetails);

const fixture = (name: string, overrides: Record<string, unknown> = {}) => {
  const { details } = JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8"));

  return decodeDetails({ ...details, ...overrides });
};

const RECORD: ConnectorResourceRecord = {
  provider: "Github",
  externalRef: "github:pr:reintersect/reintersect#1712",
  url: "https://github.com/reintersect/reintersect/pull/1712",
  title: "Allow the Linear search menu to shrink",
  description: "",
  state: null,
  authorLogin: null,
  authorName: null,
  authorAvatarUrl: null,
  externalCreatedAt: null,
  externalUpdatedAt: null,
  details: null,
  syncedAt: new Date("2026-09-25T10:00:00Z"),
};

const input = (overrides: Partial<ReferenceContextRecordInput>): ReferenceContextRecordInput => ({
  body: Option.none(),
  details: undefined,
  host: { connected: false, teamId: HOST_TEAM },
  nodeTitle: null,
  record: RECORD,
  ...overrides,
});

const project = (name: string, overrides: Record<string, unknown> = {}) =>
  recordProjectionOf(input({ details: fixture(name, overrides) }));

describe("recordProjectionOf for GitHub", () => {
  it("projects a merged pull request with a capped description", () => {
    const projection = project("15-pr-merged", { description: "x".repeat(5000) });

    expect(projection).toMatchObject({
      kind: "pull_request",
      kindLabel: "pull request",
      sourceLabel: "GitHub",
      title: "Allow the Linear search menu to shrink below its default minimum",
      quotable: false,
    });
    expect(projection.facts).toEqual([
      "repository: reintersect/reintersect",
      "state: merged",
      "review: approved",
      "labels: editor",
      "author: brunostjohn",
      "base branch: dev",
      "head branch: rei-fancy-links",
    ]);
    expect(projection.text).toHaveLength(EXCERPT_MAX_CHARS);
  });

  it("names a draft pull request and omits a missing review decision", () => {
    const { facts, text } = project("17-pr-draft-checks-running");

    expect(facts).toContain("state: draft");
    expect(facts.some((fact) => fact.startsWith("review:"))).toBe(false);
    expect(text).toBeNull();
  });

  it("projects a failed run with its failed step and no long sha", () => {
    const projection = project("06-run-failure-step");

    expect(projection.kind).toBe("run");
    expect(projection.facts).toEqual([
      "workflow: CI",
      "branch: rei-fancy-links",
      "result: failure",
      "failed step: Run unit tests",
    ]);
    expect(projection.text).toBeNull();
  });

  it("projects a failed job", () => {
    expect(project("13-job-failed").facts).toEqual([
      "job: Unit tests",
      "workflow: CI",
      "result: failure",
      "failed step: Typecheck",
    ]);
  });

  it("projects a closed issue with its state reason and body excerpt", () => {
    const projection = project("26-issue-closed-not-planned", {
      description: "Flashes on first paint.",
    });

    expect(projection.kind).toBe("issue");
    expect(projection.facts).toEqual([
      "repository: reintersect/reintersect",
      "state: closed, not planned",
      "author: mirachen",
    ]);
    expect(projection.text).toBe("Flashes on first paint.");
  });

  it("projects a repository with its readme excerpt", () => {
    const projection = project("46-github-repository", { readmeExcerpt: "r".repeat(3000) });

    expect(projection.kind).toBe("repository");
    expect(projection.facts).toEqual([
      "description: The Reintersect monorepo",
      "language: TypeScript",
    ]);
    expect(projection.text).toHaveLength(EXCERPT_MAX_CHARS);
  });

  it("projects a file by path and language", () => {
    const details = decodeDetails({
      provider: "github",
      kind: "file",
      identifier: "reintersect/reintersect:src/index.ts",
      url: "https://github.com/reintersect/reintersect/blob/dev/src/index.ts",
      title: "index.ts",
      description: null,
      owner: "reintersect",
      repo: "reintersect",
      path: "src/index.ts",
      ref: "dev",
      sha: null,
      size: 120,
      language: "TypeScript",
      htmlUrl: null,
    });

    expect(recordProjectionOf(input({ details }))).toMatchObject({
      kind: "file",
      facts: ["path: src/index.ts", "language: TypeScript"],
      text: null,
    });
  });
});

describe("recordProjectionOf for Linear", () => {
  it("projects an issue with cycle, priority and due date", () => {
    const projection = recordProjectionOf(
      input({
        details: fixture("28-linear-issue-overdue-in-cycle", { description: "Ship it." }),
        record: { ...RECORD, provider: "Linear" },
      }),
    );

    expect(projection).toMatchObject({
      kind: "linear_issue",
      kindLabel: "issue",
      sourceLabel: "Linear",
      text: "Ship it.",
      quotable: false,
    });
    expect(projection.facts).toEqual([
      expect.stringMatching(/^identifier: /u),
      "status: In Progress",
      "assignee: Bruno St John",
      "project: Fancy links",
      "cycle: cycle 42",
      "priority: High",
      "due date: 2026-09-22",
    ]);
  });

  it("projects a project with progress and dates", () => {
    const projection = project("35-linear-project-on-track");

    expect(projection).toMatchObject({ kind: "linear_project", title: "Fancy links", text: null });
    expect(projection.facts).toEqual([
      "state: started",
      "progress: 40% done",
      "start date: 2026-09-01",
      "target date: 2026-10-12",
      "lead: Bruno St John",
    ]);
  });

  it("projects a cycle with progress and dates", () => {
    const projection = project("40-linear-cycle-running");

    expect(projection).toMatchObject({ kind: "linear_cycle", title: "Cycle 42", text: null });
    expect(projection.facts).toEqual([
      "team: Reintersect",
      "progress: 66% done",
      "starts: 2026-09-21",
      "ends: 2026-09-28",
    ]);
  });
});

describe("recordProjectionOf for Granola and the web", () => {
  it("projects meeting notes as quotable, capped source text", () => {
    const projection = recordProjectionOf(
      input({
        details: fixture("49-granola-note", {
          description: `## Decisions\n- **Ship** the blocks\n${"n".repeat(7000)}`,
          attendees: [{ name: "Mira Chen" }, { name: null }, { name: "Bruno St John" }],
          folderNames: ["Links"],
        }),
        record: { ...RECORD, provider: "Granola" },
      }),
    );

    expect(projection).toMatchObject({
      kind: "meeting_notes",
      kindLabel: "meeting notes",
      sourceLabel: "Granola",
      quotable: true,
    });
    expect(projection.facts).toEqual([
      "date: 2026-09-25",
      "attendees: Mira Chen, Bruno St John",
      "folder: Links",
    ]);
    expect(projection.text?.startsWith("Decisions\nShip the blocks\n")).toBe(true);
    expect(projection.text).toHaveLength(REFERENCE_CONTEXT_ITEM_TEXT_MAX_CHARS);
  });

  it("projects a web page body as quotable text", () => {
    const projection = recordProjectionOf(
      input({
        body: Option.some({ source: "firecrawl", text: `# Runes\n\n${"w".repeat(9000)}` }),
        details: fixture("48-web-page"),
        record: { ...RECORD, provider: "Web" },
      }),
    );

    expect(projection).toMatchObject({
      kind: "web_page",
      kindLabel: "web page",
      sourceLabel: "Svelte",
      quotable: true,
    });
    expect(projection.facts).toEqual(["site: Svelte", "published: 2023-09-20"]);
    expect(projection.text?.startsWith("Runes\n")).toBe(true);
    expect(projection.text).toHaveLength(REFERENCE_CONTEXT_ITEM_TEXT_MAX_CHARS);
  });

  it("falls back to the description without a body and is not quotable", () => {
    const projection = recordProjectionOf(
      input({
        details: fixture("48-web-page", { siteName: null }),
        record: { ...RECORD, provider: "Web" },
      }),
    );

    expect(projection).toMatchObject({
      sourceLabel: "svelte.dev",
      text: "Rethinking rethinking reactivity",
      quotable: false,
    });
  });
});

describe("recordProjectionOf for Reintersect", () => {
  const post = fixture("43-reintersect-post-settled", { description: "The plan for links." });
  const record = { ...RECORD, provider: "Reintersect" as const, title: "Link previews plan" };

  describe("a message", () => {
    const message = decodeDetails({
      provider: "reintersect",
      kind: "message",
      identifier: "message_1",
      url: "https://app.reintersect.com/circles/product#chat-message_1",
      title: "Drain the queue before deploying.",
      description: null,
      access: "full",
      circleId: HOST_TEAM,
      circleName: "Product",
      circleSlug: "product",
      circleEmoji: null,
      authorMemberId: "member_1",
      authorName: "Mira Chen",
      createdAt: "2026-09-25T10:00:00.000Z",
    });
    const messageRecord = {
      ...record,
      externalRef: "reintersect:message:message_1",
      title: "Message",
    };

    it.each([false, true])(
      "projects authored message context when connected is %s",
      (connected) => {
        expect(
          recordProjectionOf(
            input({
              details: message,
              host: { connected, teamId: HOST_TEAM },
              linked: { teamId: HOST_TEAM, sharedWithTeamIds: [] },
              record: messageRecord,
            }),
          ),
        ).toEqual({
          kind: "message",
          kindLabel: "message",
          sourceLabel: "Reintersect",
          title: "Drain the queue before deploying.",
          facts: ["circle: Product", "author: Mira Chen", "sent: 2026-09-25"],
          text: "Drain the queue before deploying.",
          quotable: false,
        });
      },
    );

    it.each([
      { name: "another circle", linked: { teamId: "another-circle", sharedWithTeamIds: [] } },
      { name: "an unknown source", linked: undefined },
      { name: "a connection without a live copy", linked: { teamId: null, sharedWithTeamIds: [] } },
    ])("withholds message metadata from $name", ({ linked }) => {
      expect(
        recordProjectionOf(input({ details: message, linked, record: messageRecord })),
      ).toEqual({
        kind: "message",
        kindLabel: "message",
        sourceLabel: "Reintersect",
        title: "Message",
        facts: [],
        text: null,
        quotable: false,
      });
    });

    it("keeps restricted message details neutral even with a same-circle link", () => {
      expect(
        recordProjectionOf(
          input({
            details: decodeDetails({ ...message, access: "restricted" }),
            linked: { teamId: HOST_TEAM, sharedWithTeamIds: [] },
            record: messageRecord,
          }),
        ),
      ).toMatchObject({ kind: "message", title: "Message", facts: [], text: null });
    });

    it("classifies an undecoded message record without exposing its cached title", () => {
      expect(
        recordProjectionOf(
          input({ record: { ...messageRecord, title: "Stale private source text" } }),
        ),
      ).toMatchObject({
        kind: "message",
        kindLabel: "message",
        title: "Message",
        facts: [],
        text: null,
      });
    });
  });

  it("projects a conversation from the same circle", () => {
    const projection = recordProjectionOf(
      input({ details: post, linked: { teamId: HOST_TEAM, sharedWithTeamIds: [] }, record }),
    );

    expect(projection).toMatchObject({
      kind: "conversation",
      kindLabel: "conversation",
      sourceLabel: "Reintersect",
      title: "Link previews plan",
      text: "The plan for links.",
      quotable: false,
    });
    expect(projection.facts).toEqual([
      "circle: Product",
      "author: Mira Chen",
      "settled: Ship live state lines behind the links flag",
    ]);
  });

  it("projects a conversation shared with the host circle", () => {
    const projection = recordProjectionOf(
      input({
        details: post,
        linked: { teamId: "team-other", sharedWithTeamIds: [HOST_TEAM] },
        record,
      }),
    );

    expect(projection.title).toBe("Link previews plan");
  });

  it.each([
    { name: "another circle", linked: { teamId: "team-other", sharedWithTeamIds: ["team-x"] } },
    { name: "an unknown circle", linked: undefined },
  ])("withholds a conversation from $name", ({ linked }) => {
    expect(recordProjectionOf(input({ details: post, linked, record }))).toEqual({
      kind: "conversation",
      kindLabel: "conversation",
      sourceLabel: "Reintersect",
      title: "Conversation",
      facts: [],
      text: null,
      quotable: false,
    });
  });

  it("withholds restricted details even from the same circle", () => {
    const projection = recordProjectionOf(
      input({
        details: fixture("45-reintersect-restricted"),
        linked: { teamId: HOST_TEAM, sharedWithTeamIds: [] },
        record,
      }),
    );

    expect(projection).toMatchObject({ title: "Conversation", facts: [], text: null });
  });

  it("withholds an undecoded record from another circle", () => {
    const projection = recordProjectionOf(
      input({
        linked: { teamId: "team-other", sharedWithTeamIds: [] },
        record: { ...record, externalRef: "reintersect:decision:cm8decision01" },
      }),
    );

    expect(projection).toMatchObject({ kind: "decision", title: "Decision", facts: [] });
  });

  describe("a call", () => {
    const call = decodeDetails({
      provider: "reintersect",
      kind: "call",
      identifier: "cm8call01",
      url: "https://app.reintersect.com/circles/product/conversation/cm8post01/call/cm8call01",
      title: "Pricing review",
      description: null,
      access: "full",
      postId: "cm8post01",
      circleId: "cm8circle01",
    });

    it("keeps a call from the same circle to its title, since the record holds ids only", () => {
      expect(
        recordProjectionOf(
          input({
            details: call,
            linked: { teamId: HOST_TEAM, sharedWithTeamIds: [] },
            record,
          }),
        ),
      ).toEqual({
        kind: "call",
        kindLabel: "call",
        sourceLabel: "Reintersect",
        title: "Pricing review",
        facts: [],
        text: null,
        quotable: false,
      });
    });

    it("withholds a call from another circle", () => {
      expect(
        recordProjectionOf(
          input({
            details: call,
            linked: { teamId: "team-other", sharedWithTeamIds: [] },
            record,
          }),
        ),
      ).toMatchObject({ kind: "call", title: "Call", facts: [], text: null });
    });

    it("names an undecoded call record by its ref", () => {
      expect(
        recordProjectionOf(
          input({
            linked: { teamId: "team-other", sharedWithTeamIds: [] },
            record: { ...record, externalRef: "reintersect:call:cm8call01" },
          }),
        ),
      ).toMatchObject({ kind: "call", title: "Call" });
    });
  });

  it("projects a decision outcome and an agent chat summary", () => {
    const linked = { teamId: HOST_TEAM, sharedWithTeamIds: [] };
    const decision = decodeDetails({
      provider: "reintersect",
      kind: "decision",
      identifier: "cm8decision01",
      url: "https://app.reintersect.com/circles/product/posts/cm8post01#decision-cm8decision01",
      title: "Ship live state lines behind the links flag",
      description: null,
      access: "full",
      postId: "cm8post01",
      circleId: "cm8circle01",
      status: "current",
      outcome: "Live state lines ship behind the links flag.",
      ownerMemberIds: ["cm8member01"],
      ownerNames: ["Mira Chen"],
      resolvedByName: "Bruno St John",
      decidedAt: "2026-09-24T16:00:00.000Z",
    });
    const agent = decodeDetails({
      provider: "reintersect",
      kind: "agent",
      identifier: "cm8agent01",
      url: "https://app.reintersect.com/agent/cm8agent01",
      title: "Links research",
      description: null,
      access: "full",
      summary: "Compared crawlers for link previews.",
      lastActivityAt: null,
      ownerMemberId: "cm8member01",
      messageCount: 4,
    });

    expect(recordProjectionOf(input({ details: decision, linked, record }))).toMatchObject({
      kind: "decision",
      facts: [
        "status: current",
        "owners: Mira Chen",
        "decided by: Bruno St John",
        "decided on: 2026-09-24",
      ],
      text: "Live state lines ship behind the links flag.",
    });
    expect(recordProjectionOf(input({ details: agent, linked, record }))).toMatchObject({
      kind: "agent_chat",
      kindLabel: "agent chat",
      facts: [],
      text: "Compared crawlers for link previews.",
    });
  });
});

describe("recordProjectionOf for a story, a person and a circle", () => {
  const record = { ...RECORD, provider: "Reintersect" as const, title: "Story" };
  const story = decodeDetails({
    provider: "reintersect",
    kind: "story",
    identifier: "story_1",
    url: "https://app.reintersect.com/stories/story_1",
    title: "Acquisition shortlist",
    description: null,
    access: "full",
    emoji: null,
    phase: "doing",
    whereStands: "Legal signs off on Friday.",
    lastActivityAt: "2026-10-20T09:00:00.000Z",
    dismissed: false,
    archived: true,
  });
  const person = decodeDetails({
    provider: "reintersect",
    kind: "person",
    identifier: "member_1",
    url: "https://app.reintersect.com/people/member_1",
    title: "Mira Chen",
    description: null,
    access: "full",
    memberId: "member_1",
    subtitle: "Design lead",
  });
  const circle = decodeDetails({
    provider: "reintersect",
    kind: "circle",
    identifier: "secret-board",
    url: "https://app.reintersect.com/circles/secret-board",
    title: "Secret board",
    description: "Where the board meets",
    access: "full",
    circleId: "team-board",
    circleSlug: "secret-board",
    circleEmoji: null,
    visibility: "private",
    external: false,
  });

  it.each([
    { details: story, kind: "story", title: "Story" },
    { details: person, kind: "person", title: "Person" },
    { details: circle, kind: "circle", title: "Circle" },
  ])("withholds a $kind the host can't be shown to its label", ({ details, kind, title }) => {
    const projection = recordProjectionOf(input({ details, record }));

    expect(projection).toEqual({
      kind,
      kindLabel: kind,
      sourceLabel: "Reintersect",
      title,
      facts: [],
      text: null,
      quotable: false,
    });
    expect(JSON.stringify(projection)).not.toMatch(/Acquisition|Legal|Mira|Design|board/);
  });

  it.each([
    { externalRef: "reintersect:story:story_1", kind: "story", title: "Story" },
    { externalRef: "reintersect:person:member_1", kind: "person", title: "Person" },
    { externalRef: "reintersect:circle:eng", kind: "circle", title: "Circle" },
  ])("names an undecoded $kind record by its ref", ({ externalRef, kind, title }) => {
    expect(recordProjectionOf(input({ record: { ...record, externalRef } }))).toMatchObject({
      kind,
      title,
      facts: [],
    });
  });

  it("reads a story's standing only when the host can read the story", () => {
    expect(
      recordProjectionOf(
        input({ details: story, linked: { teamId: HOST_TEAM, sharedWithTeamIds: [] }, record }),
      ),
    ).toMatchObject({
      kind: "story",
      title: "Acquisition shortlist",
      facts: ["phase: doing", "archived: yes", "last activity: 2026-10-20"],
      text: "Legal signs off on Friday.",
    });
  });

  it("reads a person's role and a circle's description only when the host can read them", () => {
    const linked = { teamId: HOST_TEAM, sharedWithTeamIds: [] };

    expect(recordProjectionOf(input({ details: person, linked, record }))).toMatchObject({
      kind: "person",
      title: "Mira Chen",
      facts: ["role: Design lead"],
      text: null,
    });
    expect(recordProjectionOf(input({ details: circle, linked, record }))).toMatchObject({
      kind: "circle",
      title: "Secret board",
      facts: ["visibility: private"],
      text: "Where the board meets",
    });
  });
});

describe("recordProjectionOf without decoded details", () => {
  it("yields a title-only projection from the record", () => {
    expect(recordProjectionOf(input({}))).toEqual({
      kind: "pull_request",
      kindLabel: "pull request",
      sourceLabel: "GitHub",
      title: "Allow the Linear search menu to shrink",
      facts: [],
      text: null,
      quotable: false,
    });
  });

  it("labels an undecoded web record by its host", () => {
    const projection = recordProjectionOf(
      input({
        record: {
          ...RECORD,
          provider: "Web",
          externalRef: "web:https://svelte.dev/blog/runes",
          url: "https://svelte.dev/blog/runes",
        },
      }),
    );

    expect(projection).toMatchObject({ kind: "web_page", sourceLabel: "svelte.dev" });
  });

  it("keeps an app reference to its title and host", () => {
    const url = "https://vercel.com/acme/web/dpl_9fJ2kQ";
    const details = decodeDetails({
      provider: "integration",
      appId: "cm8x2k1v40000abcd1234efgh",
      kind: "deployment",
      externalId: "dpl_9fJ2kQ",
      identifier: "cm8x2k1v40000abcd1234efgh:deployment:dpl_9fJ2kQ",
      url,
      title: "Production deploy",
      description: "Deployed main to production.",
      access: "granted",
      summary: "Deployed main to production.",
    });
    const record = {
      ...RECORD,
      provider: "Integration" as const,
      externalRef: "integration:cm8x2k1v40000abcd1234efgh:deployment:dpl_9fJ2kQ",
      url,
    };

    expect(recordProjectionOf(input({ details, record }))).toEqual({
      kind: "integration_item",
      kindLabel: "integration item",
      sourceLabel: "vercel.com",
      title: "Production deploy",
      facts: [],
      text: null,
      quotable: false,
    });
    expect(recordProjectionOf(input({ record }))).toMatchObject({
      kind: "integration_item",
      sourceLabel: "vercel.com",
    });
  });
});

describe("referenceKindOf and kindLabelOf", () => {
  it("maps a workflow to a run and labels kinds in plain words", () => {
    expect(referenceKindOf(fixture("47-github-workflow"))).toBe("run");
    expect(referenceKindOf(fixture("49-granola-note"))).toBe("meeting_notes");
    expect(kindLabelOf("agent_chat")).toBe("agent chat");
    expect(kindLabelOf("call")).toBe("call");
    expect(kindLabelOf("message")).toBe("message");
    expect(kindLabelOf("story")).toBe("story");
    expect(kindLabelOf("person")).toBe("person");
    expect(kindLabelOf("circle")).toBe("circle");
  });
});

describe("recordProjectionOf in a connected circle", () => {
  const connected = { connected: true, teamId: HOST_TEAM };

  it.each([
    { name: "a GitHub pull request", details: "15-pr-merged", provider: "Github" as const },
    {
      name: "a Linear issue",
      details: "28-linear-issue-overdue-in-cycle",
      provider: "Linear" as const,
    },
    { name: "a Granola note", details: "49-granola-note", provider: "Granola" as const },
  ])(
    "reads nothing synced from $name and keeps the message's own title",
    ({ details, provider }) => {
      const projection = recordProjectionOf(
        input({
          details: fixture(details, { description: "Private synced body." }),
          host: connected,
          nodeTitle: "The title the message carries",
          record: { ...RECORD, provider, title: "A synced title from the workspace" },
        }),
      );

      expect(projection).toMatchObject({
        facts: [],
        quotable: false,
        text: null,
        title: "The title the message carries",
      });
      expect(JSON.stringify(projection)).not.toContain("Private synced body.");
      expect(JSON.stringify(projection)).not.toContain("synced title");
    },
  );

  it("falls back to the kind when the message carries no title", () => {
    const projection = recordProjectionOf(
      input({ details: fixture("15-pr-merged"), host: connected }),
    );

    expect(projection).toMatchObject({ kind: "pull_request", title: "Pull request", facts: [] });
  });

  it("keeps a public web page's body and quote", () => {
    const projection = recordProjectionOf(
      input({
        body: Option.some({ source: "readability", text: "Runes make state explicit." }),
        details: fixture("48-web-page"),
        host: connected,
        record: { ...RECORD, provider: "Web" },
      }),
    );

    expect(projection).toMatchObject({
      kind: "web_page",
      text: "Runes make state explicit.",
      quotable: true,
    });
  });

  it("drops a shared conversation's generated summary and keeps its facts", () => {
    const projection = recordProjectionOf(
      input({
        details: fixture("43-reintersect-post-settled", { description: "A generated summary." }),
        host: connected,
        linked: { teamId: HOST_TEAM, sharedWithTeamIds: [] },
        record: { ...RECORD, provider: "Reintersect", title: "Link previews plan" },
      }),
    );

    expect(projection).toMatchObject({ kind: "conversation", text: null });
    expect(projection.facts).toEqual([
      "circle: Product",
      "author: Mira Chen",
      "settled: Ship live state lines behind the links flag",
    ]);
  });

  it("withholds a conversation the connection does not carry", () => {
    const projection = recordProjectionOf(
      input({
        details: fixture("43-reintersect-post-settled"),
        host: connected,
        linked: { teamId: null, sharedWithTeamIds: [] },
        record: { ...RECORD, provider: "Reintersect", title: "Link previews plan" },
      }),
    );

    expect(projection).toEqual({
      facts: [],
      kind: "conversation",
      kindLabel: "conversation",
      quotable: false,
      sourceLabel: "Reintersect",
      text: null,
      title: "Conversation",
    });
  });
});
