import { describe, expect, it } from "@effect/vitest";
import { reactionCopyId, reactionCopyIds, slackReactionKey } from "#connect/reactions/copies";

const CUID_SHAPE = /^[a-z][0-9a-z]{23}$/;

describe("reaction copy ids", () => {
  it("derives one stable, cuid-shaped id per origin reaction and target peer", () => {
    const id = reactionCopyId({ originKey: "reaction-1", targetPeerId: "peer-guest" });

    expect(id).toMatch(CUID_SHAPE);
    expect(reactionCopyId({ originKey: "reaction-1", targetPeerId: "peer-guest" })).toBe(id);
    expect(reactionCopyId({ originKey: "reaction-1", targetPeerId: "peer-other" })).not.toBe(id);
    expect(reactionCopyId({ originKey: "reaction-2", targetPeerId: "peer-guest" })).not.toBe(id);
  });

  it("also targets the copy a backfill relayed from the host's own copy", () => {
    const hostCopy = reactionCopyId({ originKey: "reaction-1", targetPeerId: "peer-host" });

    expect(
      reactionCopyIds({
        originKey: "reaction-1",
        targetPeerId: "peer-late",
        sourcePeerId: "peer-guest",
        hostPeerId: "peer-host",
      }),
    ).toEqual([
      reactionCopyId({ originKey: "reaction-1", targetPeerId: "peer-late" }),
      reactionCopyId({ originKey: hostCopy, targetPeerId: "peer-late" }),
    ]);
  });

  it("has only the direct copy when the host is the source or the target", () => {
    const direct = reactionCopyId({ originKey: "reaction-1", targetPeerId: "peer-guest" });

    expect(
      reactionCopyIds({
        originKey: "reaction-1",
        targetPeerId: "peer-guest",
        sourcePeerId: "peer-host",
        hostPeerId: "peer-host",
      }),
    ).toEqual([direct]);
    expect(
      reactionCopyIds({
        originKey: "reaction-1",
        targetPeerId: "peer-host",
        sourcePeerId: "peer-guest",
        hostPeerId: "peer-host",
      }),
    ).toEqual([reactionCopyId({ originKey: "reaction-1", targetPeerId: "peer-host" })]);
    expect(
      reactionCopyIds({
        originKey: "reaction-1",
        targetPeerId: "peer-guest",
        sourcePeerId: "peer-slack",
        hostPeerId: null,
      }),
    ).toEqual([direct]);
  });

  it("keys a Slack reaction by channel peer, message, person and emoji", () => {
    expect(
      slackReactionKey({ sourcePeerId: "peer-slack", ts: "1.1", user: "U1", reaction: "+1" }),
    ).toBe("slack:peer-slack:1.1:U1:+1");
  });
});
