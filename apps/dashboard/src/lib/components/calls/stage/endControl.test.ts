import { describe, expect, it } from "vitest";
import {
  AGENT_PARTICIPANT,
  EXTERNAL_PARTICIPANT,
  GUEST_PARTICIPANT,
  makeParticipant,
} from "$lib/components/calls/stories/fixtures";
import { endControl } from "./endControl";

const SELF = makeParticipant({ identity: "member:self", name: "Ada Lovelace", isLocal: true });
const OTHER_MEMBER = makeParticipant({ identity: "member:grace", name: "Grace Hopper" });

describe("endControl", () => {
  it("makes End the primary action for a member alone in the room", () => {
    expect(
      endControl({
        participants: [SELF],
        viewer: "member",
        canEnd: false,
        live: true,
        pending: false,
      }),
    ).toEqual({ offered: true, primary: true, alone: true, pending: false });
  });

  it("keeps End primary for the last member while guests are still in", () => {
    expect(
      endControl({
        participants: [SELF, GUEST_PARTICIPANT, AGENT_PARTICIPANT],
        viewer: "member",
        canEnd: false,
        live: true,
        pending: true,
      }),
    ).toEqual({ offered: true, primary: true, alone: false, pending: true });
  });

  it("keeps Leave primary while another member is in and offers End only to managers", () => {
    const participants = [SELF, OTHER_MEMBER, GUEST_PARTICIPANT];

    expect(
      endControl({ participants, viewer: "member", canEnd: false, live: true, pending: false }),
    ).toEqual({
      offered: false,
      primary: false,
      alone: false,
      pending: false,
    });
    expect(
      endControl({ participants, viewer: "member", canEnd: true, live: true, pending: false }),
    ).toEqual({
      offered: true,
      primary: false,
      alone: false,
      pending: false,
    });
  });

  it("returns the pill to Leave once the room is no longer live", () => {
    expect(
      endControl({
        participants: [SELF],
        viewer: "member",
        canEnd: false,
        live: false,
        pending: false,
      }),
    ).toEqual({ offered: false, primary: false, alone: true, pending: false });
  });

  it("never offers End to a guest, even when no member is present", () => {
    const guest = { ...GUEST_PARTICIPANT, isLocal: true };

    expect(
      endControl({
        participants: [guest],
        viewer: "guest",
        canEnd: false,
        live: true,
        pending: false,
      }),
    ).toEqual({ offered: false, primary: false, alone: true, pending: false });
  });

  it("keeps Leave primary for a member while someone from a connected workspace is in", () => {
    expect(
      endControl({
        participants: [SELF, EXTERNAL_PARTICIPANT, GUEST_PARTICIPANT],
        viewer: "member",
        canEnd: false,
        live: true,
        pending: false,
      }),
    ).toEqual({ offered: false, primary: false, alone: false, pending: false });
  });

  it("makes End primary for the last person from a connected workspace with guests in", () => {
    const self = { ...EXTERNAL_PARTICIPANT, isLocal: true };

    expect(
      endControl({
        participants: [self, GUEST_PARTICIPANT, AGENT_PARTICIPANT],
        viewer: "external",
        canEnd: false,
        live: true,
        pending: false,
      }),
    ).toEqual({ offered: true, primary: true, alone: false, pending: false });
  });
});
