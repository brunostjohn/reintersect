/// <reference types="jest" />

import type { HostedBlock } from "./types";
import { renderHook } from "@testing-library/react-native";
import { useIntegrationBlockData } from "./useIntegrationBlockData";

type Result = readonly [unknown, { type: "unknown" | "complete" | "error" }];

const mockResults: { current: Record<string, Result> } = { current: {} };
const mockQueried: { current: Array<string> } = { current: [] };

jest.mock("@reintersect/zero", () => {
  const named = (name: string) => (args?: unknown) => ({ name, args });

  return {
    queries: {
      integrationBlocks: {
        byId: named("byId"),
        viewerValues: named("viewerValues"),
        tallies: named("tallies"),
      },
      integrationBlockMirrors: { byId: named("mirrorById") },
      circles: { myCircles: named("myCircles") },
      people: { typersMembers: named("typersMembers") },
    },
  };
});
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: { name: string } | false) => {
    if (query) mockQueried.current.push(query.name);

    return (query && mockResults.current[query.name]) || [undefined, { type: "unknown" }];
  },
}));
jest.mock("@/hooks/useMe", () => ({
  useMe: () => ({
    me: { id: "member_viewer", user: { name: "Viewer", image: null } },
    isAdminOrOwner: false,
  }),
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member_viewer" }));
jest.mock("@/lib/apolloCdn", () => ({ wrapApollo: () => undefined }));

const ORIGIN = {
  id: "block_1",
  revision: 0,
  final: false,
  tree: {},
  summary: "Poll",
  reopenable: true,
  createdByMemberId: "member_viewer",
  teamId: "circle_1",
  staleAfter: null,
  audienceSlots: [],
  install: { kind: "Workspace", memberId: null },
};

const read = (blockId: string) => renderHook(() => useIntegrationBlockData(blockId)).result.current;

beforeEach(() => {
  mockQueried.current = [];
  mockResults.current = {
    myCircles: [[], { type: "complete" }],
    viewerValues: [[{ input: "i:venue", value: ["lisbon"] }], { type: "complete" }],
    tallies: [[], { type: "complete" }],
  };
});

describe("useIntegrationBlockData", () => {
  it("maps the origin row for the signed-in viewer", () => {
    mockResults.current.byId = [ORIGIN, { type: "complete" }];

    expect(read("block_1")).toMatchObject({
      row: { id: "block_1", canReopen: true },
      viewer: { memberId: "member_viewer", name: "Viewer" },
      viewerValues: [{ input: "i:venue", value: ["lisbon"] }],
      failed: false,
    });
  });

  it("holds tallies back until the query has data", () => {
    mockResults.current.tallies = [[], { type: "unknown" }];
    expect(read("block_1").tallies).toBeUndefined();

    mockResults.current.tallies = [[], { type: "complete" }];
    expect(read("block_1").tallies).toEqual([]);
  });

  it("names the voters behind each tally", () => {
    mockResults.current.tallies = [
      [{ input: "i:venue", value: "lisbon", count: 1, voters: ["member_a"] }],
      { type: "unknown" },
    ];
    mockResults.current.typersMembers = [
      [{ id: "member_a", user: { firstName: "Ada", lastName: "Lovelace" } }],
      { type: "complete" },
    ];

    expect(read("block_1").tallies).toEqual([
      {
        input: "i:venue",
        value: "lisbon",
        count: 1,
        voters: [{ memberId: "member_a", name: "Ada Lovelace", imageUrl: undefined }],
      },
    ]);
  });

  it("reads a block its page row preloaded without querying it again", () => {
    mockResults.current.tallies = [[], { type: "unknown" }];
    const hosted = {
      ...ORIGIN,
      summary: "Hosted poll",
      viewerValues: [{ input: "i:venue", value: ["porto"] }],
      tallies: [],
    } as unknown as HostedBlock;
    const result = renderHook(() => useIntegrationBlockData("block_1", hosted)).result.current;

    expect(result).toMatchObject({
      row: { id: "block_1", summary: "Hosted poll" },
      viewerValues: [{ input: "i:venue", value: ["porto"] }],
      tallies: [],
      failed: false,
    });
    expect(mockQueried.current).not.toContain("byId");
    expect(mockQueried.current).not.toContain("viewerValues");
    expect(mockQueried.current).not.toContain("tallies");
  });

  it("reads mirror ids from the mirror query and reports its failure", () => {
    mockResults.current.byId = [ORIGIN, { type: "complete" }];
    mockResults.current.mirrorById = [undefined, { type: "error" }];

    expect(read("mirror_1")).toMatchObject({ row: undefined, failed: true });
  });
});
