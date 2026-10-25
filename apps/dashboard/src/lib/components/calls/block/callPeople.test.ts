import type { CallRecord } from "$lib/components/calls/callRecord";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { callFixture, callParticipantFixture, externalParticipantFixture } from "./callFixtures";
import {
  groupCallRsvps,
  participantName,
  presenceFaces,
  presentParticipants,
  recapDeletedLabel,
  toCallPerson,
  viewerInvitation,
} from "./callPeople";

const invite = (id: string, rsvp: "going" | "maybe" | "declined" | null, cancelledAt = null) =>
  ({
    id,
    email: `${id}@example.com`,
    cancelledAt,
    rsvp,
  }) as unknown as CallRecord["invites"][number];

const participants = [
  callParticipantFixture({ firstName: "Ada", invitedAt: 1, rsvp: "going" }),
  callParticipantFixture({ firstName: "Sam", invitedAt: 1, rsvp: "maybe" }),
  callParticipantFixture({ firstName: "Noor", invitedAt: 1, rsvp: null }),
  callParticipantFixture({ firstName: "Lena", invitedAt: null, rsvp: null }),
  callParticipantFixture({
    firstName: "Priya",
    kind: "guest",
    memberId: null,
    invitedAt: 1,
    rsvp: "going",
  }),
];

describe("groupCallRsvps", () => {
  it("groups invited members and live email invites by answer, in a fixed order", () => {
    const groups = groupCallRsvps({
      participants,
      invites: [
        invite("guest-a", "going"),
        invite("guest-b", "declined"),
        invite("guest-c", null),
        { ...invite("guest-d", "going"), cancelledAt: 5 } as CallRecord["invites"][number],
      ],
    });

    expect(
      groups.map(({ key, label, people }) => [key, label, people.map(({ name }) => name)]),
    ).toStrictEqual([
      ["going", "Going", ["Ada Lovelace", "guest-a@example.com"]],
      ["maybe", "Maybe", ["Sam Lovelace"]],
      ["declined", "Can't", ["guest-b@example.com"]],
      ["pending", "No answer", ["Noor Lovelace", "guest-c@example.com"]],
    ]);
  });

  it("drops empty groups and returns nothing without invitations", () => {
    expect(groupCallRsvps({ participants: [], invites: [] })).toStrictEqual([]);
    expect(
      groupCallRsvps({ participants: participants.slice(0, 1), invites: [] }).map(({ key }) => key),
    ).toStrictEqual(["going"]);
  });
});

describe("viewerInvitation", () => {
  it("finds the viewer's own invited row only", () => {
    expect(viewerInvitation({ participants }, "member-sam")?.rsvp).toBe("maybe");
    expect(viewerInvitation({ participants }, "member-lena")).toBeUndefined();
    expect(viewerInvitation({ participants }, "member-nobody")).toBeUndefined();
  });
});

describe("recapDeletedLabel", () => {
  const deletedBy = (recapDeletedById: string | null) =>
    callFixture({ status: "ended", recapDeletedAt: 1, recapDeletedById });

  it("names the organiser or a participant who deleted the recap, and the viewer as you", () => {
    expect(recapDeletedLabel({ call: deletedBy("member-ada") })).toBe("Recap deleted by Ada");
    expect(recapDeletedLabel({ call: deletedBy("member-sam") })).toBe("Recap deleted by Sam");
    expect(recapDeletedLabel({ call: deletedBy("member-sam"), viewerMemberId: "member-sam" })).toBe(
      "You deleted the recap",
    );
  });

  it("uses the looked-up name when the deleter was not on the call", () => {
    expect(recapDeletedLabel({ call: deletedBy("member-admin"), deleterName: "Priya" })).toBe(
      "Recap deleted by Priya",
    );
    expect(recapDeletedLabel({ call: deletedBy("member-admin") })).toBe("Recap deleted");
    expect(recapDeletedLabel({ call: deletedBy(null) })).toBe("Recap deleted");
  });
});

describe("participantName", () => {
  it("names someone from a connected workspace with their workspace", () => {
    const dana = externalParticipantFixture({ name: "Dana Okafor", workspace: "Rocicorp" });

    expect(participantName(dana)).toBe("Dana Okafor · Rocicorp");
    expect(toCallPerson(dana)).toMatchObject({ memberId: null, name: "Dana Okafor · Rocicorp" });
  });

  it("falls back to the plain name when the workspace is unknown", () => {
    const dana = externalParticipantFixture({ name: "Dana Okafor", workspace: "" });

    expect(participantName(dana)).toBe("Dana Okafor");
  });

  it("names a voice by its person, or by its number on the device", () => {
    const voice = callParticipantFixture({
      id: "voice-9",
      kind: "voice",
      memberId: null,
      member: undefined,
      voiceIndex: 9,
      deviceParticipantId: "participant-room",
    });

    expect(participantName(voice, new Map([["voice-9", 2]]))).toBe(
      m.calls_room_voice_label({ number: 2 }),
    );
    expect(participantName({ ...voice, person: { name: "Priya Raman" } })).toBe("Priya Raman");
  });
});

describe("presentParticipants", () => {
  const room = callParticipantFixture({ firstName: "Room", present: true });
  const voice = (id: string, deviceParticipantId: string) =>
    callParticipantFixture({
      id,
      kind: "voice",
      memberId: null,
      member: undefined,
      present: false,
      voiceIndex: 0,
      deviceParticipantId,
    });

  it("brings in the voices heard on a device that is in the call", () => {
    const people = presentParticipants([
      room,
      voice("voice-a", room.id),
      voice("voice-b", room.id),
      voice("voice-gone", "participant-left"),
      callParticipantFixture({ firstName: "Lena", present: false }),
    ]);

    expect(people.map(({ id }) => id)).toEqual([room.id, "voice-a", "voice-b"]);
    expect(presenceFaces(people.map((person) => toCallPerson(person))).map(({ id }) => id)).toEqual(
      ["voice-a", "voice-b"],
    );
  });
});
