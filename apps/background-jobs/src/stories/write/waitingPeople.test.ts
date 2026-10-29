import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  NO_WAITING_PEOPLE,
  STORY_WAITING_PEOPLE_MAX,
  storyWaitingOn,
  waitingPeopleOf,
  waitingPersonNames,
} from "#stories/write/waitingPeople";

const MEMBER_NAMES = new Map([
  ["member_ana", "Ana Lima"],
  ["member_kai", "Kai Brandt"],
]);

const PERSON_NAMES = new Map([
  ["person_dana", "Dana Scully"],
  ["person_eve", "Eve Moneypenny"],
]);

describe("waitingPeopleOf", () => {
  it("lists each outside person once, in the order their waits started", () => {
    expect(
      waitingPeopleOf([
        { personId: "person_dana", probable: false },
        { personId: "person_eve", probable: false },
        { personId: "person_dana", probable: false },
      ]),
    ).toStrictEqual({ personIds: ["person_dana", "person_eve"], probablePersonIds: [] });
  });

  it("marks a person probable only when every open wait on them is a guess", () => {
    expect(
      waitingPeopleOf([
        { personId: "person_dana", probable: true },
        { personId: "person_eve", probable: true },
        { personId: "person_dana", probable: false },
        { personId: "person_eve", probable: true },
      ]),
    ).toStrictEqual({
      personIds: ["person_dana", "person_eve"],
      probablePersonIds: ["person_eve"],
    });
  });

  it("caps the people a story waits on", () => {
    const waits = Array.makeBy(STORY_WAITING_PEOPLE_MAX + 5, (index) => ({
      personId: `person_${index}`,
      probable: index === STORY_WAITING_PEOPLE_MAX,
    }));

    const people = waitingPeopleOf(waits);

    expect(people.personIds).toHaveLength(STORY_WAITING_PEOPLE_MAX);
    expect(people.probablePersonIds).toStrictEqual([]);
  });

  it("waits on nobody without open waits", () => {
    expect(waitingPeopleOf([])).toStrictEqual({ personIds: [], probablePersonIds: [] });
  });
});

describe("waitingPersonNames", () => {
  it("names guessed people as probably and skips people without a name", () => {
    expect(
      waitingPersonNames({
        people: {
          personIds: ["person_dana", "person_eve", "person_gone"],
          probablePersonIds: ["person_eve"],
        },
        names: new Map([
          ["person_dana", "Dana Scully"],
          ["person_eve", "Eve Moneypenny"],
        ]),
      }),
    ).toStrictEqual(["Dana Scully", "Eve Moneypenny (probably)"]);
  });
});

describe("storyWaitingOn", () => {
  it("names members in order first, then outside people, guesses as probably", () => {
    expect(
      storyWaitingOn({
        memberIds: ["member_kai", "member_ana"],
        people: { personIds: ["person_eve", "person_dana"], probablePersonIds: ["person_eve"] },
        label: "the landlord",
        memberNames: MEMBER_NAMES,
        personNames: PERSON_NAMES,
      }),
    ).toStrictEqual(["Kai Brandt", "Ana Lima", "Eve Moneypenny (probably)", "Dana Scully"]);
  });

  it("drops members and outside people without a known name", () => {
    expect(
      storyWaitingOn({
        memberIds: ["member_gone", "member_ana"],
        people: { personIds: ["person_gone", "person_dana"], probablePersonIds: ["person_gone"] },
        label: null,
        memberNames: MEMBER_NAMES,
        personNames: PERSON_NAMES,
      }),
    ).toStrictEqual(["Ana Lima", "Dana Scully"]);
  });

  it("falls back to the trimmed label only when it names nobody", () => {
    expect(
      storyWaitingOn({
        memberIds: ["member_gone"],
        people: { personIds: ["person_gone"], probablePersonIds: [] },
        label: "  the landlord ",
        memberNames: MEMBER_NAMES,
        personNames: PERSON_NAMES,
      }),
    ).toStrictEqual(["the landlord"]);
  });

  it("waits on nobody without names or a label", () => {
    expect(
      Array.map([null, "", "   "], (label) =>
        storyWaitingOn({
          memberIds: [],
          people: NO_WAITING_PEOPLE,
          label,
          memberNames: MEMBER_NAMES,
          personNames: PERSON_NAMES,
        }),
      ),
    ).toStrictEqual([[], [], []]);
  });
});
