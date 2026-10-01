import type { SearchRow } from "./frecency.svelte";
import type { ActionSearchResult } from "./types";
import House from "@lucide/svelte/icons/house";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildFrecencyData,
  createFrecencyAdapter,
  FRECENCY_TIMESTAMPS_LIMIT,
  keyedRows,
  recentResultOf,
  targetKeyOf,
} from "./frecency.svelte";

const NOW = 1_000_000_000;
const HOUR_MS = 60 * 60 * 1000;

interface RowInput {
  id: string;
  query: string;
  type: string;
  createdAt: number;
  selectedPostId?: string;
  selectedCircleId?: string;
  selectedMemberId?: string;
  selectedActionId?: string;
  selectedAgentConversationId?: string;
  selectedFileUploadId?: string;
  selectedDecision?: { id: string; postId: string; titleText: string; summaryText: string };
  selectedCircle?: { id: string; name: string; slug: string; emoji: string; description: null };
  selectedPost?: {
    id: string;
    aiGeneratedTitle: string | null;
    teamId: string;
    team?: typeof DESIGN;
  };
  selectedFileUpload?: {
    id: string;
    fileName: string;
    mimeType: string;
    agentConversationId: string | null;
  };
}

const DESIGN = { id: "c1", name: "Design", slug: "design", emoji: "🎨", description: null };

const row = (input: RowInput) =>
  ({
    selectedPostId: null,
    selectedCircleId: null,
    selectedMemberId: null,
    selectedDecisionId: null,
    selectedFileUploadId: null,
    selectedAgentConversationId: null,
    selectedActionId: null,
    ...input,
  }) as unknown as SearchRow;

const postPick = (id: string, query: string, createdAt: number) =>
  row({ id: `${id}-${createdAt}`, query, type: "post", createdAt, selectedPostId: id });

describe("targetKeyOf", () => {
  it("keys each selection type by its target", () => {
    expect(targetKeyOf(postPick("p1", "a", 1))).toBe("post:p1");
    expect(
      targetKeyOf(
        row({ id: "r", query: "a", type: "circle", createdAt: 1, selectedCircleId: "c" }),
      ),
    ).toBe("circle:c");
    expect(
      targetKeyOf(
        row({
          id: "r",
          query: "a",
          type: "decision",
          createdAt: 1,
          selectedDecision: { id: "d", postId: "p9", titleText: "", summaryText: "" },
        }),
      ),
    ).toBe("decision:p9");
    expect(
      targetKeyOf(
        row({ id: "r", query: "a", type: "decision", createdAt: 1, selectedPostId: "p8" }),
      ),
    ).toBe("decision:p8");
    expect(
      targetKeyOf(
        row({
          id: "r",
          query: "a",
          type: "agent_conversation",
          createdAt: 1,
          selectedAgentConversationId: "chat",
        }),
      ),
    ).toBe("agentConversation:chat");
    expect(
      targetKeyOf(
        row({ id: "r", query: "a", type: "action", createdAt: 1, selectedActionId: "home" }),
      ),
    ).toBe("action:home");
    expect(targetKeyOf(row({ id: "r", query: "a", type: "member", createdAt: 1 }))).toBeNull();
    expect(targetKeyOf(row({ id: "r", query: "a", type: "unknown", createdAt: 1 }))).toBeNull();
  });
});

describe("buildFrecencyData", () => {
  it("groups selections by query and target, newest first", () => {
    const rows = [
      postPick("p1", "Roadmap", 10),
      postPick("p2", "roadmap", 30),
      postPick("p1", "roadmap ", 20),
      postPick("p1", "plan", 40),
    ];
    const data = buildFrecencyData(keyedRows(rows));

    expect(data.queries.roadmap).toEqual([
      { id: "post:p2", timesSelected: 1, selectedAt: [30] },
      { id: "post:p1", timesSelected: 2, selectedAt: [20, 10] },
    ]);
    expect(data.selections["post:p1"]).toEqual({
      timesSelected: 3,
      selectedAt: [40, 20, 10],
      queries: { plan: true, roadmap: true },
    });
    expect(data.recentSelections).toEqual(["post:p1", "post:p2"]);
  });

  it("caps timestamps per target", () => {
    const rows = Array.from({ length: FRECENCY_TIMESTAMPS_LIMIT + 3 }, (_, index) =>
      postPick("p1", "q", index),
    );
    const data = buildFrecencyData(keyedRows(rows));

    expect(data.selections["post:p1"]?.timesSelected).toBe(FRECENCY_TIMESTAMPS_LIMIT + 3);
    expect(data.selections["post:p1"]?.selectedAt).toHaveLength(FRECENCY_TIMESTAMPS_LIMIT);
    expect(data.selections["post:p1"]?.selectedAt[0]).toBe(FRECENCY_TIMESTAMPS_LIMIT + 2);
  });
});

describe("createFrecencyAdapter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const mount = (rows: SearchRow[]) => {
    const state = $state({ rows });
    const created: { adapter?: ReturnType<typeof createFrecencyAdapter> } = {};
    const dispose = $effect.root(() => {
      created.adapter = createFrecencyAdapter(() => state.rows);
    });

    flushSync();

    if (!created.adapter) throw new Error("adapter was not created");

    return { adapter: created.adapter, state, dispose };
  };

  it("scores exact, sub-query, and id-only selections", () => {
    const { adapter, dispose } = mount([
      postPick("p1", "roadmap", NOW - HOUR_MS),
      postPick("p2", "design review", NOW - HOUR_MS),
    ]);

    expect(adapter.scoreFor("post:p1", " Roadmap ")).toBe(100);
    expect(adapter.scoreFor("post:p2", "des rev")).toBeCloseTo(70);
    expect(adapter.scoreFor("post:p1", "something else")).toBe(50);
    expect(adapter.scoreFor("post:p3", "roadmap")).toBe(0);

    dispose();
  });

  it("returns recent targets deduplicated by key, newest first", () => {
    const { adapter, state, dispose } = mount([
      postPick("p1", "a", 10),
      postPick("p2", "b", 30),
      postPick("p1", "c", 50),
    ]);

    expect(adapter.recentTargets(5).map((target) => [target.key, target.row.createdAt])).toEqual([
      ["post:p1", 50],
      ["post:p2", 30],
    ]);
    expect(adapter.recentTargets(1)).toHaveLength(1);

    state.rows = [...state.rows, postPick("p3", "d", 60)];

    expect(adapter.recentTargets(5).map(({ key }) => key)).toEqual([
      "post:p3",
      "post:p1",
      "post:p2",
    ]);

    dispose();
  });
});

describe("recentResultOf", () => {
  it("maps recent rows to results and resolves actions from the live list", () => {
    const circle = row({
      id: "r1",
      query: "des",
      type: "circle",
      createdAt: 1,
      selectedCircleId: "c1",
      selectedCircle: { id: "c1", name: "Design", slug: "design", emoji: "🎨", description: null },
    });
    const home: ActionSearchResult = {
      key: "action:home",
      kind: "action",
      id: "home",
      title: "Home",
      context: "Page",
      path: ["Home"],
      icon: House,
      aliases: [],
      run: () => undefined,
    };
    const action = row({
      id: "r2",
      query: "",
      type: "action",
      createdAt: 2,
      selectedActionId: "home",
    });

    expect(recentResultOf({ key: "circle:c1", row: circle }, [])).toMatchObject({
      key: "circle:c1",
      title: "Design",
    });
    expect(recentResultOf({ key: "action:home", row: action }, [home])).toBe(home);
    expect(recentResultOf({ key: "action:home", row: action }, [])).toBeNull();
  });

  it("omits a recent decision until its selected post supplies the team ID", () => {
    const decision = row({
      id: "r3",
      query: "ship",
      type: "decision",
      createdAt: 3,
      selectedDecision: { id: "d1", postId: "p1", titleText: "Ship", summaryText: "" },
    });

    expect(recentResultOf({ key: "decision:p1", row: decision }, [])).toBeNull();
  });
});

describe("recentResultOf for files and post-only decisions", () => {
  const upload = (agentConversationId: string | null) => ({
    id: "u1",
    fileName: "gooseProfile.png",
    mimeType: "image/png",
    agentConversationId,
  });

  it("links a conversation file through the recorded post and its circle", () => {
    const pick = row({
      id: "r1",
      query: "goose",
      type: "file",
      createdAt: 1,
      selectedFileUploadId: "u1",
      selectedFileUpload: upload(null),
      selectedPostId: "p1",
      selectedPost: { id: "p1", aiGeneratedTitle: "Launch", teamId: DESIGN.id, team: DESIGN },
    });

    expect(recentResultOf({ key: "file:u1", row: pick }, [])).toMatchObject({
      key: "file:u1",
      postId: "p1",
      circleSlug: "design",
      context: "Design",
    });
  });

  it("links an agent attachment to its chat", () => {
    const pick = row({
      id: "r2",
      query: "goose",
      type: "file",
      createdAt: 1,
      selectedFileUploadId: "u1",
      selectedFileUpload: upload("chat-1"),
    });

    expect(recentResultOf({ key: "file:u1", row: pick }, [])).toMatchObject({
      conversationId: "chat-1",
      context: "Agent chat",
    });
  });

  it("leaves a file without a reachable destination out of recents", () => {
    const pick = row({
      id: "r3",
      query: "goose",
      type: "file",
      createdAt: 1,
      selectedFileUploadId: "u1",
      selectedFileUpload: upload(null),
    });

    expect(recentResultOf({ key: "file:u1", row: pick }, [])).toBeNull();
  });

  it("shows a decision picked from the posts index through its post", () => {
    const pick = row({
      id: "r4",
      query: "ship",
      type: "decision",
      createdAt: 1,
      selectedPostId: "p1",
      selectedPost: {
        id: "p1",
        aiGeneratedTitle: "Ship on Friday",
        teamId: DESIGN.id,
        team: DESIGN,
      },
    });

    expect(recentResultOf({ key: "decision:p1", row: pick }, [])).toMatchObject({
      key: "decision:p1",
      title: "Ship on Friday",
    });
  });
});
