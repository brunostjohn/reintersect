import type { StoryReadRow } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  storyChipView,
  storyGroupStarts,
  storyOutsideLead,
  storyOutsidePeople,
  storyOutsidePersonIds,
  storyPhaseLabel,
  storyRowFaces,
  storyRowFaceView,
  storyRowOutsideIds,
  storyRowPersonIds,
  storyRowSettled,
  storyWaitingPersonId,
} from "./storyRows";

const VIEWER = "member_viewer";

const DANA = { personId: "person_dana", name: "Dana Whitfield", probable: false };

const SAM = { personId: "person_sam", name: "Sam Lee", probable: true };

const BASE = {
  phase: "waiting",
  waitingOnMemberIds: [],
  waitingOnLabel: null,
  viewerId: VIEWER,
  firstName: Option.none(),
  outside: [],
} satisfies Parameters<typeof storyPhaseLabel>[0];

const waiting = (overrides: Partial<Parameters<typeof storyPhaseLabel>[0]> = {}) =>
  storyPhaseLabel({ ...BASE, ...overrides });

const NOTHING_SETTLES = () => false;

describe("storyGroupStarts", () => {
  it("labels the first row of the list and every change of phase", () => {
    expect(storyGroupStarts({ phaseRank: 4 }, undefined)).toBe(true);
    expect(storyGroupStarts({ phaseRank: 3 }, { phaseRank: 4 })).toBe(true);
    expect(storyGroupStarts({ phaseRank: 3 }, { phaseRank: 3 })).toBe(false);
  });

  it("draws no label against a neighbour that isn't loaded yet", () => {
    expect(storyGroupStarts({ phaseRank: 3 }, null)).toBe(false);
  });
});

describe("storyRowFaces", () => {
  it("shows the story's participants in order, once each, without the viewer", () => {
    expect(storyRowFaces(["member_grace", VIEWER, "member_kai", "member_grace"], VIEWER)).toEqual([
      "member_grace",
      "member_kai",
    ]);
  });

  it("shows nobody when the viewer is the only participant", () => {
    expect(storyRowFaces([VIEWER], VIEWER)).toEqual([]);
    expect(storyRowFaces([], VIEWER)).toEqual([]);
  });
});

describe("storyPhaseLabel", () => {
  it("names every phase that isn't waiting", () => {
    expect(storyPhaseLabel({ ...BASE, phase: "doing" })).toBe("Doing");
    expect(storyPhaseLabel({ ...BASE, phase: "discussing" })).toBe("Discussing");
    expect(storyPhaseLabel({ ...BASE, phase: "done" })).toBe("Done");
    expect(storyPhaseLabel({ ...BASE, phase: "quiet" })).toBe("Quiet");
  });

  it("puts the viewer first when the story waits on them", () => {
    expect(waiting({ waitingOnMemberIds: [VIEWER] })).toBe("Waiting on you");
    expect(waiting({ waitingOnMemberIds: ["member_grace", VIEWER] })).toBe(
      "Waiting on you and 1 other",
    );
  });

  it("names the first person once their name is known", () => {
    expect(waiting({ waitingOnMemberIds: ["member_grace"], firstName: Option.some("Grace") })).toBe(
      "Waiting on Grace",
    );
    expect(
      waiting({
        waitingOnMemberIds: ["member_grace", "member_kai", "member_mira"],
        firstName: Option.some("Grace"),
      }),
    ).toBe("Waiting on Grace and 2 others");
  });

  it("falls back to the written label, then to the bare phase", () => {
    expect(waiting({ waitingOnLabel: " the vendor " })).toBe("Waiting on the vendor");
    expect(waiting({ waitingOnLabel: "   " })).toBe("Waiting");
    expect(waiting({ waitingOnMemberIds: ["member_grace"] })).toBe("Waiting");
  });

  it("counts outside people beside the members it names", () => {
    expect(
      waiting({
        waitingOnMemberIds: ["member_grace"],
        firstName: Option.some("Grace"),
        outside: [DANA],
      }),
    ).toBe("Waiting on Grace and 1 other");
    expect(waiting({ waitingOnMemberIds: [VIEWER], outside: [DANA, SAM] })).toBe(
      "Waiting on you and 2 others",
    );
  });

  it("leads with the first outside person when no member is named", () => {
    expect(waiting({ outside: [DANA, SAM] })).toBe("Waiting on Dana Whitfield and 1 other");
    expect(waiting({ outside: [SAM] })).toBe("Waiting on Sam Lee");
    expect(waiting({ waitingOnMemberIds: ["member_grace"], outside: [SAM] })).toBe(
      "Waiting on Sam Lee and 1 other",
    );
  });

  it("keeps a written label ahead of outside people", () => {
    expect(waiting({ waitingOnLabel: "the vendor", outside: [DANA] })).toBe(
      "Waiting on the vendor",
    );
  });
});

describe("storyOutsideLead", () => {
  it("marks the outside person the label leads with", () => {
    expect(storyOutsideLead({ ...BASE, outside: [SAM, DANA] })).toEqual(Option.some(SAM));
  });

  it("marks nobody when the viewer, a member or a written label leads", () => {
    expect(storyOutsideLead({ ...BASE, waitingOnMemberIds: [VIEWER], outside: [DANA] })).toEqual(
      Option.none(),
    );
    expect(
      storyOutsideLead({
        ...BASE,
        waitingOnMemberIds: ["member_grace"],
        firstName: Option.some("Grace"),
        outside: [DANA],
      }),
    ).toEqual(Option.none());
    expect(storyOutsideLead({ ...BASE, waitingOnLabel: "the vendor", outside: [DANA] })).toEqual(
      Option.none(),
    );
  });

  it("marks nobody once the story stops waiting", () => {
    expect(storyOutsideLead({ ...BASE, phase: "doing", outside: [DANA] })).toEqual(Option.none());
  });
});

type RowFixture = Omit<StoryReadRow, "id">;

const row = (overrides: Partial<RowFixture> = {}) =>
  ({
    phase: "waiting",
    phaseSource: "machine",
    waitingOnMemberIds: ["member_grace", "member_kai"],
    waitingOnPersonIds: [],
    waitingOnProbablePersonIds: [],
    waitingOnLabel: null,
    participantMemberIds: [],
    ...overrides,
  }) satisfies RowFixture;

const outsideRow = (overrides: Partial<RowFixture> = {}) =>
  row({
    waitingOnMemberIds: [],
    waitingOnPersonIds: [DANA.personId, SAM.personId, DANA.personId],
    waitingOnProbablePersonIds: [SAM.personId],
    ...overrides,
  });

describe("storyWaitingPersonId", () => {
  it("reads the first person a waiting story waits on", () => {
    expect(storyWaitingPersonId(row(), VIEWER)).toEqual(Option.some("member_grace"));
  });

  it("needs no read when the story waits on the viewer, waits on nobody or isn't waiting", () => {
    expect(
      storyWaitingPersonId(row({ waitingOnMemberIds: ["member_grace", VIEWER] }), VIEWER),
    ).toEqual(Option.none());
    expect(storyWaitingPersonId(row({ waitingOnMemberIds: [] }), VIEWER)).toEqual(Option.none());
    expect(storyWaitingPersonId(row({ phase: "doing" }), VIEWER)).toEqual(Option.none());
  });
});

describe("storyOutsidePersonIds", () => {
  it("reads each outside person once, only while the story waits", () => {
    expect(storyOutsidePersonIds(outsideRow())).toEqual([DANA.personId, SAM.personId]);
    expect(storyOutsidePersonIds(outsideRow({ phase: "doing" }))).toEqual([]);
  });

  it("reads every outside person across the loaded rows once", () => {
    expect(
      storyRowOutsideIds([
        outsideRow(),
        outsideRow({ waitingOnPersonIds: ["person_priya", SAM.personId] }),
        outsideRow({ phase: "done" }),
        row(),
      ]),
    ).toEqual([DANA.personId, SAM.personId, "person_priya"]);
  });
});

describe("storyOutsidePeople", () => {
  it("keeps the story's order, flags guesses and leaves out people it couldn't name", () => {
    const names = new Map([
      [DANA.personId, DANA.name],
      [SAM.personId, SAM.name],
    ]);

    expect(
      storyOutsidePeople({
        row: outsideRow(),
        nameOf: (personId) => Option.fromNullable(names.get(personId)),
      }),
    ).toEqual([DANA, SAM]);
    expect(
      storyOutsidePeople({
        row: outsideRow(),
        nameOf: (personId) =>
          personId === SAM.personId ? Option.some(SAM.name) : Option.none<string>(),
      }),
    ).toEqual([SAM]);
  });
});

describe("storyRowPersonIds", () => {
  it("reads each waited-on person once across the loaded rows", () => {
    expect(
      storyRowPersonIds(
        [row(), row({ waitingOnMemberIds: ["member_mira"] }), row(), row({ phase: "done" })],
        VIEWER,
      ),
    ).toEqual(["member_grace", "member_mira"]);
  });

  it("reads the faces each row shows, once each, never the viewer or the hidden overflow", () => {
    expect(
      storyRowPersonIds(
        [
          row({
            phase: "doing",
            participantMemberIds: [
              VIEWER,
              "member_ada",
              "member_kai",
              "member_noor",
              "member_theo",
            ],
          }),
          row({ participantMemberIds: ["member_kai"] }),
        ],
        VIEWER,
      ),
    ).toEqual(["member_ada", "member_kai", "member_noor", "member_grace"]);
  });
});

describe("storyRowSettled", () => {
  it("holds a waiting row until its first waited-on person is read", () => {
    const settled = new Set<string>();
    const ready = () =>
      storyRowSettled({
        row: row(),
        viewerId: VIEWER,
        settled: (id) => settled.has(id),
        outsideSettled: NOTHING_SETTLES,
      });

    expect(ready()).toBe(false);

    settled.add("member_kai");

    expect(ready()).toBe(false);

    settled.add("member_grace");

    expect(ready()).toBe(true);
  });

  it("holds a row until every face it shows is read", () => {
    const settled = new Set<string>(["member_grace"]);
    const faced = row({ participantMemberIds: ["member_ada", "member_kai"] });
    const ready = () =>
      storyRowSettled({
        row: faced,
        viewerId: VIEWER,
        settled: (id) => settled.has(id),
        outsideSettled: NOTHING_SETTLES,
      });

    expect(ready()).toBe(false);

    settled.add("member_ada");

    expect(ready()).toBe(false);

    settled.add("member_kai");

    expect(ready()).toBe(true);
  });

  it("holds a row until every outside person it waits on is read", () => {
    const outside = new Set<string>();
    const ready = () =>
      storyRowSettled({
        row: outsideRow(),
        viewerId: VIEWER,
        settled: NOTHING_SETTLES,
        outsideSettled: (id) => outside.has(id),
      });

    expect(ready()).toBe(false);

    outside.add(DANA.personId);

    expect(ready()).toBe(false);

    outside.add(SAM.personId);

    expect(ready()).toBe(true);
  });

  it("never holds a row that needs no read", () => {
    expect(
      storyRowSettled({
        row: row({ phase: "doing" }),
        viewerId: VIEWER,
        settled: NOTHING_SETTLES,
        outsideSettled: NOTHING_SETTLES,
      }),
    ).toBe(true);
    expect(
      storyRowSettled({
        row: row({ waitingOnMemberIds: [VIEWER] }),
        viewerId: VIEWER,
        settled: NOTHING_SETTLES,
        outsideSettled: NOTHING_SETTLES,
      }),
    ).toBe(true);
    expect(
      storyRowSettled({
        row: outsideRow({ phase: "doing" }),
        viewerId: VIEWER,
        settled: NOTHING_SETTLES,
        outsideSettled: NOTHING_SETTLES,
      }),
    ).toBe(true);
  });
});

describe("storyRowFaceView", () => {
  it("shows the first three faces with what was read for them and counts the rest", () => {
    const known = new Map([["member_ada", { name: "Ada Byrne", image: null }]]);

    expect(
      storyRowFaceView({
        participantMemberIds: [VIEWER, "member_ada", "member_kai", "member_noor", "member_theo"],
        outside: [],
        viewerId: VIEWER,
        faceUserOf: (memberId) => known.get(memberId),
      }),
    ).toEqual({
      shown: [
        { kind: "member", memberId: "member_ada", user: { name: "Ada Byrne", image: null } },
        { kind: "member", memberId: "member_kai", user: undefined },
        { kind: "member", memberId: "member_noor", user: undefined },
      ],
      count: 4,
    });
  });

  it("adds outside people after the members, inside the same three faces", () => {
    expect(
      storyRowFaceView({
        participantMemberIds: ["member_kai", VIEWER],
        outside: [DANA, SAM, { personId: "person_priya", name: "Priya Raman", probable: false }],
        viewerId: VIEWER,
        faceUserOf: () => undefined,
      }),
    ).toEqual({
      shown: [
        { kind: "member", memberId: "member_kai", user: undefined },
        { kind: "outside", personId: DANA.personId, name: DANA.name },
        { kind: "outside", personId: SAM.personId, name: SAM.name },
      ],
      count: 4,
    });
  });
});

describe("storyChipView", () => {
  it("carries what the chip shows, the person it names and the outside people", () => {
    expect(
      storyChipView({
        row: row(),
        viewerId: VIEWER,
        firstName: Option.some("Grace"),
        outside: [DANA],
      }),
    ).toEqual({
      phase: "waiting",
      waitingOnMemberIds: ["member_grace", "member_kai"],
      waitingOnLabel: null,
      personSet: false,
      personId: Option.some("member_grace"),
      firstName: Option.some("Grace"),
      outside: [DANA],
    });
  });
});
