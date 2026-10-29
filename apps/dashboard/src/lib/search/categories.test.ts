import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  categoryIncludesKind,
  cycleCategory,
  paletteIndexesFor,
  parseCategoryParam,
  visibleCategories,
} from "./categories";

describe("CATEGORIES", () => {
  it("lists categories in display order", () => {
    expect(CATEGORIES.map((category) => category.id)).toEqual([
      "everything",
      "conversations",
      "people",
      "circles",
      "decisions",
      "stories",
      "files",
      "calls",
      "links",
      "agentChats",
    ]);
  });

  it("maps each category to its Meilisearch indexes", () => {
    const indexes = Object.fromEntries(
      CATEGORIES.map((category) => [category.id, category.meiliIndexes]),
    );

    expect(indexes).toEqual({
      everything: [
        "posts",
        "comments",
        "members",
        "circles",
        "decisions",
        "stories",
        "assets",
        "assetParts",
        "agentConversations",
        "links",
        "importedMessages",
        "directMessages",
        "calls",
        "appObjects",
      ],
      conversations: ["posts", "comments"],
      people: ["members"],
      circles: ["circles"],
      decisions: ["decisions"],
      stories: ["stories"],
      files: ["assets", "assetParts"],
      calls: ["calls"],
      links: ["links"],
      agentChats: ["agentConversations"],
    });
  });
});

describe("parseCategoryParam", () => {
  it.each([
    ["people", "people"],
    ["PEOPLE", "people"],
    ["agentChats", "agentChats"],
    ["agentchats", "agentChats"],
    ["agent_chats", "agentChats"],
    ["AGENT_CHATS", "agentChats"],
    [" files ", "files"],
    ["calls", "calls"],
    ["CALLS", "calls"],
    ["links", "links"],
    ["Links", "links"],
  ] as const)("parses %s", (value, expected) => {
    expect(parseCategoryParam(value)).toBe(expected);
  });

  it.each([null, "", "unknown", "agent-chats"])("falls back to everything for %s", (value) => {
    expect(parseCategoryParam(value)).toBe("everything");
  });
});

describe("cycleCategory", () => {
  it("moves forward and backward", () => {
    expect(cycleCategory("everything", 1)).toBe("conversations");
    expect(cycleCategory("conversations", -1)).toBe("everything");
  });

  it("wraps at both ends", () => {
    expect(cycleCategory("agentChats", 1)).toBe("everything");
    expect(cycleCategory("everything", -1)).toBe("agentChats");
  });

  it("cycles within the available categories", () => {
    const available = visibleCategories({ agentsEnabled: false, callsEnabled: false });

    expect(cycleCategory("links", 1, available)).toBe("everything");
    expect(cycleCategory("everything", -1, available)).toBe("links");
    expect(cycleCategory("files", 1, available)).toBe("links");
  });

  it("steps from files through calls to links", () => {
    const available = visibleCategories({ agentsEnabled: true, callsEnabled: true });

    expect(cycleCategory("files", 1, available)).toBe("calls");
    expect(cycleCategory("calls", 1, available)).toBe("links");
    expect(cycleCategory("links", -1, available)).toBe("calls");
    expect(cycleCategory("calls", -1, available)).toBe("files");
  });

  it("returns the first available category when the current one is hidden", () => {
    const available = visibleCategories({ agentsEnabled: false, callsEnabled: false });

    expect(cycleCategory("agentChats", 1, available)).toBe("everything");
    expect(cycleCategory("calls", 1, available)).toBe("everything");
  });

  it("keeps the current category when nothing is available", () => {
    expect(cycleCategory("people", 1, [])).toBe("people");
  });
});

describe("categoryIncludesKind", () => {
  it("includes every kind in everything", () => {
    expect(categoryIncludesKind("everything", "action")).toBe(true);
    expect(categoryIncludesKind("everything", "askAgent")).toBe(true);
    expect(categoryIncludesKind("everything", "agentConversation")).toBe(true);
    expect(categoryIncludesKind("everything", "link")).toBe(true);
    expect(categoryIncludesKind("everything", "importedMessage")).toBe(true);
    expect(categoryIncludesKind("everything", "directMessage")).toBe(true);
  });

  it("keeps direct messages out of every filtered category", () => {
    const filtered = CATEGORIES.filter((category) => category.id !== "everything");

    expect(filtered.some((category) => category.kinds.includes("directMessage"))).toBe(false);
    expect(filtered.some((category) => category.meiliIndexes.includes("directMessages"))).toBe(
      false,
    );
  });

  it("keeps Slack messages out of every filtered category", () => {
    const filtered = CATEGORIES.filter((category) => category.id !== "everything");

    expect(filtered.some((category) => category.kinds.includes("importedMessage"))).toBe(false);
    expect(filtered.some((category) => category.meiliIndexes.includes("importedMessages"))).toBe(
      false,
    );
  });

  it("scopes single categories to their kind", () => {
    expect(categoryIncludesKind("people", "member")).toBe(true);
    expect(categoryIncludesKind("links", "link")).toBe(true);
    expect(categoryIncludesKind("links", "file")).toBe(false);
    expect(categoryIncludesKind("people", "post")).toBe(false);
    expect(categoryIncludesKind("decisions", "decision")).toBe(true);
    expect(categoryIncludesKind("files", "action")).toBe(false);
    expect(categoryIncludesKind("agentChats", "agentConversation")).toBe(true);
    expect(categoryIncludesKind("conversations", "call")).toBe(false);
    expect(categoryIncludesKind("everything", "call")).toBe(true);
    expect(categoryIncludesKind("everything", "callTurn")).toBe(true);
    expect(categoryIncludesKind("conversations", "callTurn")).toBe(false);
  });

  it("keeps every call hit in calls and none in agent chats", () => {
    expect(categoryIncludesKind("calls", "call")).toBe(true);
    expect(categoryIncludesKind("calls", "callTurn")).toBe(true);
    expect(categoryIncludesKind("calls", "agentConversation")).toBe(false);
    expect(categoryIncludesKind("agentChats", "call")).toBe(false);
    expect(categoryIncludesKind("agentChats", "callTurn")).toBe(false);
  });

  it("keeps stories in everything and their own category only", () => {
    expect(categoryIncludesKind("everything", "story")).toBe(true);
    expect(categoryIncludesKind("stories", "story")).toBe(true);
    expect(categoryIncludesKind("stories", "decision")).toBe(false);
    expect(categoryIncludesKind("decisions", "story")).toBe(false);
  });

  it("labels the stories, calls and agent chats categories", () => {
    expect(CATEGORIES.find(({ id }) => id === "stories")?.label).toBe("Stories");
    expect(CATEGORIES.find(({ id }) => id === "calls")?.label).toBe("Calls");
    expect(CATEGORIES.find(({ id }) => id === "agentChats")?.label).toBe("Agent chats");
  });
});

describe("paletteIndexesFor", () => {
  const everythingWithoutCalls = [
    "posts",
    "comments",
    "members",
    "circles",
    "decisions",
    "stories",
    "assets",
    "assetParts",
    "links",
    "importedMessages",
  ];

  const gatesOff = { memoryExtras: false, callsEnabled: false, directMessagesEnabled: false };

  it("searches agent chats only when memory extras are on", () => {
    expect(
      paletteIndexesFor("agentChats", { ...gatesOff, memoryExtras: true, callsEnabled: true }),
    ).toEqual(["agentConversations"]);
    expect(paletteIndexesFor("agentChats", { ...gatesOff, callsEnabled: true })).toEqual([]);
  });

  it("searches calls on the calls flag alone", () => {
    expect(paletteIndexesFor("calls", { ...gatesOff, callsEnabled: true })).toEqual(["calls"]);
    expect(paletteIndexesFor("calls", { ...gatesOff, memoryExtras: true })).toEqual([]);
  });

  it("searches calls from everything only when calls are on", () => {
    expect(paletteIndexesFor("everything", gatesOff)).toEqual(everythingWithoutCalls);
    expect(paletteIndexesFor("everything", { ...gatesOff, callsEnabled: true })).toEqual([
      ...everythingWithoutCalls,
      "calls",
    ]);
  });

  it("searches direct messages from everything only when they are on", () => {
    expect(paletteIndexesFor("everything", gatesOff)).not.toContain("directMessages");
    expect(paletteIndexesFor("everything", { ...gatesOff, directMessagesEnabled: true })).toEqual([
      ...everythingWithoutCalls,
      "directMessages",
    ]);
  });

  it("never searches direct messages from a filtered category", () => {
    const gates = { memoryExtras: true, callsEnabled: true, directMessagesEnabled: true };
    const filtered = CATEGORIES.filter((category) => category.id !== "everything");

    for (const { id } of filtered) {
      expect(paletteIndexesFor(id, gates)).not.toContain("directMessages");
    }
  });

  it("searches app objects from everything only when the member has a live install", () => {
    const gates = { ...gatesOff, callsEnabled: true };

    expect(paletteIndexesFor("everything", gates)).not.toContain("appObjects");
    expect(paletteIndexesFor("everything", { ...gates, appObjects: true })).toEqual([
      ...everythingWithoutCalls,
      "calls",
      "appObjects",
    ]);
  });

  it("leaves every other category alone", () => {
    const gates = gatesOff;

    expect(paletteIndexesFor("files", gates)).toEqual(["assets", "assetParts"]);
    expect(paletteIndexesFor("links", gates)).toEqual(["links"]);
    expect(paletteIndexesFor("stories", gates)).toEqual(["stories"]);
  });
});

describe("visibleCategories", () => {
  const idsOf = (options: Parameters<typeof visibleCategories>[0]) =>
    visibleCategories(options).map((category) => category.id);

  it("hides agent chats when agents are disabled", () => {
    const ids = idsOf({ agentsEnabled: false, callsEnabled: true });

    expect(ids).not.toContain("agentChats");
    expect(ids).toContain("calls");
  });

  it("hides calls when calls are disabled", () => {
    const ids = idsOf({ agentsEnabled: true, callsEnabled: false });

    expect(ids).not.toContain("calls");
    expect(ids).toContain("agentChats");
  });

  it("shows calls without agents", () => {
    expect(idsOf({ agentsEnabled: false, callsEnabled: true })).toEqual([
      "everything",
      "conversations",
      "people",
      "circles",
      "decisions",
      "stories",
      "files",
      "calls",
      "links",
    ]);
  });

  it("shows every category when agents and calls are enabled", () => {
    expect(visibleCategories({ agentsEnabled: true, callsEnabled: true })).toEqual(CATEGORIES);
  });
});
