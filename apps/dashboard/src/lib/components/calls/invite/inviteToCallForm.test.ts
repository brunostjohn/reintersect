import { describe, expect, it } from "vitest";
import { callFixture, callParticipantFixture } from "$lib/components/calls/block/callFixtures";
import {
  callInviteEmails,
  callMemberIds,
  inviteSelectionState,
  inviteToCallArgs,
  rejectedEmailErrors,
} from "./inviteToCallForm";

describe("inviteToCallForm", () => {
  it("collects everyone already in or invited to the call", () => {
    const call = callFixture({
      participants: [
        callParticipantFixture({ firstName: "Ada" }),
        callParticipantFixture({ firstName: "Guest", kind: "guest", memberId: null }),
      ],
      invites: [{ email: "Sam@Example.com" }] as never,
    });

    expect(callMemberIds(call)).toStrictEqual(new Set(["member-ada"]));
    expect(callInviteEmails(call)).toStrictEqual(new Set(["sam@example.com"]));
  });

  it("waits for a selection and caps each list", () => {
    expect(inviteSelectionState({ memberCount: 0, emailCount: 0 })).toBe("empty");
    expect(inviteSelectionState({ memberCount: 1, emailCount: 0 })).toBe("ready");
    expect(inviteSelectionState({ memberCount: 0, emailCount: 51 })).toBe("too_many");
  });

  it("names every rejected address under the reason it was rejected for", () => {
    expect(
      rejectedEmailErrors([
        { email: "guest@example.com", status: "valid" },
        { email: "guest@example.com", status: "rejected", reason: "alreadyAdded" },
        { email: "already@example.com", status: "rejected", reason: "pendingInvite" },
        { email: "sam@example", status: "rejected", reason: "invalidEmail" },
        { email: "tom@", status: "rejected", reason: "invalidEmail" },
        { email: "noor@", status: "rejected", reason: "invalidEmail" },
      ]),
    ).toStrictEqual([
      "sam@example, tom@ and noor@ aren't valid email addresses.",
      "already@example.com is already invited to this meeting.",
      "You've added guest@example.com twice.",
    ]);
  });

  it("uses the singular for one address and says nothing when every address is fine", () => {
    expect(
      rejectedEmailErrors([{ email: "sam@example", status: "rejected", reason: "invalidEmail" }]),
    ).toStrictEqual(["sam@example isn't a valid email address."]);
    expect(rejectedEmailErrors([{ email: "guest@example.com", status: "valid" }])).toStrictEqual(
      [],
    );
  });

  it("gives every invitee a fresh id", () => {
    const ids = ["p-1", "i-1"];

    expect(
      inviteToCallArgs({
        callId: "call-1",
        memberIds: ["member-sam"],
        emails: ["guest@example.com"],
        createId: () => ids.shift() ?? "",
      }),
    ).toStrictEqual({
      callId: "call-1",
      members: [{ participantId: "p-1", memberId: "member-sam" }],
      emails: [{ inviteId: "i-1", email: "guest@example.com" }],
    });
  });
});
