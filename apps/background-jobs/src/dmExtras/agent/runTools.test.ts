import type { Tool } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Order } from "effect";
import { Audience } from "#ai/tools/audience";
import { agentChatTools, DIRECT_RUN_TOOL_NAMES } from "./runTools.ts";

const stub = (): Tool => ({ description: "stub", inputSchema: {} as never });

const CHAT_TOOLS = {
  ReadCapabilityGuide: stub(),
  SearchReintersect: stub(),
  ReadConversation: stub(),
  ViewAsset: stub(),
  SearchMemories: stub(),
  Remember: stub(),
  Forget: stub(),
  PromoteMemory: stub(),
  SearchConversations: stub(),
  GetRecentActivity: stub(),
  GetComponentDetails: stub(),
  OpenRepository: stub(),
  RunCommand: stub(),
  ReadFile: stub(),
  TaskComplete: stub(),
  COMPOSIO_SEARCH_TOOLS: stub(),
  AskMultipleChoice: stub(),
};

const DIRECT = Option.some({
  audience: Audience.Pair({
    memberIds: ["member-1", "member-2"],
    allowedCircleIds: ["circle-1"],
    sourceMessageId: "message-1",
  }),
});

const OWN = ["COMPOSIO_SEARCH_TOOLS", "AskMultipleChoice"];

const DIRECT_VARIANTS = {
  SearchReintersect: stub(),
  SearchMemories: stub(),
  Remember: stub(),
};

describe("agentChatTools", () => {
  it("hands an agent chat that did not start from a direct message its tools untouched", () => {
    const tools = agentChatTools({
      direct: Option.none(),
      tools: CHAT_TOOLS,
      ownToolNames: OWN,
      codingToolNames: [],
      directTools: { ReadDirectMessages: stub() },
      directVariants: DIRECT_VARIANTS,
    });

    expect(tools).toBe(CHAT_TOOLS);
    expect(Object.keys(tools)).not.toContain("ReadDirectMessages");
  });

  it("offers a run started from a direct message only the tools that honour the pair", () => {
    const tools = agentChatTools({
      direct: DIRECT,
      tools: CHAT_TOOLS,
      ownToolNames: OWN,
      codingToolNames: [],
      directTools: { ReadDirectMessages: stub() },
      directVariants: DIRECT_VARIANTS,
    });

    expect(Array.sort(Object.keys(tools), Order.string)).toStrictEqual([
      "AskMultipleChoice",
      "COMPOSIO_SEARCH_TOOLS",
      "ReadCapabilityGuide",
      "ReadConversation",
      "ReadDirectMessages",
      "SearchMemories",
      "SearchReintersect",
      "TaskComplete",
      "ViewAsset",
    ]);
  });

  it("adds the coding tools when coding is on, still without memory writes or recent activity", () => {
    const tools = agentChatTools({
      direct: DIRECT,
      tools: CHAT_TOOLS,
      ownToolNames: OWN,
      codingToolNames: ["OpenRepository", "RunCommand", "ReadFile"],
      directTools: { ReadDirectMessages: stub() },
      directVariants: DIRECT_VARIANTS,
    });
    const names = Object.keys(tools);

    expect(names).toEqual(expect.arrayContaining(["OpenRepository", "RunCommand", "ReadFile"]));
    expect(names).not.toContain("GetConversation");
    expect(names.filter((name) => name === "ReadConversation")).toHaveLength(1);
    expect(
      Array.intersection(names, ["Remember", "Forget", "PromoteMemory", "GetRecentActivity"]),
    ).toStrictEqual([]);
  });

  it("swaps in the direct definition of a tool the run has, and adds none it has not", () => {
    const { SearchMemories: _withheld, ...withoutMemory } = CHAT_TOOLS;
    const tools = agentChatTools({
      direct: DIRECT,
      tools: withoutMemory,
      ownToolNames: OWN,
      codingToolNames: [],
      directTools: { ReadDirectMessages: stub() },
      directVariants: DIRECT_VARIANTS,
    });
    const offered: Record<string, Tool> = tools;

    expect(offered.SearchReintersect).toBe(DIRECT_VARIANTS.SearchReintersect);
    expect(offered.ReadConversation).toBe(CHAT_TOOLS.ReadConversation);
    expect(Object.keys(offered)).not.toContain("SearchMemories");
    expect(Object.keys(offered)).not.toContain("Remember");
  });

  it("never lists a tool that reads as one person, writes memory or runs code on its own", () => {
    expect(
      Array.intersection(DIRECT_RUN_TOOL_NAMES, [
        "Remember",
        "Forget",
        "PromoteMemory",
        "SearchConversations",
        "GetConversation",
        "GetRecentActivity",
        "OpenRepository",
        "RunCommand",
        "ReadFile",
        "WriteFile",
        "SubmitDraftPullRequest",
      ]),
    ).toStrictEqual([]);
  });
});
