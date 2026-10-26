/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { activityCallPeople } from "./activityCallRoster";

type CallSource = Parameters<typeof activityCallPeople>[0];

const member = (firstName: string, extra: Record<string, unknown> = {}) => ({
  id: `participant-${firstName}`,
  memberId: `member-${firstName}`,
  kind: "member",
  guestName: null,
  identity: `member-${firstName}`,
  member: { user: { firstName, lastName: "Lovelace", name: `${firstName} Lovelace` } },
  present: false,
  firstJoinedAt: null,
  rsvp: null,
  ...extra,
});

const invite = (email: string, extra: Record<string, unknown> = {}) => ({
  id: `invite-${email}`,
  email,
  cancelledAt: null,
  participantId: null,
  rsvp: null,
  ...extra,
});

const callOf = (status: string, participants: unknown[], invites: unknown[] = []) =>
  ({ status, participants, invites }) as unknown as CallSource;

const summaryOf = (call: CallSource) =>
  activityCallPeople(call).map(({ person, state, email }) => [person.name, state, email]);

describe("activityCallPeople", () => {
  it("lists members, then open email invites, with what each has said", () => {
    const call = callOf(
      "scheduled",
      [member("Ada"), member("Sam", { rsvp: "declined" }), member("Bot", { kind: "agent" })],
      [
        invite("jo@bramble.dev", { rsvp: "going" }),
        invite("old@bramble.dev", { cancelledAt: 1 }),
        invite("ada@bramble.dev", { participantId: "participant-Ada" }),
      ],
    );

    expect(summaryOf(call)).toEqual([
      ["Ada Lovelace", "invited", false],
      ["Sam Lovelace", "declined", false],
      ["jo@bramble.dev", "going", true],
    ]);
  });

  it("keeps only who joined once the call has ended", () => {
    const call = callOf(
      "ended",
      [member("Ada", { present: true, firstJoinedAt: 1 }), member("Sam")],
      [invite("jo@bramble.dev")],
    );

    expect(summaryOf(call)).toEqual([["Ada Lovelace", "joined", false]]);
  });

  it("shows who is in a live call as here", () => {
    const call = callOf("live", [member("Ada", { present: true, firstJoinedAt: 1 })]);

    expect(activityCallPeople(call)[0]?.state).toBe("here");
  });
});
