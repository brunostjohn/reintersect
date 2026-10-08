/// <reference types="jest" />

import type { CallParticipantView } from "./types";
import { endControl } from "./endControl";

const participant = (identity: string, isLocal = false): CallParticipantView => ({
  identity,
  kind: identity.startsWith("guest:") ? "guest" : "member",
  memberId: identity.startsWith("member:") ? identity.slice("member:".length) : null,
  roomName: null,
  isLocal,
  camera: null,
  screen: null,
  micEnabled: true,
  isSpeaking: false,
  quality: "good",
});

const self = participant("member:self", true);

it("offers ending to the last member and ends directly when they are alone", () => {
  expect(endControl({ participants: [self], canEnd: false, live: true })).toEqual({
    offered: true,
    primary: true,
    alone: true,
  });
});

it("keeps the last member's end offer when only guests remain", () => {
  expect(
    endControl({ participants: [self, participant("guest:g1")], canEnd: false, live: true }),
  ).toEqual({ offered: true, primary: true, alone: false });
});

it("offers ending for everyone only to hosts while other members are present", () => {
  const participants = [self, participant("member:other")];

  expect(endControl({ participants, canEnd: false, live: true }).offered).toBe(false);
  expect(endControl({ participants, canEnd: true, live: true })).toEqual({
    offered: true,
    primary: false,
    alone: false,
  });
});

it("never offers ending once the call is no longer live", () => {
  expect(endControl({ participants: [self], canEnd: true, live: false }).offered).toBe(false);
});
