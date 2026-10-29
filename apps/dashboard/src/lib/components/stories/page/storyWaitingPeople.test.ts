import { describe, expect, it } from "vitest";
import {
  storyWaitingPeople,
  storyWaitingPeopleSettled,
  storyWaitingPersonName,
} from "./storyWaitingPeople";

const STORY = {
  phase: "waiting" as const,
  waitingOnPersonIds: ["person_dana", "person_sam"],
  waitingOnProbablePersonIds: ["person_sam"],
};

const DANA = { id: "person_dana", name: "Dana Whitfield", memberId: null, member: undefined };

const SAM = { id: "person_sam", name: "Sam Lee", memberId: null, member: undefined };

describe("storyWaitingPeople", () => {
  it("lists the outside people in the story's order and flags the guesses", () => {
    expect(storyWaitingPeople({ story: STORY, rows: [SAM, DANA] })).toEqual([
      {
        personId: "person_dana",
        name: "Dana Whitfield",
        probable: false,
        memberId: null,
        user: null,
      },
      { personId: "person_sam", name: "Sam Lee", probable: true, memberId: null, user: null },
    ]);
  });

  it("shows nobody it hasn't read yet and nobody once the story stops waiting", () => {
    expect(storyWaitingPeople({ story: STORY, rows: [SAM] })).toHaveLength(1);
    expect(storyWaitingPeople({ story: { ...STORY, phase: "doing" }, rows: [DANA, SAM] })).toEqual(
      [],
    );
  });

  it("carries a linked member's face", () => {
    const user = { name: "Dana Whitfield", firstName: "Dana", lastName: "Whitfield", image: null };

    expect(
      storyWaitingPeople({
        story: STORY,
        rows: [{ ...DANA, memberId: "member_dana", member: { user } }],
      })[0],
    ).toMatchObject({ memberId: "member_dana", user });
  });
});

describe("storyWaitingPeopleSettled", () => {
  it("settles once every outside person is read, the read completes or it fails", () => {
    expect(
      storyWaitingPeopleSettled({ story: STORY, rows: [DANA], complete: false, failed: false }),
    ).toBe(false);
    expect(
      storyWaitingPeopleSettled({
        story: STORY,
        rows: [DANA, SAM],
        complete: false,
        failed: false,
      }),
    ).toBe(true);
    expect(
      storyWaitingPeopleSettled({ story: STORY, rows: [], complete: true, failed: false }),
    ).toBe(true);
    expect(
      storyWaitingPeopleSettled({ story: STORY, rows: [], complete: false, failed: true }),
    ).toBe(true);
  });

  it("never waits for a story with no outside people", () => {
    expect(
      storyWaitingPeopleSettled({
        story: { ...STORY, waitingOnPersonIds: [] },
        rows: [],
        complete: false,
        failed: false,
      }),
    ).toBe(true);
  });
});

describe("storyWaitingPersonName", () => {
  it("reads a guessed person as probably them", () => {
    const [dana, sam] = storyWaitingPeople({ story: STORY, rows: [DANA, SAM] });

    expect(dana && storyWaitingPersonName(dana)).toBe("Dana Whitfield");
    expect(sam && storyWaitingPersonName(sam)).toBe("Probably Sam Lee");
  });
});
