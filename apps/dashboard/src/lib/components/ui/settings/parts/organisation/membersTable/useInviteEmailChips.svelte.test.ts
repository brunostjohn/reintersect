import { describe, expect, it } from "vitest";
import { type InviteEmailConstraints, useInviteEmailChips } from "./useInviteEmailChips.svelte";

const MEMBER_EMAIL = "ada@example.com";
const MEMBER_ID = "member_ada";
const CURRENT_USER_EMAIL = "grace@example.com";
const NEW_EMAIL = "hopper@example.com";

const constraintsWith = (
  circleMemberId: InviteEmailConstraints["circleMemberId"],
): InviteEmailConstraints => ({
  currentUserEmail: () => CURRENT_USER_EMAIL,
  memberEmails: () => new Set([MEMBER_EMAIL, CURRENT_USER_EMAIL]),
  pendingInviteEmails: () => new Set(),
  circleMemberId,
});

const circleMemberIdForMember = (email: string) => (email === MEMBER_EMAIL ? MEMBER_ID : undefined);

const statusesOf = (chips: ReturnType<typeof useInviteEmailChips>) =>
  chips.chips.map((chip) => chip.status);

describe("useInviteEmailChips", () => {
  it("keeps rejecting a workspace member when no circle can adopt them", () => {
    const chips = useInviteEmailChips(constraintsWith(() => undefined));

    chips.stageTokens(MEMBER_EMAIL);

    expect(statusesOf(chips)).toEqual(["rejected"]);
    expect(chips.error).toBe("This person is already in this workspace");
    expect(chips.hasRejectedEmail).toBe(true);
    expect(chips.circleMemberIds).toEqual([]);
  });

  it("turns a workspace member the circle can adopt into a member chip", () => {
    const chips = useInviteEmailChips(constraintsWith(circleMemberIdForMember));

    chips.stageTokens(MEMBER_EMAIL);

    expect(statusesOf(chips)).toEqual(["member"]);
    expect(chips.error).toBeUndefined();
    expect(chips.hasFieldError).toBe(false);
    expect(chips.hasRejectedEmail).toBe(false);
    expect(chips.circleMemberIds).toEqual([MEMBER_ID]);
    expect(chips.hasCircleMembers).toBe(true);
  });

  it("leaves a member chip out of the emails to invite", () => {
    const chips = useInviteEmailChips(constraintsWith(circleMemberIdForMember));

    chips.stageTokens(`${MEMBER_EMAIL} ${NEW_EMAIL}`);
    const { emailsToInvite } = chips.prepareSubmit("");

    expect(emailsToInvite).not.toContain(MEMBER_EMAIL);
    expect(statusesOf(chips)).toEqual(["member", "valid"]);
  });

  it("splits one new email and one member across both submit channels", () => {
    const chips = useInviteEmailChips(constraintsWith(circleMemberIdForMember));

    chips.stageTokens(`${NEW_EMAIL},${MEMBER_EMAIL}`);
    const { emailsToInvite } = chips.prepareSubmit("");

    expect(emailsToInvite).toEqual([NEW_EMAIL]);
    expect(chips.circleMemberIds).toEqual([MEMBER_ID]);
  });

  it("submits member chips alone with an empty invite list", () => {
    const chips = useInviteEmailChips(constraintsWith(circleMemberIdForMember));

    chips.stageTokens(MEMBER_EMAIL);

    expect(chips.canSubmit("")).toBe(true);
    expect(chips.prepareSubmit("")).toEqual({ emailsToInvite: [], staged: false });
  });

  it("clears the circle member ids when the member chip is removed", () => {
    const chips = useInviteEmailChips(constraintsWith(circleMemberIdForMember));

    chips.stageTokens(MEMBER_EMAIL);
    chips.removeChip({ email: MEMBER_EMAIL, status: "member" });

    expect(chips.chips).toEqual([]);
    expect(chips.circleMemberIds).toEqual([]);
    expect(chips.hasCircleMembers).toBe(false);
    expect(chips.canSubmit("")).toBe(false);
  });

  it("still rejects the signed in person before any circle adoption", () => {
    const chips = useInviteEmailChips(constraintsWith(() => MEMBER_ID));

    chips.stageTokens(CURRENT_USER_EMAIL);

    expect(statusesOf(chips)).toEqual(["rejected"]);
    expect(chips.error).toBe("You cannot invite yourself");
    expect(chips.circleMemberIds).toEqual([]);
  });
});
