import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  REINTERSECT_DANA,
  REINTERSECT_SAM,
  REINTERSECT_STORY,
  REINTERSECT_STORY_ARCHIVED,
  REINTERSECT_STORY_DISMISSED,
  REINTERSECT_STORY_WAITING,
  REINTERSECT_STORY_WAITING_MIXED,
  REINTERSECT_STORY_WAITING_OUTSIDE,
} from "./reintersectTargetFixtures";
import {
  storyLifecycleOf,
  storyOutsideLead,
  storyOutsideWaiters,
  storyPhaseLabel,
  storyWaitingMemberId,
  storyWaitingPersonIds,
  storyWaitsOnViewer,
} from "./storyReference";

const VIEWER = "member-viewer";

const DANA = { personId: REINTERSECT_DANA.id, name: REINTERSECT_DANA.name, probable: false };

const SAM = { personId: REINTERSECT_SAM.id, name: REINTERSECT_SAM.name, probable: true };

describe("storyPhaseLabel", () => {
  it("names a phase that waits on no one", () => {
    expect(
      storyPhaseLabel({
        story: REINTERSECT_STORY,
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [],
      }),
    ).toBe("Doing");
    expect(
      storyPhaseLabel({
        story: { ...REINTERSECT_STORY, phase: "quiet" },
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [],
      }),
    ).toBe("Quiet");
  });

  it("names the first person it waits on and counts the rest", () => {
    expect(
      storyPhaseLabel({
        story: REINTERSECT_STORY_WAITING,
        viewerId: VIEWER,
        waitingName: Option.some("Grace"),
        outside: [],
      }),
    ).toBe("Waiting on Grace and 1 other");
  });

  it("says it waits on you before naming anyone else", () => {
    expect(
      storyPhaseLabel({
        story: { ...REINTERSECT_STORY_WAITING, waitingOnMemberIds: [VIEWER] },
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [],
      }),
    ).toBe("Waiting on you");
    expect(
      storyPhaseLabel({
        story: { ...REINTERSECT_STORY_WAITING, waitingOnMemberIds: ["member-grace", VIEWER] },
        viewerId: VIEWER,
        waitingName: Option.some("Grace"),
        outside: [],
      }),
    ).toBe("Waiting on you and 1 other");
  });

  it("falls back to the outside party's label, then to the bare phase", () => {
    const outside = { ...REINTERSECT_STORY_WAITING, waitingOnMemberIds: [] };

    expect(
      storyPhaseLabel({
        story: { ...outside, waitingOnLabel: " Northwind legal " },
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [],
      }),
    ).toBe("Waiting on Northwind legal");
    expect(
      storyPhaseLabel({
        story: outside,
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [],
      }),
    ).toBe("Waiting");
  });

  it("counts outside people beside the members it names", () => {
    expect(
      storyPhaseLabel({
        story: REINTERSECT_STORY_WAITING_MIXED,
        viewerId: VIEWER,
        waitingName: Option.some("Grace"),
        outside: [DANA],
      }),
    ).toBe("Waiting on Grace and 1 other");
    expect(
      storyPhaseLabel({
        story: { ...REINTERSECT_STORY_WAITING_MIXED, waitingOnMemberIds: [VIEWER] },
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [DANA, SAM],
      }),
    ).toBe("Waiting on you and 2 others");
  });

  it("leads with an outside person when no member is named", () => {
    expect(
      storyPhaseLabel({
        story: REINTERSECT_STORY_WAITING_OUTSIDE,
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [DANA, SAM],
      }),
    ).toBe("Waiting on Dana Whitfield and 1 other");
    expect(
      storyPhaseLabel({
        story: REINTERSECT_STORY_WAITING_OUTSIDE,
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [SAM],
      }),
    ).toBe("Waiting on Sam Lee");
  });

  it("keeps a written label ahead of outside people", () => {
    expect(
      storyPhaseLabel({
        story: { ...REINTERSECT_STORY_WAITING_OUTSIDE, waitingOnLabel: "Northwind legal" },
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [DANA],
      }),
    ).toBe("Waiting on Northwind legal");
  });
});

describe("storyOutsideLead", () => {
  it("marks the outside person the label leads with", () => {
    expect(
      storyOutsideLead({
        story: REINTERSECT_STORY_WAITING_OUTSIDE,
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [SAM, DANA],
      }),
    ).toEqual(Option.some(SAM));
  });

  it("marks nobody when a member, the viewer or a written label leads", () => {
    expect(
      storyOutsideLead({
        story: REINTERSECT_STORY_WAITING_MIXED,
        viewerId: VIEWER,
        waitingName: Option.some("Grace"),
        outside: [DANA],
      }),
    ).toEqual(Option.none());
    expect(
      storyOutsideLead({
        story: { ...REINTERSECT_STORY_WAITING_MIXED, waitingOnMemberIds: [VIEWER] },
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [DANA],
      }),
    ).toEqual(Option.none());
    expect(
      storyOutsideLead({
        story: { ...REINTERSECT_STORY_WAITING_OUTSIDE, waitingOnLabel: "Northwind legal" },
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [DANA],
      }),
    ).toEqual(Option.none());
  });

  it("marks nobody once the story stops waiting", () => {
    expect(
      storyOutsideLead({
        story: { ...REINTERSECT_STORY_WAITING_OUTSIDE, phase: "doing" },
        viewerId: VIEWER,
        waitingName: Option.none(),
        outside: [DANA],
      }),
    ).toEqual(Option.none());
  });
});

describe("story waiting reads", () => {
  it("reads the first waiting person only when the viewer isn't among them", () => {
    expect(storyWaitingMemberId({ story: REINTERSECT_STORY_WAITING, viewerId: VIEWER })).toEqual(
      Option.some("member-grace"),
    );
    expect(
      storyWaitingMemberId({
        story: { ...REINTERSECT_STORY_WAITING, waitingOnMemberIds: ["member-grace", VIEWER] },
        viewerId: VIEWER,
      }),
    ).toEqual(Option.none());
    expect(storyWaitingMemberId({ story: REINTERSECT_STORY, viewerId: VIEWER })).toEqual(
      Option.none(),
    );
  });

  it("knows when a story waits on the viewer", () => {
    expect(
      storyWaitsOnViewer({
        story: { ...REINTERSECT_STORY_WAITING, waitingOnMemberIds: [VIEWER] },
        viewerId: VIEWER,
      }),
    ).toBe(true);
    expect(storyWaitsOnViewer({ story: REINTERSECT_STORY_WAITING, viewerId: undefined })).toBe(
      false,
    );
  });

  it("reads outside people only while the story waits", () => {
    expect(storyWaitingPersonIds(REINTERSECT_STORY_WAITING_OUTSIDE)).toEqual([
      REINTERSECT_DANA.id,
      REINTERSECT_SAM.id,
    ]);
    expect(storyWaitingPersonIds({ ...REINTERSECT_STORY_WAITING_OUTSIDE, phase: "done" })).toEqual(
      [],
    );
  });

  it("keeps the story's order, flags guesses and drops people it couldn't read", () => {
    expect(
      storyOutsideWaiters({
        story: REINTERSECT_STORY_WAITING_OUTSIDE,
        people: [REINTERSECT_SAM, REINTERSECT_DANA],
      }),
    ).toEqual([DANA, SAM]);
    expect(
      storyOutsideWaiters({ story: REINTERSECT_STORY_WAITING_OUTSIDE, people: [REINTERSECT_SAM] }),
    ).toEqual([SAM]);
  });
});

describe("storyLifecycleOf", () => {
  it("prefers dismissed, then archived, and says nothing for a live story", () => {
    expect(storyLifecycleOf(REINTERSECT_STORY_DISMISSED)).toEqual(Option.some("dismissed"));
    expect(storyLifecycleOf(REINTERSECT_STORY_ARCHIVED)).toEqual(Option.some("archived"));
    expect(storyLifecycleOf({ dismissed: true, archived: true })).toEqual(Option.some("dismissed"));
    expect(storyLifecycleOf(REINTERSECT_STORY)).toEqual(Option.none());
  });
});
