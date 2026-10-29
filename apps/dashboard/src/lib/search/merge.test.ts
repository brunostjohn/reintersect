import type {
  ActionSearchResult,
  AgentConversationSearchResult,
  DecisionSearchResult,
  FileSearchResult,
  ResultKey,
  StorySearchResult,
} from "./types";
import { describe, expect, it } from "vitest";
import {
  actionResult,
  ASK_RESULT as ask,
  memberResult as member,
} from "$lib/components/palette/resultFixtures";
import { createActionIndex, emptyStateRows, type MergeResultsOptions, mergeResults } from "./merge";
import { loadQuestionGate } from "./questionGate.svelte";
import { MAX_RESULTS } from "./score";

const decision = (
  postId: string,
  overrides: Partial<DecisionSearchResult> = {},
): DecisionSearchResult => ({
  key: `decision:${postId}`,
  kind: "decision",
  id: postId,
  title: `Decision ${postId}`,
  context: "Zero context",
  teamId: "team-1",
  postId,
  circleSlug: "general",
  circleName: "General",
  ...overrides,
});

const agentChat = (
  id: string,
  overrides: Partial<AgentConversationSearchResult> = {},
): AgentConversationSearchResult => ({
  key: `agentConversation:${id}`,
  kind: "agentConversation",
  id,
  title: `Chat ${id}`,
  context: "Agent chat",
  lastMessageAt: null,
  ...overrides,
});

const action = (id: string, title: string, aliases: string[] = []) =>
  actionResult(id, title, { aliases });

interface MergeOverrides extends Partial<Omit<MergeResultsOptions, "actions">> {
  actions?: ActionSearchResult[];
}

const merge = ({ actions = [], ...overrides }: MergeOverrides) =>
  mergeResults({
    query: "member",
    zero: null,
    keyword: null,
    hybrid: null,
    ask: null,
    frecencyOf: () => 0,
    pinnedOrder: null,
    ...overrides,
    actions: createActionIndex(actions),
  });

const keysOf = (rows: ReturnType<typeof merge>) => rows.map((row) => row.result.key);

describe("mergeResults", () => {
  it("returns nothing when every source is empty", () => {
    expect(merge({})).toEqual([]);
    expect(merge({ query: "", zero: [], keyword: [], hybrid: [] })).toEqual([]);
  });

  it("keeps Zero order when scores tie", () => {
    const rows = merge({ zero: [member("a"), member("b"), member("c")] });

    expect(keysOf(rows)).toEqual(["member:a", "member:b", "member:c"]);
    expect(rows.map((row) => row.order)).toEqual([0, 1, 2]);
  });

  it("overlays Meilisearch fields while keeping Zero-only fields", () => {
    const snippet = [{ text: "ship it", highlighted: true }];
    const rows = merge({
      query: "decision",
      zero: [decision("p1", { decisionId: "d1" })],
      keyword: [decision("p1", { meiliScore: 0.95, snippet, context: "Meili context" })],
    });
    const [row] = rows;

    expect(rows).toHaveLength(1);
    expect(row.result).toMatchObject({
      key: "decision:p1",
      decisionId: "d1",
      meiliScore: 0.95,
      snippet,
      context: "Meili context",
    });
  });

  it("lets hybrid overlay keyword and appends new keys", () => {
    const rows = merge({
      zero: [member("a")],
      keyword: [member("a", { meiliScore: 0.2 }), member("k", { meiliScore: 0.1 })],
      hybrid: [member("a", { meiliScore: 0.3 }), member("h", { meiliScore: 0.05 })],
    });

    expect(keysOf(rows)).toEqual(["member:a", "member:k", "member:h"]);
    expect(rows[0].result.meiliScore).toBe(0.3);
    expect(rows.map((row) => row.order)).toEqual([0, 1, 2]);
  });

  it("takes the matching part from the latest Meilisearch pass", () => {
    const file = (overrides: Partial<FileSearchResult>): FileSearchResult => ({
      key: "file:f1",
      kind: "file",
      id: "f1",
      title: "pricing.pdf",
      context: "Launch",
      mimeType: "application/pdf",
      assetKind: "pdf",
      caption: null,
      ...overrides,
    });
    const [row] = merge({
      query: "pricing",
      keyword: [file({ meiliScore: 0.4, part: { kind: "page", number: 3, label: "Page 3" } })],
      hybrid: [file({ meiliScore: 0.6, part: { kind: "page", number: 7, label: "Page 7" } })],
    });

    expect(row.result).toMatchObject({ part: { kind: "page", number: 7, label: "Page 7" } });
  });

  it("takes a story's lock and passage from the latest Meilisearch pass", () => {
    const story = (overrides: Partial<StorySearchResult>): StorySearchResult => ({
      key: "story:s1",
      kind: "story",
      id: "s1",
      title: "Pricing page refresh",
      context: "Waiting",
      emoji: null,
      phase: "waiting",
      whereStands: null,
      lockLabel: null,
      ...overrides,
    });
    const snippet = [{ text: "private pricing floor", highlighted: false }];
    const [row] = merge({
      query: "pricing",
      keyword: [story({ meiliScore: 0.4 })],
      hybrid: [story({ meiliScore: 0.6, lockLabel: "Only you can see this", snippet })],
    });

    expect(row.result).toMatchObject({ lockLabel: "Only you can see this", snippet });
  });

  it("ranks by score and applies the frecency boost", () => {
    const rows = merge({
      query: "zzz",
      zero: [member("a"), member("b")],
      frecencyOf: (key) => (key === "member:b" ? 300 : 0),
    });

    expect(keysOf(rows)).toEqual(["member:b", "member:a"]);
    expect(rows[0].score).toBeCloseTo(0.75);
  });

  it("includes only actions whose label or alias matches the query", () => {
    const rows = merge({
      query: "dark",
      actions: [
        action("theme", "Toggle theme", ["dark mode"]),
        action("logout", "Log out"),
        action("dark", "Dark room"),
      ],
    });

    expect(keysOf(rows)).toEqual(["action:dark", "action:theme"]);
    expect(rows.every((row) => row.tier === 1)).toBe(true);
  });

  it("ranks a partial title match above an exact alias", () => {
    const rows = merge({
      query: "dark mode",
      actions: [action("dark", "Dark room"), action("theme", "Toggle theme", ["dark mode"])],
    });

    expect(keysOf(rows)).toEqual(["action:dark", "action:theme"]);
  });

  it("ranks a title or path hit above an alias hit of the same quality", () => {
    const rows = merge({
      query: "notificat",
      actions: [
        action("home", "Home", ["notifications", "inbox"]),
        action("notifications", "Settings → General → Notifications"),
      ],
    });

    expect(keysOf(rows)).toEqual(["action:notifications", "action:home"]);
  });

  it("finds actions through a typo", () => {
    const rows = merge({
      query: "integraitons",
      actions: [
        action("integrations", "Settings → Workspace → Integrations"),
        action("billing", "Settings → Workspace → Billing"),
      ],
    });

    expect(keysOf(rows)).toEqual(["action:integrations"]);
  });

  it("floats a recently picked action only among equally ranked actions", () => {
    const actions = [
      action("workspace-integrations", "Settings → Workspace → Integrations"),
      action("circle-integrations", "Circle settings → Integrations"),
      action("home", "Home", ["integrations"]),
    ];
    const rows = merge({
      query: "integrations",
      zero: [member("a")],
      actions,
      frecencyOf: (key) => (key === "action:workspace-integrations" ? 0 : 300),
    });

    expect(keysOf(rows)).toEqual([
      "member:a",
      "action:circle-integrations",
      "action:workspace-integrations",
      "action:home",
    ]);
    expect(rows.slice(1).every((row) => row.tier === 1)).toBe(true);
  });

  it("omits every action for an empty query", () => {
    expect(merge({ query: "", actions: [action("theme", "Toggle theme")] })).toEqual([]);
  });

  it("places actions after entity results", () => {
    const rows = merge({
      query: "toggle theme",
      zero: [member("a")],
      actions: [action("theme", "Toggle theme")],
    });

    expect(keysOf(rows)).toEqual(["member:a", "action:theme"]);
  });

  it("puts the ask row last for lookups and first for questions", () => {
    const zero = [member("a")];
    const askTier = (query: string) =>
      merge({ query, zero, ask }).find((row) => row.result.kind === "askAgent")?.tier;

    expect(keysOf(merge({ query: "member", zero, ask }))).toEqual(["member:a", "askAgent:ask"]);
    expect(keysOf(merge({ query: "who is member a", zero, ask }))).toEqual([
      "askAgent:ask",
      "member:a",
    ]);
    expect(askTier("did member a ship?")).toBe(-1);
    expect(askTier("any idea who owns member a")).toBe(-1);
    expect(askTier("who is a")).toBe(-1);
    expect(askTier("who owns member")).toBe(-1);
    expect(askTier("who")).toBe(2);
    expect(askTier("member a")).toBe(2);
    expect(askTier("who owns")).toBe(2);
    expect(askTier("any idea who")).toBe(2);
  });

  it("renders an agent chat once when Zero and Meilisearch both carry it", () => {
    const snippet = [{ text: "ranking rules", highlighted: true }];
    const rows = merge({
      query: "ranking",
      zero: [agentChat("c1", { lastMessageAt: 1_700_000_000_000 })],
      keyword: [agentChat("c1", { meiliScore: 0.88, snippet, context: "Agent chat" })],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].result).toMatchObject({
      key: "agentConversation:c1",
      title: "Chat c1",
      lastMessageAt: 1_700_000_000_000,
      meiliScore: 0.88,
      snippet,
    });
  });

  it("keeps pinned keys first in their exact order with fresh scores", () => {
    const pinnedOrder: ResultKey[] = ["member:b", "member:a", "member:gone"];
    const rows = merge({
      query: "zzz",
      zero: [member("a"), member("b"), member("c")],
      hybrid: [member("n", { meiliScore: 0.99 }), member("a", { meiliScore: 0.01 })],
      frecencyOf: (key) => (key === "member:c" ? 300 : 0),
      pinnedOrder,
    });

    expect(keysOf(rows)).toEqual(["member:b", "member:a", "member:n", "member:c"]);
    expect(rows[1].score).toBeCloseTo(0.01);
  });

  it("keeps a pinned question ask row in its pinned slot", () => {
    const rows = merge({
      query: "who is member a",
      zero: [member("a")],
      ask,
      pinnedOrder: ["member:a", "askAgent:ask"],
    });

    expect(keysOf(rows)).toEqual(["member:a", "askAgent:ask"]);
  });

  it("caps entity and action rows but always keeps the ask row", () => {
    const zero = Array.from({ length: MAX_RESULTS + 5 }, (_, index) => member(`m${index}`));
    const rows = merge({ zero, ask, actions: [action("members", "Members list")] });

    expect(rows).toHaveLength(MAX_RESULTS + 1);
    expect(rows.at(-1)?.result.key).toBe("askAgent:ask");
    expect(keysOf(rows)).not.toContain("action:members");
  });
});

describe("emptyStateRows", () => {
  it("lists up to five recents, three actions, then the ask row", () => {
    const recent = Array.from({ length: 7 }, (_, index) => member(`r${index}`));
    const topActions = ["a", "b", "c", "d"].map((id) => action(id, `Action ${id}`));
    const rows = emptyStateRows({ recent, topActions, ask });

    expect(keysOf(rows)).toEqual([
      "member:r0",
      "member:r1",
      "member:r2",
      "member:r3",
      "member:r4",
      "action:a",
      "action:b",
      "action:c",
      "askAgent:ask",
    ]);
    expect(rows.map((row) => row.tier)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 2]);
  });

  it("assigns strictly descending scores so the order is stable", () => {
    const rows = emptyStateRows({
      recent: [member("a"), member("b")],
      topActions: [action("x", "X")],
      ask: null,
    });
    const scores = rows.map((row) => row.score);

    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(new Set(scores).size).toBe(scores.length);
    expect(rows.map((row) => row.order)).toEqual([0, 1, 2]);
  });

  it("is empty when there is nothing to show", () => {
    expect(emptyStateRows({ recent: [], topActions: [], ask: null })).toEqual([]);
  });
});

describe("mergeResults once the grammar gate lands", () => {
  const askTier = (query: string) =>
    merge({ query, zero: [member("a")], ask }).find((row) => row.result.kind === "askAgent")?.tier;

  it("promotes a question the opener rule misses and demotes a lookup that only opens like one", async () => {
    await loadQuestionGate();

    expect(askTier("what's the deploy command")).toBe(-1);
    expect(askTier("was member a shipped")).toBe(-1);
    expect(askTier("hey who owns member a")).toBe(-1);
    expect(askTier("what a mess")).toBe(2);
    expect(askTier("have a look at member a")).toBe(2);
    expect(askTier("will ping member a tomorrow")).toBe(2);
  });
});
