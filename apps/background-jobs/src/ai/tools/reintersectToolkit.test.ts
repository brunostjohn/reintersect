import { describe, expect, it } from "@effect/vitest";
import { FullReintersectToolkit, withheldAgentToolNames } from "./reintersectToolkit";

const ALL_ON = { memoryAvailable: true, memoryExtrasAvailable: true, connectedCircle: false };

describe("withheldAgentToolNames", () => {
  it("withholds nothing when memory and its extras are on outside a connected circle", () => {
    expect(withheldAgentToolNames(ALL_ON)).toStrictEqual([]);
  });

  it("withholds Remember and PromoteMemory in a chat shared with a connected circle", () => {
    const withheld = withheldAgentToolNames({ ...ALL_ON, connectedCircle: true });

    expect(withheld).toStrictEqual(["Remember", "PromoteMemory"]);
    expect(withheld).not.toContain("SearchMemories");
    expect(withheld).not.toContain("Forget");
  });

  it("withholds every memory tool while memory is off", () => {
    expect(
      withheldAgentToolNames({
        memoryAvailable: false,
        memoryExtrasAvailable: false,
        connectedCircle: false,
      }),
    ).toStrictEqual([
      "SearchMemories",
      "ExploreRelations",
      "Remember",
      "Forget",
      "PromoteMemory",
      "SearchConversations",
      "FindPeople",
    ]);
  });

  it("registers one shared ReadConversation and no GetConversation", () => {
    const names = Object.values(FullReintersectToolkit.tools).map(({ name }) => name);

    expect(names).not.toContain("GetConversation");
    expect(names.filter((name) => name === "ReadConversation")).toHaveLength(1);
  });
});
