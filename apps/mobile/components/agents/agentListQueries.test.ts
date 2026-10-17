/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  agentListFilterCountQueries,
  agentListFirstPageQuery,
  agentListPageQuery,
} from "./agentListQueries";

jest.mock("@reintersect/zero", () => ({
  AGENT_CONVERSATIONS_PAGE_SIZE: 50,
  getAgentConversationsPageQuery: (args: unknown) => ({ name: "ai.conversations", args }),
  getAgentConversationsFilterCountQuery: (filter: string) => ({ name: "ai.count", filter }),
}));

describe("agent list queries", () => {
  it("builds the first page with the same args the web's initial page uses", () => {
    expect(agentListFirstPageQuery()).toEqual({
      name: "ai.conversations",
      args: { dir: "backward", limit: 50, start: null, filter: undefined },
    });
  });

  it("keeps the filter and the grown limit on later pages", () => {
    expect(agentListPageQuery({ filter: "running", limit: 100 })).toEqual({
      name: "ai.conversations",
      args: { dir: "backward", limit: 100, start: null, filter: "running" },
    });
  });

  it("lists the four counted filters in menu order", () => {
    expect(agentListFilterCountQueries()).toEqual([
      { name: "ai.count", filter: "running" },
      { name: "ai.count", filter: "failed" },
      { name: "ai.count", filter: "sharedWithMe" },
      { name: "ai.count", filter: "sharedByMe" },
    ]);
  });
});
