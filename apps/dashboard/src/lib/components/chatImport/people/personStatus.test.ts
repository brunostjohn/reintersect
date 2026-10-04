import { describe, expect, it } from "vitest";
import {
  isAlreadyHere,
  isInvitable,
  personEmail,
  personOutcome,
  personStatus,
} from "./personStatus";

const person = {
  matchedMemberId: null,
  matchedUserId: null,
  contact: { email: "ada@acme.com" },
};

describe("personStatus", () => {
  it("marks matched members as already here", () => {
    expect(personStatus({ ...person, matchedMemberId: "member-1", matchedUserId: "user-1" })).toBe(
      "alreadyHere",
    );
  });

  it("marks matched users without a membership as having an account", () => {
    expect(personStatus({ ...person, matchedUserId: "user-1" })).toBe("hasAccount");
  });

  it("invites people with an email and no match", () => {
    expect(personStatus(person)).toBe("willInvite");
  });

  it("flags people without a usable email", () => {
    expect(personStatus({ ...person, contact: undefined })).toBe("noEmail");
    expect(personStatus({ ...person, contact: { email: null } })).toBe("noEmail");
    expect(personStatus({ ...person, contact: { email: "  " } })).toBe("noEmail");
  });

  it("keeps already-here ahead of a missing email", () => {
    expect(personStatus({ ...person, matchedMemberId: "member-1", contact: undefined })).toBe(
      "alreadyHere",
    );
  });
});

describe("personEmail", () => {
  it("trims the contact email", () => {
    expect(personEmail({ ...person, contact: { email: " ada@acme.com " } })).toBe("ada@acme.com");
  });
});

describe("isAlreadyHere", () => {
  const unmatched = { matchedMemberId: null, inviteStatus: "notInvited" as const };

  it("treats matched, already member and joined people as already here", () => {
    expect(isAlreadyHere({ ...unmatched, matchedMemberId: "member-1" })).toBe(true);
    expect(isAlreadyHere({ ...unmatched, inviteStatus: "alreadyMember" })).toBe(true);
    expect(isAlreadyHere({ ...unmatched, inviteStatus: "joined" })).toBe(true);
    expect(isAlreadyHere(unmatched)).toBe(false);
  });
});

describe("isInvitable", () => {
  it("only allows people who can receive an invite", () => {
    expect(isInvitable("willInvite")).toBe(true);
    expect(isInvitable("hasAccount")).toBe(true);
    expect(isInvitable("alreadyHere")).toBe(false);
    expect(isInvitable("noEmail")).toBe(false);
  });
});

describe("personOutcome", () => {
  const invitee = { ...person, inviteStatus: "notInvited" as const };

  it("reads what the invite step did for each person", () => {
    expect(personOutcome({ ...invitee, inviteStatus: "invited" })).toBe("invited");
    expect(personOutcome({ ...invitee, inviteStatus: "failed" })).toBe("inviteFailed");
    expect(personOutcome(invitee)).toBe("notInvited");
    expect(personOutcome({ ...invitee, contact: undefined })).toBe("noEmail");
  });

  it("treats matched members and existing memberships as already here", () => {
    expect(personOutcome({ ...invitee, matchedMemberId: "member-1" })).toBe("alreadyHere");
    expect(personOutcome({ ...invitee, inviteStatus: "alreadyMember" })).toBe("alreadyHere");
  });
});
