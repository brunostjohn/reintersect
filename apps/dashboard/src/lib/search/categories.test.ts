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
      "files",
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
        "assets",
        "assetParts",
        "links",
        "slackMessages",
      ],
      conversations: ["posts", "comments"],
      people: ["members"],
      circles: ["circles"],
      decisions: ["decisions"],
      files: ["assets", "assetParts"],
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
    const available = visibleCategories({ agentsEnabled: false });

    expect(cycleCategory("links", 1, available)).toBe("everything");
    expect(cycleCategory("everything", -1, available)).toBe("links");
  });

  it("returns the first available category when the current one is hidden", () => {
    const available = visibleCategories({ agentsEnabled: false });

    expect(cycleCategory("agentChats", 1, available)).toBe("everything");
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
    expect(categoryIncludesKind("everything", "slackMessage")).toBe(true);
  });

  it("keeps Slack messages out of every filtered category", () => {
    const filtered = CATEGORIES.filter((category) => category.id !== "everything");

    expect(filtered.some((category) => category.kinds.includes("slackMessage"))).toBe(false);
    expect(filtered.some((category) => category.meiliIndexes.includes("slackMessages"))).toBe(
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
  });
});

describe("paletteIndexesFor", () => {
  it("searches the agent conversations index when memory extras are on", () => {
    expect(paletteIndexesFor("agentChats", { memoryExtras: true })).toEqual(["agentConversations"]);
  });

  it("drops the agent conversations index when memory extras are off", () => {
    expect(paletteIndexesFor("agentChats", { memoryExtras: false })).toEqual([]);
  });

  it("leaves every other category alone", () => {
    expect(paletteIndexesFor("everything", { memoryExtras: false })).toEqual([
      "posts",
      "comments",
      "members",
      "circles",
      "decisions",
      "assets",
      "assetParts",
      "links",
      "slackMessages",
    ]);
    expect(paletteIndexesFor("everything", { memoryExtras: true })).toEqual(
      paletteIndexesFor("everything", { memoryExtras: false }),
    );
    expect(paletteIndexesFor("files", { memoryExtras: false })).toEqual(["assets", "assetParts"]);
    expect(paletteIndexesFor("links", { memoryExtras: false })).toEqual(["links"]);
  });
});

describe("visibleCategories", () => {
  it("hides agent chats when agents are disabled", () => {
    expect(
      visibleCategories({ agentsEnabled: false }).map((category) => category.id),
    ).not.toContain("agentChats");
  });

  it("shows every category when agents are enabled", () => {
    expect(visibleCategories({ agentsEnabled: true })).toEqual(CATEGORIES);
  });
});
