import type { Track } from "livekit-client";
import { describe, expect, it } from "vitest";
import { makeParticipant } from "$lib/components/calls/stories/fixtures";
import { PIP_TILE_LIMIT, pipTiles } from "./pipTiles";

const CAMERA = { sid: "camera" } as unknown as Track;

const self = makeParticipant({ identity: "member:self", name: "Ada Lovelace", isLocal: true });
const grace = makeParticipant({ identity: "member:grace", name: "Grace Hopper" });
const alan = makeParticipant({ identity: "member:alan", name: "Alan Turing", cameraTrack: CAMERA });
const priya = makeParticipant({ identity: "guest:priya", name: "Priya", isSpeaking: true });
const katherine = makeParticipant({ identity: "member:katherine", name: "Katherine Johnson" });

const identities = (participants: readonly { identity: string }[]) =>
  participants.map(({ identity }) => identity);

describe("pipTiles", () => {
  it("shows you alone when nobody else is in the call", () => {
    expect(pipTiles([self], null)).toEqual({ tiles: [self], overflow: 0 });
  });

  it("puts the pinned person first, then whoever is speaking, then cameras, and you last", () => {
    const { tiles } = pipTiles([self, grace, alan, priya], "member:grace");

    expect(identities(tiles)).toEqual([
      "member:grace",
      "guest:priya",
      "member:alan",
      "member:self",
    ]);
  });

  it("keeps the join order among people who are equal", () => {
    const { tiles } = pipTiles([grace, katherine, self], null);

    expect(identities(tiles)).toEqual(["member:grace", "member:katherine", "member:self"]);
  });

  it("counts everyone past the limit as overflow, dropping you first", () => {
    const { tiles, overflow } = pipTiles([self, grace, alan, priya, katherine], null);

    expect(tiles).toHaveLength(PIP_TILE_LIMIT);
    expect(identities(tiles)).not.toContain("member:self");
    expect(overflow).toBe(1);
  });
});
