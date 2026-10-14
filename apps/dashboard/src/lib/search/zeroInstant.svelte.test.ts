import type { SearchCategory } from "./types";
import type { CircleMembershipRow, PersonRow } from "./zeroInstant.svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toolkitLogoUrl } from "$lib/utils";
import { KEYWORD_DEBOUNCE_MS } from "./meiliQueries";
import {
  createZeroInstantSource,
  fileResultOf,
  postResultOf,
  ZERO_TITLE_QUERY_OPTIONS,
} from "./zeroInstant.svelte";

interface FakeQuery {
  name: string;
  args: { search: string; limit: number };
}

const live = $state({
  rows: {} as Record<string, unknown[]>,
  loading: [] as string[],
});

const requested: { queries: FakeQuery[]; options: unknown[] } = { queries: [], options: [] };

vi.mock("@reintersect/zero", () => ({
  queries: {
    posts: { searchTitles: (args: FakeQuery["args"]) => ({ name: "posts", args }) },
    decisions: { searchTitles: (args: FakeQuery["args"]) => ({ name: "decisions", args }) },
    ai: { searchConversations: (args: FakeQuery["args"]) => ({ name: "agents", args }) },
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => FakeQuery | undefined, options: unknown) => {
    requested.options.push(options);

    return {
      get current() {
        const active = query();

        if (active) requested.queries.push(active);

        return active ? (live.rows[active.name] ?? []) : [];
      },
      get loading() {
        const active = query();

        return active !== undefined && live.loading.includes(active.name);
      },
    };
  },
}));

const team = { id: "c1", name: "Design", slug: "design", emoji: "🎨", description: null };

const people = [
  { id: "m1", subtitle: "Designer", user: { name: "Ada Lovelace" } },
  { id: "m2", subtitle: null, user: { name: "Grace Hopper" } },
] as unknown as PersonRow[];

const circles = [
  { role: "member", team },
  { role: "member", team: { ...team, id: "c2", name: "Engineering", slug: "eng" } },
] as unknown as CircleMembershipRow[];

const mount = () => {
  const state = $state({ query: "", category: "everything" as SearchCategory, agents: true });
  const created: { source?: ReturnType<typeof createZeroInstantSource> } = {};
  const dispose = $effect.root(() => {
    created.source = createZeroInstantSource({
      query: () => state.query,
      category: () => state.category,
      agentsEnabled: () => state.agents,
      people: () => people,
      circles: () => circles,
    });
  });

  flushSync();

  if (!created.source) throw new Error("source was not created");

  return { source: created.source, state, dispose };
};

const keys = (source: ReturnType<typeof createZeroInstantSource>) =>
  source.results.map(({ key }) => key);

const type = (state: { query: string }, query: string) => {
  state.query = query;
  flushSync();
  vi.advanceTimersByTime(KEYWORD_DEBOUNCE_MS);
  flushSync();
};

describe("createZeroInstantSource", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.useFakeTimers();
    requested.queries = [];
    requested.options = [];
    live.loading = [];
    live.rows = {
      posts: [
        {
          id: "p1",
          teamId: team.id,
          aiGeneratedTitle: "Design review",
          team,
          author: {
            id: "m1",
            kind: "member",
            member: { id: "m1", user: { name: "Ada", image: null } },
          },
        },
      ],
      decisions: [
        {
          id: "d1",
          postId: "p2",
          titleText: "Ship the design",
          summaryText: "",
          currentForPost: { teamId: team.id, team },
        },
      ],
      agents: [{ id: "a1", title: "Design notes", lastMessageAt: 5 }],
    };
  });

  it("stays empty below two characters", () => {
    const { source, state, dispose } = mount();

    state.query = "d";
    flushSync();

    expect(source.results).toEqual([]);
    expect(source.loading).toBe(false);

    dispose();
  });

  it("merges title queries with in-memory people and circles", () => {
    const { source, state, dispose } = mount();

    type(state, " de ");

    expect(keys(source)).toEqual([
      "post:p1",
      "decision:p2",
      "agentConversation:a1",
      "member:m1",
      "circle:c1",
    ]);
    expect(source.results.find(({ key }) => key === "post:p1")).toMatchObject({
      teamId: "c1",
      circleSlug: "design",
      author: { kind: "member", name: "Ada", avatarUrl: null },
    });
    expect(source.results.find(({ key }) => key === "decision:p2")).toMatchObject({
      teamId: "c1",
      circleSlug: "design",
      decisionId: "d1",
    });

    dispose();
  });

  it("resolves an app author's toolkit logo for an instant post result", () => {
    expect(
      postResultOf({
        id: "p3",
        teamId: team.id,
        aiGeneratedTitle: "Build failed",
        team,
        author: {
          id: "app-github",
          kind: "app",
          appStream: { id: "stream-github", name: "GitHub", avatarToolkitSlug: "github" },
        },
      }),
    ).toMatchObject({
      author: { kind: "app", name: "GitHub", avatarUrl: toolkitLogoUrl("github") },
    });
  });

  it("omits an author until its user relation has loaded", () => {
    expect(
      postResultOf({
        id: "p4",
        teamId: team.id,
        aiGeneratedTitle: "Design review",
        team,
        author: { id: "m1", kind: "member", member: { id: "m1" } },
      }).author,
    ).toBeNull();
  });

  it("titles a conversation derived from chat by its machine title and drops the byline", () => {
    expect(
      postResultOf({
        id: "p5",
        teamId: team.id,
        title: { type: "doc", content: [{ type: "paragraph" }] },
        aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am",
        team,
        author: { id: "reintersect", kind: "agent", displayName: "Reintersect" },
      }),
    ).toMatchObject({
      title: "Weekly planning call moved to Tuesday at 10am",
      author: null,
      derived: true,
    });
  });

  it("keeps the written title over the machine title for an instant post result", () => {
    expect(
      postResultOf({
        id: "p6",
        teamId: team.id,
        title: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Design review" }] }],
        },
        aiGeneratedTitle: "Design review for the palette rows",
        team,
      }),
    ).toMatchObject({ title: "Design review", derived: false });
  });

  it("keeps an external author's picture and origin for an instant post result", () => {
    expect(
      postResultOf({
        id: "p4",
        teamId: team.id,
        aiGeneratedTitle: "Sync engine rollout",
        team,
        author: {
          id: "actor-aaron",
          kind: "external",
          displayName: "Aaron Boodman",
          avatarUrl: "https://avatars.slack-edge.com/aaron.png",
          sourcePeer: { kind: "slack", displayName: "Rocicorp", avatarUrl: null },
        },
      }),
    ).toMatchObject({
      author: {
        kind: "external",
        name: "Aaron Boodman",
        avatarUrl: "https://avatars.slack-edge.com/aaron.png",
        workspaceName: "Rocicorp",
        peerKind: "slack",
      },
    });
  });

  it("narrows to the category and hides agent chats when agents are off", () => {
    const { source, state, dispose } = mount();

    state.query = "de";
    state.agents = false;
    flushSync();

    expect(keys(source)).not.toContain("agentConversation:a1");

    state.category = "people";
    flushSync();

    expect(keys(source)).toEqual(["member:m1"]);

    state.category = "circles";
    state.query = "eng";
    flushSync();

    expect(keys(source)).toEqual(["circle:c2"]);

    dispose();
  });

  it("leaves the calls category to Meilisearch", () => {
    const { source, state, dispose } = mount();

    state.category = "calls";
    type(state, "ada");

    expect(keys(source)).toEqual([]);
    expect(requested.queries).toEqual([]);
    expect(source.loading).toBe(false);

    dispose();
  });

  it("reports loading while an enabled query has no rows yet", () => {
    live.loading = ["posts"];

    const { source, state, dispose } = mount();

    expect(source.loading).toBe(false);

    type(state, "design");

    expect(source.loading).toBe(true);

    state.category = "people";
    flushSync();

    expect(source.loading).toBe(false);

    dispose();
  });

  it("matches people instantly and debounces the synced title queries with a short ttl", () => {
    const { source, state, dispose } = mount();

    state.query = "ada";
    flushSync();

    expect(keys(source)).toEqual(["member:m1"]);
    expect(requested.queries).toEqual([]);

    vi.advanceTimersByTime(KEYWORD_DEBOUNCE_MS);
    flushSync();

    expect(keys(source)).toEqual(["post:p1", "decision:p2", "agentConversation:a1", "member:m1"]);
    expect(requested.queries.map(({ args }) => args.search)).toContain("ada");
    expect(requested.options).toEqual([
      ZERO_TITLE_QUERY_OPTIONS,
      ZERO_TITLE_QUERY_OPTIONS,
      ZERO_TITLE_QUERY_OPTIONS,
    ]);

    dispose();
  });

  it("never sends a term longer than the Zero search limit", () => {
    const { source, state, dispose } = mount();
    const question = `design ${"x".repeat(94)}`;

    expect(question).toHaveLength(101);

    type(state, question);

    expect(keys(source)).toEqual(["member:m1", "circle:c1"]);
    expect(requested.queries).toEqual([]);
    expect(source.loading).toBe(false);

    dispose();
  });
});

describe("fileResultOf", () => {
  const file = (fileName: string, mimeType: string) => ({
    id: "f1",
    fileName,
    mimeType,
    agentConversationId: "a1",
  });

  it("classifies the asset kind from the file name and mime type", () => {
    expect(fileResultOf(file("brief.docx", "application/octet-stream"), undefined)).toMatchObject({
      assetKind: "document",
    });
    expect(fileResultOf(file("report.pdf", "application/pdf"), undefined)).toMatchObject({
      assetKind: "pdf",
    });
    expect(fileResultOf(file("notes.ts", "video/mp2t"), undefined)).toMatchObject({
      assetKind: "text",
    });
  });

  it("classifies a video upload as a video asset", () => {
    expect(fileResultOf(file("demo.mp4", "video/MP4"), undefined)).toMatchObject({
      assetKind: "video",
    });
  });
});
