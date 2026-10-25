import type { CallRecordParticipant } from "$lib/components/calls/callRecord";
import { describe, expect, it } from "vitest";
import { callFixture, callParticipantFixture } from "$lib/components/calls/block/callFixtures";
import { STORY_AVATAR_KEY } from "$lib/components/calls/stories/fixtures";
import { memberRecapCall } from "./recapModel";

const LABELED_AT = Date.UTC(2026, 8, 24, 16, 0);

const BRUNO_PERSON = {
  id: "person-bruno",
  name: "Bruno",
  kind: "member",
  memberId: "member-bruno",
  member: {
    id: "member-bruno",
    user: {
      id: "user-bruno",
      firstName: "Bruno",
      lastName: "St John",
      name: "Bruno St John",
      image: STORY_AVATAR_KEY,
      imageTransformedAt: null,
    },
  },
};

const DANA_PERSON = {
  id: "person-dana",
  name: "Dana Scully",
  kind: "external",
  memberId: null,
  member: undefined,
};

interface GuestOverrides {
  readonly personId?: string;
  readonly person?: typeof BRUNO_PERSON | typeof DANA_PERSON;
  readonly voiceLabeledAt?: number;
}

const guest = (overrides: GuestOverrides) =>
  ({
    ...callParticipantFixture({ firstName: "Guest" }),
    id: "participant-guest",
    kind: "guest",
    identity: "guest:participant-guest",
    memberId: null,
    member: undefined,
    guestName: "Sam",
    personId: null,
    person: undefined,
    voiceLabeledAt: null,
    ...overrides,
  }) as unknown as CallRecordParticipant;

const guestInRecap = (participant: CallRecordParticipant) => {
  const recap = memberRecapCall({
    call: callFixture({
      status: "ended",
      processingStatus: "ready",
      participants: [callParticipantFixture({ firstName: "Ada" }), participant],
    }),
    conversationTitle: "Launch",
    circle: { emoji: "", name: "Launch" },
    memberId: "member-bruno",
    deletedBy: null,
  });

  return {
    person: recap.people.find(({ id }) => id === participant.id),
    viewerParticipantIds: recap.viewerParticipantIds,
  };
};

describe("memberRecapCall for a guest someone named", () => {
  it("shows a guest named after a member with that member's name and face, still as a guest", () => {
    const { person, viewerParticipantIds } = guestInRecap(
      guest({ personId: BRUNO_PERSON.id, person: BRUNO_PERSON, voiceLabeledAt: LABELED_AT }),
    );

    expect(person?.name).toBe("Bruno St John");
    expect(person?.kind).toBe("guest");
    expect(person?.memberId).toBeNull();
    expect(person?.image?.includes(STORY_AVATAR_KEY)).toBe(true);
    expect(viewerParticipantIds).toEqual([]);
  });

  it("shows a guest named after an outside Person with that Person's name", () => {
    const { person } = guestInRecap(
      guest({ personId: DANA_PERSON.id, person: DANA_PERSON, voiceLabeledAt: LABELED_AT }),
    );

    expect(person?.name).toBe("Dana Scully");
    expect(person?.kind).toBe("guest");
  });

  it("keeps the typed name for a guest their own entry linked to a Person", () => {
    const { person } = guestInRecap(guest({ personId: DANA_PERSON.id, person: DANA_PERSON }));

    expect(person?.name).toBe("Sam");
  });
});
