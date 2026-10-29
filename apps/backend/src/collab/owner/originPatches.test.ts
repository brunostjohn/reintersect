import { describe, expect, it } from "@effect/vitest";
import { HashMap, Option } from "effect";
import { FlushBlockOrigin } from "#collab/types";
import { compactOriginPatches, settleCopiedOrigins, summarizeOrigins } from "./originPatches";

const agent = (writeId: string, requestedByMemberId: string | null, at: number) =>
  FlushBlockOrigin.AgentUpdated({ blockId: "p1", writeId, requestedByMemberId, at });

describe("block origin patches", () => {
  it("keeps only the latest of back-to-back updates of the same kind to a block", () => {
    const patches = [
      FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: 1 }),
      FlushBlockOrigin.PersonUpdated({ blockId: "p2", at: 1 }),
      FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: 2 }),
      agent("w1", null, 3),
      agent("w2", null, 4),
      agent("ask", "alice", 5),
      FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: 6 }),
    ];

    expect(compactOriginPatches(patches)).toEqual([
      FlushBlockOrigin.PersonUpdated({ blockId: "p2", at: 1 }),
      FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: 2 }),
      agent("w2", null, 4),
      agent("ask", "alice", 5),
      FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: 6 }),
    ]);
  });

  it("never drops a creation, removal or editor change", () => {
    const patches = [
      FlushBlockOrigin.PersonCreated({ blockId: "p1", at: 1 }),
      FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: 2 }),
      FlushBlockOrigin.Editors({ blockId: "p1", memberIds: ["alice"], createdByMemberId: "alice" }),
      FlushBlockOrigin.PersonUpdated({ blockId: "p1", at: 3 }),
      FlushBlockOrigin.Removed({ blockId: "p1", at: 4 }),
    ];

    expect(compactOriginPatches(patches)).toEqual(patches);
  });

  it("protects a block a person wrote and lets the writer revise its own", () => {
    const origins = summarizeOrigins(HashMap.empty(), [
      FlushBlockOrigin.PersonCreated({ blockId: "mine", at: 7 }),
      FlushBlockOrigin.AgentCreated({
        blockId: "theirs",
        writeId: "w1",
        requestedByMemberId: null,
        at: 8,
      }),
      FlushBlockOrigin.Removed({ blockId: "theirs", at: 9 }),
    ]);

    expect(HashMap.get(origins, "mine")).toEqual(
      Option.some({
        owner: "person",
        humanAuthored: true,
        lastHumanEditAt: 7,
        lastAgentWriteId: null,
      }),
    );
    expect(HashMap.get(origins, "theirs")).toEqual(
      Option.some({
        owner: "writer",
        humanAuthored: false,
        lastHumanEditAt: null,
        lastAgentWriteId: "w1",
      }),
    );
  });

  it("replaces an absorbed block's placeholder with its source origin and keeps a later edit", () => {
    const placeholder = summarizeOrigins(HashMap.empty(), [
      FlushBlockOrigin.Copied({ blockId: "p7", fromStoryId: "story2", writeId: "absorb", at: 1 }),
      FlushBlockOrigin.PersonUpdated({ blockId: "p7", at: 5000 }),
    ]);
    const settled = settleCopiedOrigins(placeholder, [
      {
        blockId: "p7",
        origin: {
          createdByKind: "agent",
          createdByMemberId: null,
          createdByAgentWriteId: "w0",
          owner: "writer",
          requestedByMemberId: null,
          humanAuthored: false,
          lastHumanEditAt: new Date(1000),
          lastHumanEditorIds: [],
          lastAgentEditAt: new Date(500),
          lastAgentWriteId: "w0",
        },
      },
    ]);

    expect(HashMap.get(placeholder, "p7")).toEqual(
      Option.some({
        owner: "person",
        humanAuthored: true,
        lastHumanEditAt: 5000,
        lastAgentWriteId: null,
      }),
    );
    expect(HashMap.get(settled, "p7")).toEqual(
      Option.some({
        owner: "writer",
        humanAuthored: false,
        lastHumanEditAt: 5000,
        lastAgentWriteId: "w0",
      }),
    );
  });
});
