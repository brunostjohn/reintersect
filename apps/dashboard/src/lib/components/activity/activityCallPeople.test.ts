import { describe, expect, it } from "vitest";
import { callFixture, callParticipantFixture } from "$lib/components/calls/block/callFixtures";
import { activityCallPeople } from "./activityCallPeople";

const invite = (email: string, extra: Record<string, unknown> = {}) => ({
  id: `invite-${email}`,
  email,
  cancelledAt: null,
  participantId: null,
  rsvp: null,
  ...extra,
});

describe("activityCallPeople", () => {
  it("lists members, then open email invites, with what each has said", () => {
    const call = callFixture({
      status: "scheduled",
      participants: [
        callParticipantFixture({ firstName: "Ada", firstJoinedAt: null, present: false }),
        callParticipantFixture({
          firstName: "Sam",
          firstJoinedAt: null,
          present: false,
          rsvp: "declined",
        }),
      ],
      invites: [
        invite("jo@bramble.dev", { rsvp: "going" }),
        invite("old@bramble.dev", { cancelledAt: 1 }),
      ] as never,
    });

    expect(activityCallPeople(call).map(({ name, state, email }) => [name, state, email])).toEqual([
      ["Ada Lovelace", "invited", false],
      ["Sam Lovelace", "declined", false],
      ["jo@bramble.dev", "going", true],
    ]);
  });

  it("keeps only who joined once the call has ended", () => {
    const call = callFixture({
      status: "ended",
      participants: [
        callParticipantFixture({ firstName: "Ada", present: true }),
        callParticipantFixture({ firstName: "Sam", firstJoinedAt: null, present: false }),
      ],
      invites: [invite("jo@bramble.dev")] as never,
    });

    expect(activityCallPeople(call).map(({ name, state }) => [name, state])).toEqual([
      ["Ada Lovelace", "joined"],
    ]);
  });

  it("shows who is in a live call as here", () => {
    const call = callFixture({
      status: "live",
      participants: [callParticipantFixture({ firstName: "Ada", present: true })],
    });

    expect(activityCallPeople(call)[0]?.state).toBe("here");
  });
});
